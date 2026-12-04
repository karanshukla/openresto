using CustomAccessibility.Attributes;
using Microsoft.EntityFrameworkCore;
using OpenRestoApi.Core.Application.Interfaces;
using OpenRestoApi.Core.Domain;

namespace OpenRestoApi.Infrastructure.Persistence.Repositories;

[OnlyAccessibleBy("OpenRestoApi.Extensions.ServiceCollectionExtensions")]
[OnlyAccessibleBy("OpenRestoApi.Tests.Services.PluginServicesTests")]
[ExternalAccessAllowed]
internal class PluginRepository(AppDbContext db) : IPluginRepository
{
    public async Task<Plugin?> GetByIdAsync(int id)
        => await db.Plugins
            .Include(p => p.ApiKey)
            .Include(p => p.Restaurant)
            .FirstOrDefaultAsync(p => p.Id == id);

    public async Task<Plugin?> GetBySlugAsync(string slug)
        => await db.Plugins
            .Include(p => p.ApiKey)
            .Include(p => p.Restaurant)
            .FirstOrDefaultAsync(p => p.Slug == slug);

    public async Task<Plugin?> GetByApiKeyIdAsync(int apiKeyId)
        => await db.Plugins
            .Include(p => p.ApiKey)
            .Include(p => p.Restaurant)
            .FirstOrDefaultAsync(p => p.ApiKeyId == apiKeyId);

    public async Task<List<Plugin>> GetAllAsync(int? restaurantId = null)
    {
        IQueryable<Plugin> query = db.Plugins
            .Include(p => p.ApiKey)
            .Include(p => p.Restaurant);

        if (restaurantId.HasValue)
        {
            query = query.Where(p => p.RestaurantId == null || p.RestaurantId == restaurantId.Value);
        }

        return await query
            .OrderByDescending(p => p.CreatedAt)
            .ThenByDescending(p => p.Id)
            .ToListAsync();
    }

    public async Task<List<Plugin>> GetEnabledForRestaurantAsync(int? restaurantId)
    {
        IQueryable<Plugin> query = db.Plugins
            .AsNoTracking()
            .Include(p => p.ApiKey)
            .Where(p => p.Enabled);

        if (restaurantId.HasValue)
        {
            query = query.Where(p => p.RestaurantId == null || p.RestaurantId == restaurantId.Value);
        }

        return await query.ToListAsync();
    }

    public async Task<Plugin> AddAsync(Plugin plugin)
    {
        db.Plugins.Add(plugin);
        await db.SaveChangesAsync();
        return plugin;
    }

    public async Task RemoveAsync(Plugin plugin)
    {
        db.Plugins.Remove(plugin);
        await db.SaveChangesAsync();
    }

    public async Task SaveChangesAsync() => await db.SaveChangesAsync();
}
