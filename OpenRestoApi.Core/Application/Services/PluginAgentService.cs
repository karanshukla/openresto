using System.Security.Cryptography;
using System.Text.Json;
using OpenRestoApi.Core.Application.DTOs;
using OpenRestoApi.Core.Application.Exceptions;
using OpenRestoApi.Core.Application.Interfaces;
using OpenRestoApi.Core.Application.Utilities;
using OpenRestoApi.Core.Domain;

namespace OpenRestoApi.Core.Application.Services;

/// <summary>
/// Machine-facing pull-with-lease protocol for external plugins (<c>/api/plugins/v1/*</c>).
/// Authenticates via the plugin's dedicated <c>X-API-Key</c>, records throttled heartbeats,
/// enforces strict FIFO single-in-flight leases, scrubs PII on completion, and logs terminal
/// delivery outcomes (<c>sent</c>, <c>uncertain</c>, circuit-breaker pauses) to the activity trail.
/// </summary>
public class PluginAgentService(
    IPluginRepository pluginRepository,
    IPluginDeliveryRepository deliveryRepository,
    ICurrentUserService currentUser,
    ISystemClock clock,
    IAuditScope? audit = null,
    IPluginAuditWriter? auditWriter = null)
{
    private readonly IAuditScope _audit = audit ?? NullAuditScope.Instance;
    private readonly IPluginAuditWriter _auditWriter = auditWriter ?? NullPluginAuditWriter.Instance;

    public async Task<PluginSelfDto> GetSelfAsync()
    {
        Plugin plugin = await RequireCallingPluginAsync();
        await TouchLastSeenAsync(plugin, clock.UtcNow);

        return new PluginSelfDto
        {
            PluginId = plugin.Id,
            Name = plugin.Name,
            Slug = plugin.Slug,
            Transport = plugin.Transport.ToString().ToLowerInvariant(),
            RestaurantId = plugin.RestaurantId,
            Events = PluginEventPayloadBuilder.ParseEvents(plugin.EventsJson),
            Enabled = plugin.Enabled,
            Config = PluginEventPayloadBuilder.ParseConfig(plugin.ConfigJson),
        };
    }

    public async Task<PluginClaimDto?> ClaimNextAsync()
    {
        // High-frequency idle polling must never flood the activity trail.
        _audit.Suppress();

        Plugin plugin = await RequireCallingPluginAsync();
        EnsurePullTransport(plugin);

        DateTime now = clock.UtcNow;
        await TouchLastSeenAsync(plugin, now);

        string lease = Convert.ToHexString(RandomNumberGenerator.GetBytes(32)).ToLowerInvariant();
        DateTime leaseExpiresAt = now.Add(PluginPolicy.LeaseDuration);
        DateTime expiryCutoff = now.Subtract(PluginPolicy.UnresolvedExpiry);

        PluginDelivery? claimed = await deliveryRepository.ClaimNextForPluginAsync(
            plugin.Id, lease, now, leaseExpiresAt, expiryCutoff);

        if (claimed is null)
        {
            return null;
        }

        using JsonDocument doc = JsonDocument.Parse(claimed.PayloadJson);
        return new PluginClaimDto
        {
            DeliveryRef = claimed.DeliveryRef,
            Lease = lease,
            LeaseExpiresAt = leaseExpiresAt,
            EventType = claimed.EventType,
            Version = "1",
            OccurredAt = claimed.CreatedAt,
            RestaurantId = claimed.RestaurantId,
            TargetType = claimed.TargetType,
            TargetId = claimed.TargetId,
            TargetRef = claimed.TargetRef,
            IsReplay = !string.IsNullOrEmpty(claimed.ReplayOfDeliveryRef),
            Payload = doc.RootElement.Clone(),
        };
    }

    public async Task<PluginCompleteOutcome> CompleteAsync(PluginResultRequest req)
    {
        Plugin plugin = await RequireCallingPluginAsync();
        EnsurePullTransport(plugin);

        if (string.IsNullOrWhiteSpace(req.DeliveryRef)
            || req.DeliveryRef.Length != PluginPolicy.DeliveryRefLength
            || !req.DeliveryRef.All(char.IsAsciiHexDigit)
            || string.IsNullOrWhiteSpace(req.Lease)
            || req.Lease.Length != PluginPolicy.LeaseTokenLength
            || !req.Lease.All(char.IsAsciiHexDigit))
        {
            _audit.Suppress();
            throw new ValidationException("Invalid deliveryRef or lease token.")
            {
                Code = ErrorCodes.PluginResultInvalid,
            };
        }

        PluginDeliveryStatus targetStatus = req.Status?.Trim().ToLowerInvariant() switch
        {
            "sent" => PluginDeliveryStatus.Sent,
            "retry" => PluginDeliveryStatus.Queued,
            "uncertain" => PluginDeliveryStatus.Uncertain,
            _ => throw new ValidationException("Status must be one of: sent, retry, uncertain.")
            {
                Code = ErrorCodes.PluginResultInvalid,
            },
        };

        string? sanitizedReason = PluginPolicy.NormalizeReason(req.Reason);
        DateTime now = clock.UtcNow;
        DateTime? nextAvailable = targetStatus == PluginDeliveryStatus.Queued
            ? now.Add(PluginPolicy.PullRetryDelay)
            : null;

        (bool accepted, PluginDelivery? delivery) = await deliveryRepository.CompleteLeasedDeliveryAsync(
            plugin.Id,
            req.DeliveryRef.ToLowerInvariant(),
            req.Lease.ToLowerInvariant(),
            targetStatus,
            sanitizedReason,
            now,
            nextAvailable);

        if (!accepted || delivery is null)
        {
            _audit.Suppress();
            return PluginCompleteOutcome.Conflict;
        }

        await TouchLastSeenAsync(plugin, now);

        if (targetStatus == PluginDeliveryStatus.Queued)
        {
            // Transient retries stay visible in delivery history without flooding /admin/activity.
            _audit.Suppress();
            return PluginCompleteOutcome.Accepted;
        }

        string label = string.IsNullOrEmpty(delivery.TargetRef)
            ? plugin.Name
            : $"{plugin.Name} · {delivery.TargetRef}";

        if (targetStatus == PluginDeliveryStatus.Sent)
        {
            if (plugin.ConsecutiveFailures != 0)
            {
                plugin.ConsecutiveFailures = 0;
                plugin.UpdatedAt = now;
                await pluginRepository.SaveChangesAsync();
            }

            _audit.Describe(
                AuditActions.PluginDeliverySent,
                AuditTargets.Plugin,
                AuditTargets.IdOf(plugin.Id),
                label,
                delivery.RestaurantId ?? plugin.RestaurantId,
                $"Delivered {delivery.EventType} via plugin \"{plugin.Name}\"");
        }
        else if (targetStatus == PluginDeliveryStatus.Uncertain)
        {
            plugin.ConsecutiveFailures++;
            bool trippedBreaker = false;
            if (plugin.Enabled && plugin.ConsecutiveFailures >= PluginPolicy.MaxConsecutiveFailures)
            {
                plugin.Enabled = false;
                plugin.AutoPausedAt = now;
                trippedBreaker = true;
            }
            plugin.UpdatedAt = now;
            await pluginRepository.SaveChangesAsync();

            string reasonSuffix = sanitizedReason is null ? string.Empty : $" ({sanitizedReason})";
            _audit.Describe(
                AuditActions.PluginDeliveryUncertain,
                AuditTargets.Plugin,
                AuditTargets.IdOf(plugin.Id),
                label,
                delivery.RestaurantId ?? plugin.RestaurantId,
                $"Uncertain {delivery.EventType} delivery on plugin \"{plugin.Name}\"{reasonSuffix}");

            if (trippedBreaker)
            {
                await _auditWriter.RecordAsync(
                    AuditActions.PluginAutoPaused,
                    plugin.Id,
                    plugin.Name,
                    plugin.Slug,
                    plugin.RestaurantId,
                    plugin.Name,
                    $"Auto-paused plugin \"{plugin.Name}\" after {plugin.ConsecutiveFailures} consecutive failures",
                    statusCode: 500);
            }
        }

        return PluginCompleteOutcome.Accepted;
    }

    private async Task<Plugin> RequireCallingPluginAsync()
    {
        if (!currentUser.IsApiKeyAuthenticated || currentUser.KeyId is not int keyId)
        {
            throw new BusinessRuleException("This endpoint requires a plugin API key session.")
            {
                Code = ErrorCodes.PluginNotASession,
            };
        }

        Plugin? plugin = await pluginRepository.GetByApiKeyIdAsync(keyId);
        if (plugin is null)
        {
            throw new BusinessRuleException("The calling API key is not associated with an installed plugin.")
            {
                Code = ErrorCodes.PluginNotASession,
            };
        }

        return plugin;
    }

    private static void EnsurePullTransport(Plugin plugin)
    {
        if (plugin.Transport != PluginTransport.Pull)
        {
            throw new BusinessRuleException("Pull lease endpoints are only available to pull-transport plugins.")
            {
                Code = ErrorCodes.PluginTransportMismatch,
            };
        }
    }

    private async Task TouchLastSeenAsync(Plugin plugin, DateTime now)
    {
        if (plugin.LastSeenAt is not null && now - plugin.LastSeenAt.Value < PluginPolicy.HeartbeatThrottle)
        {
            return;
        }

        plugin.LastSeenAt = now;
        await pluginRepository.SaveChangesAsync();
    }
}
