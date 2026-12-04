using OpenRestoApi.Core.Application.Interfaces;
using OpenRestoApi.Core.Application.Utilities;
using OpenRestoApi.Core.Domain;

namespace OpenRestoApi.Core.Application.Services;

/// <summary>
/// Expires uncollected plugin deliveries older than <see cref="PluginPolicy.UnresolvedExpiry"/>
/// (auditing each affected plugin) and deletes terminal delivery history older than
/// <see cref="PluginPolicy.TerminalRetention"/>.
/// </summary>
public class PluginRetentionService(
    IPluginDeliveryRepository deliveryRepository,
    IPluginAuditWriter auditWriter,
    ISystemClock clock)
{
    public async Task<(int ExpiredCount, int PurgedCount)> RunPassAsync(CancellationToken cancellationToken = default)
    {
        DateTime now = clock.UtcNow;
        List<ExpiredPluginDeliverySummary> expired = await deliveryRepository.ExpireStaleDeliveriesAsync(
            now.Subtract(PluginPolicy.UnresolvedExpiry), now);

        int totalExpired = 0;
        foreach (ExpiredPluginDeliverySummary summary in expired)
        {
            totalExpired += summary.Count;
            await auditWriter.RecordAsync(
                AuditActions.PluginDeliveryExpired,
                summary.PluginId,
                summary.PluginName,
                summary.PluginSlug,
                summary.RestaurantId,
                summary.PluginName,
                $"Expired {summary.Count} uncollected delivery(ies) for plugin \"{summary.PluginName}\"",
                statusCode: 408,
                cancellationToken);
        }

        int purged = await deliveryRepository.DeleteCompletedOlderThanAsync(
            now.Subtract(PluginPolicy.TerminalRetention));

        return (totalExpired, purged);
    }
}
