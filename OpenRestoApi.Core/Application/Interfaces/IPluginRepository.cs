using OpenRestoApi.Core.Domain;

namespace OpenRestoApi.Core.Application.Interfaces;

public interface IPluginRepository
{
    Task<Plugin?> GetByIdAsync(int id);
    Task<Plugin?> GetBySlugAsync(string slug);
    Task<Plugin?> GetByApiKeyIdAsync(int apiKeyId);
    Task<List<Plugin>> GetAllAsync(int? restaurantId = null);

    /// <summary>
    /// All enabled plugins whose location scope matches <paramref name="restaurantId"/> (null or
    /// equal) with their <see cref="Plugin.ApiKey"/> loaded so the event publisher can check
    /// <c>guests:read</c> before serializing PII into the outbox.
    /// </summary>
    Task<List<Plugin>> GetEnabledForRestaurantAsync(int? restaurantId);

    Task<Plugin> AddAsync(Plugin plugin);
    Task RemoveAsync(Plugin plugin);
    Task SaveChangesAsync();
}
