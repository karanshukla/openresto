using OpenRestoApi.Core.Domain;

namespace OpenRestoApi.Core.Application.Interfaces;

public sealed record PluginDeliveryCounts(int Pending, int Problems);

public sealed record ExpiredPluginDeliverySummary(int PluginId, string PluginName, string PluginSlug, int? RestaurantId, int Count);

public interface IPluginDeliveryRepository
{
    Task AddAsync(PluginDelivery delivery);
    Task AddRangeAsync(IEnumerable<PluginDelivery> deliveries);
    Task<PluginDelivery?> GetByRefAsync(int pluginId, string deliveryRef);
    Task<(List<PluginDelivery> Items, int TotalCount)> GetPagedAsync(int pluginId, bool problemsOnly, int page, int pageSize);
    Task<Dictionary<int, PluginDeliveryCounts>> GetCountsByPluginIdsAsync(IEnumerable<int> pluginIds);
    Task<bool> HasPendingReplayOfAsync(int pluginId, string originalDeliveryRef);

    /// <summary>
    /// Atomically claims the next due delivery for a pull plugin (reclaiming an expired lease on
    /// the same plugin first, preserving strict FIFO order, and blocking if another unexpired
    /// lease is already in flight). Also expires unresolved jobs older than
    /// <paramref name="expiryCutoffUtc"/>.
    /// </summary>
    Task<PluginDelivery?> ClaimNextForPluginAsync(
        int pluginId,
        string leaseToken,
        DateTime nowUtc,
        DateTime leaseExpiresAtUtc,
        DateTime expiryCutoffUtc);

    /// <summary>
    /// Atomically completes a leased delivery as <c>Sent</c>, <c>Uncertain</c>, or re-queued
    /// (<c>Queued</c> with backoff). Scrubs <see cref="PluginDelivery.PayloadJson"/> on terminal
    /// states and treats an identical replayed ack on the same lease as idempotent success.
    /// </summary>
    Task<(bool Accepted, PluginDelivery? Delivery)> CompleteLeasedDeliveryAsync(
        int pluginId,
        string deliveryRef,
        string leaseToken,
        PluginDeliveryStatus targetStatus,
        string? reason,
        DateTime nowUtc,
        DateTime? nextAvailableAtUtc);

    /// <summary>Marks all queued/leased deliveries for a plugin as <c>Uncertain</c> with payload scrubbed.</summary>
    Task<int> RetirePendingForPluginAsync(int pluginId, string reason, DateTime nowUtc);

    /// <summary>Returns due queued webhook deliveries (including expired webhook leases) for enabled webhook plugins.</summary>
    Task<List<PluginDelivery>> GetDueWebhookDeliveriesAsync(DateTime nowUtc, int batchSize);

    /// <summary>Expires unresolved deliveries older than <paramref name="cutoffUtc"/> and returns per-plugin summaries for auditing.</summary>
    Task<List<ExpiredPluginDeliverySummary>> ExpireStaleDeliveriesAsync(DateTime cutoffUtc, DateTime nowUtc);

    /// <summary>Deletes terminal deliveries completed before <paramref name="cutoffUtc"/>.</summary>
    Task<int> DeleteCompletedOlderThanAsync(DateTime cutoffUtc);

    Task SaveChangesAsync();
}
