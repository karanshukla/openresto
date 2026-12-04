using System.Data;
using CustomAccessibility.Attributes;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using OpenRestoApi.Core.Application.Interfaces;
using OpenRestoApi.Core.Domain;

namespace OpenRestoApi.Infrastructure.Persistence.Repositories;

[OnlyAccessibleBy("OpenRestoApi.Extensions.ServiceCollectionExtensions")]
[OnlyAccessibleBy("OpenRestoApi.Tests.Services.PluginServicesTests")]
[ExternalAccessAllowed]
internal class PluginDeliveryRepository(AppDbContext db) : IPluginDeliveryRepository
{
    public async Task AddAsync(PluginDelivery delivery)
    {
        db.PluginDeliveries.Add(delivery);
        await db.SaveChangesAsync();
    }

    public async Task AddRangeAsync(IEnumerable<PluginDelivery> deliveries)
    {
        db.PluginDeliveries.AddRange(deliveries);
        await db.SaveChangesAsync();
    }

    public async Task<PluginDelivery?> GetByRefAsync(int pluginId, string deliveryRef)
        => await db.PluginDeliveries
            .FirstOrDefaultAsync(d => d.PluginId == pluginId && d.DeliveryRef == deliveryRef);

    public async Task<(List<PluginDelivery> Items, int TotalCount)> GetPagedAsync(
        int pluginId, bool problemsOnly, int page, int pageSize)
    {
        IQueryable<PluginDelivery> query = db.PluginDeliveries
            .AsNoTracking()
            .Where(d => d.PluginId == pluginId);

        if (problemsOnly)
        {
            query = query.Where(d =>
                d.Status == PluginDeliveryStatus.Uncertain
                || d.Status == PluginDeliveryStatus.Failed
                || ((d.Status == PluginDeliveryStatus.Queued || d.Status == PluginDeliveryStatus.Leased) && d.Reason != null));
        }

        query = query.OrderByDescending(d => d.Id);

        int total = await query.CountAsync();
        List<PluginDelivery> items = await query
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync();

        return (items, total);
    }

    public async Task<Dictionary<int, PluginDeliveryCounts>> GetCountsByPluginIdsAsync(IEnumerable<int> pluginIds)
    {
        List<int> ids = pluginIds.Distinct().ToList();
        if (ids.Count == 0) return [];

        var rows = await db.PluginDeliveries
            .AsNoTracking()
            .Where(d => ids.Contains(d.PluginId))
            .GroupBy(d => d.PluginId)
            .Select(g => new
            {
                PluginId = g.Key,
                Pending = g.Count(d => d.Status == PluginDeliveryStatus.Queued || d.Status == PluginDeliveryStatus.Leased),
                Problems = g.Count(d =>
                    d.Status == PluginDeliveryStatus.Uncertain
                    || d.Status == PluginDeliveryStatus.Failed
                    || ((d.Status == PluginDeliveryStatus.Queued || d.Status == PluginDeliveryStatus.Leased) && d.Reason != null)),
            })
            .ToListAsync();

        return rows.ToDictionary(r => r.PluginId, r => new PluginDeliveryCounts(r.Pending, r.Problems));
    }

    public async Task<bool> HasPendingReplayOfAsync(int pluginId, string originalDeliveryRef)
        => await db.PluginDeliveries.AnyAsync(d =>
            d.PluginId == pluginId
            && d.ReplayOfDeliveryRef == originalDeliveryRef
            && (d.Status == PluginDeliveryStatus.Queued || d.Status == PluginDeliveryStatus.Leased));

    public async Task<PluginDelivery?> ClaimNextForPluginAsync(
        int pluginId,
        string leaseToken,
        DateTime nowUtc,
        DateTime leaseExpiresAtUtc,
        DateTime expiryCutoffUtc)
    {
        return await ExecuteInTransactionAsync(async () =>
        {
            // Expire stale uncollected jobs before claiming so an agent coming back after weeks
            // does not replay ancient events.
            List<PluginDelivery> expired = await db.PluginDeliveries
                .Where(d => d.PluginId == pluginId
                    && (d.Status == PluginDeliveryStatus.Queued
                        || (d.Status == PluginDeliveryStatus.Leased && d.LeaseExpiresAt <= nowUtc))
                    && d.CreatedAt < expiryCutoffUtc)
                .ToListAsync();

            foreach (PluginDelivery stale in expired)
            {
                stale.Status = PluginDeliveryStatus.Uncertain;
                stale.Reason = PluginPolicy.ReasonExpired;
                stale.CompletedAt = nowUtc;
                stale.LeaseExpiresAt = null;
                stale.PayloadJson = PluginPolicy.ScrubbedPayload;
            }

            // Strict single in-flight job per plugin: an unexpired lease blocks claiming anything else.
            bool hasActiveLease = await db.PluginDeliveries.AnyAsync(d =>
                d.PluginId == pluginId
                && d.Status == PluginDeliveryStatus.Leased
                && d.LeaseExpiresAt > nowUtc);

            if (hasActiveLease)
            {
                if (expired.Count > 0) await db.SaveChangesAsync();
                return null;
            }

            // Reclaim an expired lease on this plugin before advancing to the next queued job.
            PluginDelivery? candidate = await db.PluginDeliveries
                .Where(d => d.PluginId == pluginId
                    && d.Status == PluginDeliveryStatus.Leased
                    && d.LeaseExpiresAt <= nowUtc)
                .OrderBy(d => d.Id)
                .FirstOrDefaultAsync();

            candidate ??= await db.PluginDeliveries
                .Where(d => d.PluginId == pluginId
                    && d.Status == PluginDeliveryStatus.Queued
                    && d.AvailableAt <= nowUtc)
                .OrderBy(d => d.Id)
                .FirstOrDefaultAsync();

            if (candidate is not null)
            {
                candidate.Status = PluginDeliveryStatus.Leased;
                candidate.LeaseToken = leaseToken;
                candidate.LeaseExpiresAt = leaseExpiresAtUtc;
                candidate.Attempts++;
            }

            if (candidate is not null || expired.Count > 0)
            {
                await db.SaveChangesAsync();
            }

            return candidate;
        });
    }

    public async Task<(bool Accepted, PluginDelivery? Delivery)> CompleteLeasedDeliveryAsync(
        int pluginId,
        string deliveryRef,
        string leaseToken,
        PluginDeliveryStatus targetStatus,
        string? reason,
        DateTime nowUtc,
        DateTime? nextAvailableAtUtc)
    {
        return await ExecuteInTransactionAsync(async () =>
        {
            PluginDelivery? delivery = await db.PluginDeliveries
                .FirstOrDefaultAsync(d => d.PluginId == pluginId && d.DeliveryRef == deliveryRef);

            if (delivery is null || !string.Equals(delivery.LeaseToken, leaseToken, StringComparison.Ordinal))
            {
                return (false, (PluginDelivery?)null);
            }

            // Idempotent replay of the exact same result on the same lease token.
            if (delivery.Status == targetStatus)
            {
                return (true, delivery);
            }

            if (delivery.Status != PluginDeliveryStatus.Leased)
            {
                return (false, (PluginDelivery?)null);
            }

            delivery.Status = targetStatus;
            delivery.Reason = reason;
            delivery.LeaseExpiresAt = null;

            if (targetStatus == PluginDeliveryStatus.Queued)
            {
                delivery.AvailableAt = nextAvailableAtUtc ?? nowUtc.Add(PluginPolicy.PullRetryDelay);
                delivery.CompletedAt = null;
            }
            else
            {
                delivery.CompletedAt = nowUtc;
                delivery.PayloadJson = PluginPolicy.ScrubbedPayload;
            }

            await db.SaveChangesAsync();
            return (true, delivery);
        });
    }

    private async Task<T> ExecuteInTransactionAsync<T>(Func<Task<T>> action)
    {
        if (!db.Database.IsRelational())
        {
            return await action();
        }

        IExecutionStrategy strategy = db.Database.CreateExecutionStrategy();
        return await strategy.ExecuteAsync(async () =>
        {
            await using IDbContextTransaction tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable);
            T result = await action();
            await tx.CommitAsync();
            return result;
        });
    }

    public async Task<int> RetirePendingForPluginAsync(int pluginId, string reason, DateTime nowUtc)
    {
        List<PluginDelivery> pending = await db.PluginDeliveries
            .Where(d => d.PluginId == pluginId
                && (d.Status == PluginDeliveryStatus.Queued || d.Status == PluginDeliveryStatus.Leased))
            .ToListAsync();

        foreach (PluginDelivery item in pending)
        {
            item.Status = PluginDeliveryStatus.Uncertain;
            item.Reason = reason;
            item.CompletedAt = nowUtc;
            item.LeaseExpiresAt = null;
            item.PayloadJson = PluginPolicy.ScrubbedPayload;
        }

        if (pending.Count > 0)
        {
            await db.SaveChangesAsync();
        }
        return pending.Count;
    }

    public async Task<List<PluginDelivery>> GetDueWebhookDeliveriesAsync(DateTime nowUtc, int batchSize)
        => await db.PluginDeliveries
            .Include(d => d.Plugin)
            .Where(d => d.Status == PluginDeliveryStatus.Queued
                && d.AvailableAt <= nowUtc
                && d.Plugin != null
                && d.Plugin.Transport == PluginTransport.Webhook
                && (d.Plugin.Enabled || d.EventType == "plugin.test"))
            .OrderBy(d => d.Id)
            .Take(batchSize)
            .ToListAsync();

    public async Task<List<ExpiredPluginDeliverySummary>> ExpireStaleDeliveriesAsync(DateTime cutoffUtc, DateTime nowUtc)
    {
        List<PluginDelivery> stale = await db.PluginDeliveries
            .Include(d => d.Plugin)
            .Where(d => (d.Status == PluginDeliveryStatus.Queued
                    || (d.Status == PluginDeliveryStatus.Leased && d.LeaseExpiresAt <= nowUtc))
                && d.CreatedAt < cutoffUtc)
            .ToListAsync();

        if (stale.Count == 0) return [];

        foreach (PluginDelivery item in stale)
        {
            item.Status = PluginDeliveryStatus.Uncertain;
            item.Reason = PluginPolicy.ReasonExpired;
            item.CompletedAt = nowUtc;
            item.LeaseExpiresAt = null;
            item.PayloadJson = PluginPolicy.ScrubbedPayload;
        }

        await db.SaveChangesAsync();

        return stale
            .Where(d => d.Plugin is not null)
            .GroupBy(d => d.PluginId)
            .Select(g =>
            {
                Plugin p = g.First().Plugin!;
                return new ExpiredPluginDeliverySummary(p.Id, p.Name, p.Slug, p.RestaurantId, g.Count());
            })
            .ToList();
    }

    public async Task<int> DeleteCompletedOlderThanAsync(DateTime cutoffUtc)
    {
        List<PluginDelivery> old = await db.PluginDeliveries
            .Where(d => (d.Status == PluginDeliveryStatus.Sent
                    || d.Status == PluginDeliveryStatus.Uncertain
                    || d.Status == PluginDeliveryStatus.Failed)
                && d.CompletedAt != null
                && d.CompletedAt < cutoffUtc)
            .ToListAsync();

        if (old.Count == 0) return 0;

        db.PluginDeliveries.RemoveRange(old);
        await db.SaveChangesAsync();
        return old.Count;
    }

    public async Task SaveChangesAsync() => await db.SaveChangesAsync();
}
