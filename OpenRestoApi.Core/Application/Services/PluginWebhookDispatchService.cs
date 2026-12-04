using Microsoft.Extensions.Logging;
using OpenRestoApi.Core.Application.Interfaces;
using OpenRestoApi.Core.Application.Utilities;
using OpenRestoApi.Core.Domain;

namespace OpenRestoApi.Core.Application.Services;

/// <summary>
/// Drains due outbound webhook deliveries, signs each request with HMAC-SHA256, applies
/// exponential backoff on transient failures, scrubs PII on terminal states, trips the circuit
/// breaker after consecutive failures, and records outcomes to the admin activity log.
/// </summary>
public class PluginWebhookDispatchService(
    IPluginDeliveryRepository deliveryRepository,
    IPluginRepository pluginRepository,
    IPluginSecretProtector secretProtector,
    IPluginWebhookClient webhookClient,
    IPluginAuditWriter auditWriter,
    ISystemClock clock,
    ILogger<PluginWebhookDispatchService> logger)
{
    public const int DefaultBatchSize = 20;

    public async Task<int> DispatchDueAsync(CancellationToken cancellationToken = default)
    {
        DateTime now = clock.UtcNow;
        List<PluginDelivery> due = await deliveryRepository.GetDueWebhookDeliveriesAsync(now, DefaultBatchSize);
        int processed = 0;

        foreach (PluginDelivery delivery in due)
        {
            if (cancellationToken.IsCancellationRequested) break;
            await DispatchOneAsync(delivery, cancellationToken);
            processed++;
        }

        return processed;
    }

    private async Task DispatchOneAsync(PluginDelivery delivery, CancellationToken cancellationToken)
    {
        Plugin? plugin = delivery.Plugin ?? await pluginRepository.GetByIdAsync(delivery.PluginId);
        if (plugin is null || plugin.Transport != PluginTransport.Webhook || string.IsNullOrWhiteSpace(plugin.WebhookUrl))
        {
            return;
        }

        if (!plugin.Enabled && delivery.EventType != PluginEventTypes.PluginTest)
        {
            return;
        }

        DateTime now = clock.UtcNow;
        string secret = string.IsNullOrEmpty(plugin.EncryptedWebhookSecret)
            ? string.Empty
            : secretProtector.Decrypt(plugin.EncryptedWebhookSecret);
        long unixNow = new DateTimeOffset(now, TimeSpan.Zero).ToUnixTimeSeconds();
        string signature = PluginWebhookSignature.ComputeHeader(secret, unixNow, delivery.PayloadJson);

        delivery.Attempts++;
        PluginWebhookSendResult result;
        try
        {
            result = await webhookClient.SendAsync(
                plugin.WebhookUrl,
                delivery.EventType,
                delivery.DeliveryRef,
                signature,
                delivery.PayloadJson,
                cancellationToken);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogWarning(ex, "[Plugins] Webhook send threw for plugin {Slug} delivery {Ref}", plugin.Slug, delivery.DeliveryRef);
            result = new PluginWebhookSendResult(false, null, "connection_error");
        }

        string label = string.IsNullOrEmpty(delivery.TargetRef)
            ? plugin.Name
            : $"{plugin.Name} · {delivery.TargetRef}";

        if (result.Success)
        {
            delivery.Status = PluginDeliveryStatus.Sent;
            delivery.Reason = null;
            delivery.CompletedAt = now;
            delivery.PayloadJson = PluginPolicy.ScrubbedPayload;

            plugin.LastSeenAt = now;
            plugin.ConsecutiveFailures = 0;
            plugin.UpdatedAt = now;

            await deliveryRepository.SaveChangesAsync();

            await auditWriter.RecordAsync(
                AuditActions.PluginDeliverySent,
                plugin.Id,
                plugin.Name,
                plugin.Slug,
                delivery.RestaurantId ?? plugin.RestaurantId,
                label,
                $"Delivered {delivery.EventType} webhook to plugin \"{plugin.Name}\"",
                result.StatusCode ?? 200,
                cancellationToken);
            return;
        }

        string normalizedReason = PluginPolicy.NormalizeReason(result.ErrorReason)
            ?? (result.StatusCode.HasValue ? $"http_{result.StatusCode.Value}" : "delivery_failed");
        delivery.Reason = normalizedReason;

        if (delivery.Attempts >= PluginPolicy.WebhookMaxAttempts)
        {
            delivery.Status = PluginDeliveryStatus.Failed;
            delivery.CompletedAt = now;
            delivery.PayloadJson = PluginPolicy.ScrubbedPayload;

            plugin.ConsecutiveFailures++;
            bool trippedBreaker = false;
            if (plugin.Enabled && plugin.ConsecutiveFailures >= PluginPolicy.MaxConsecutiveFailures)
            {
                plugin.Enabled = false;
                plugin.AutoPausedAt = now;
                trippedBreaker = true;
            }
            plugin.UpdatedAt = now;

            await deliveryRepository.SaveChangesAsync();

            await auditWriter.RecordAsync(
                AuditActions.PluginDeliveryFailed,
                plugin.Id,
                plugin.Name,
                plugin.Slug,
                delivery.RestaurantId ?? plugin.RestaurantId,
                label,
                $"Webhook {delivery.EventType} failed for plugin \"{plugin.Name}\" after {delivery.Attempts} attempts ({normalizedReason})",
                result.StatusCode ?? 502,
                cancellationToken);

            if (trippedBreaker)
            {
                await auditWriter.RecordAsync(
                    AuditActions.PluginAutoPaused,
                    plugin.Id,
                    plugin.Name,
                    plugin.Slug,
                    plugin.RestaurantId,
                    plugin.Name,
                    $"Auto-paused plugin \"{plugin.Name}\" after {plugin.ConsecutiveFailures} consecutive failures",
                    502,
                    cancellationToken);
            }
        }
        else
        {
            delivery.Status = PluginDeliveryStatus.Queued;
            delivery.AvailableAt = now.Add(PluginPolicy.NextWebhookRetryDelay(delivery.Attempts));
            await deliveryRepository.SaveChangesAsync();
        }
    }
}
