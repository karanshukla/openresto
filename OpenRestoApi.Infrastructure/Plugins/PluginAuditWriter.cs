using CustomAccessibility.Attributes;
using OpenRestoApi.Core.Application.Interfaces;
using OpenRestoApi.Core.Application.Utilities;
using OpenRestoApi.Core.Domain;

namespace OpenRestoApi.Infrastructure.Plugins;

/// <summary>
/// Persists background plugin audit events using an isolated DI scope (never sharing a caller's
/// <c>DbContext</c>), matching the isolation guarantee of <c>AuditLogMiddleware</c>.
/// </summary>
[OnlyAccessibleBy("OpenRestoApi.Extensions.ServiceCollectionExtensions")]
[OnlyAccessibleBy("OpenRestoApi.Tests.*")]
[ExternalAccessAllowed]
internal sealed class PluginAuditWriter(
    IServiceScopeFactory scopeFactory,
    ILogger<PluginAuditWriter> logger) : IPluginAuditWriter
{
    public async Task RecordAsync(
        string action,
        int pluginId,
        string pluginName,
        string pluginSlug,
        int? restaurantId,
        string? targetLabel,
        string summary,
        int statusCode,
        CancellationToken cancellationToken = default)
    {
        try
        {
            await using AsyncServiceScope scope = scopeFactory.CreateAsyncScope();
            var repository = scope.ServiceProvider.GetRequiredService<IAdminAuditRepository>();
            var clock = scope.ServiceProvider.GetRequiredService<ISystemClock>();

            var entry = new AdminAuditEntry
            {
                OccurredAt = clock.UtcNow,
                ActorUserId = null,
                ActorEmail = AuditFields.Sanitize($"plugin:{pluginSlug}", AuditFields.MaxActorEmailLength)!,
                ActorDisplayName = AuditFields.Sanitize(pluginName, AuditFields.MaxActorDisplayNameLength),
                ActorRole = AuditFields.Sanitize("Plugin", AuditFields.MaxRoleLength)!,
                Action = AuditFields.Sanitize(action, AuditFields.MaxActionLength)!,
                TargetType = AuditTargets.Plugin,
                TargetId = AuditTargets.IdOf(pluginId),
                TargetLabel = AuditFields.Sanitize(targetLabel ?? pluginName, AuditFields.MaxTargetLabelLength),
                RestaurantId = restaurantId,
                Summary = AuditFields.Sanitize(summary, AuditFields.MaxSummaryLength),
                HttpMethod = "EVENT",
                Path = AuditFields.Sanitize($"/plugins/{pluginSlug}", AuditFields.MaxPathLength)!,
                StatusCode = statusCode,
            };

            await repository.AddAsync(entry);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogError(ex, "[Audit] Failed to record background plugin event {Action} for plugin {PluginId}", action, pluginId);
        }
    }
}
