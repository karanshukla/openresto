using System.Security.Cryptography;
using Microsoft.Extensions.Logging;
using OpenRestoApi.Core.Application.Interfaces;
using OpenRestoApi.Core.Application.Utilities;
using OpenRestoApi.Core.Domain;

namespace OpenRestoApi.Core.Application.Services;

/// <inheritdoc cref="IPluginEventPublisher" />
public sealed class PluginEventPublisher(
    IPluginRepository pluginRepository,
    IPluginDeliveryRepository deliveryRepository,
    IRestaurantRepository restaurantRepository,
    ISystemClock clock,
    ILogger<PluginEventPublisher> logger) : IPluginEventPublisher
{
    public Task PublishBookingCreatedAsync(Booking booking, Restaurant restaurant)
        => PublishBookingAsync(PluginEventTypes.BookingCreated, booking, restaurant, previousStatus: null);

    public Task PublishBookingUpdatedAsync(Booking booking, Restaurant? restaurant)
        => PublishBookingAsync(PluginEventTypes.BookingUpdated, booking, restaurant, previousStatus: null);

    public Task PublishBookingCancelledAsync(Booking booking, Restaurant? restaurant)
        => PublishBookingAsync(PluginEventTypes.BookingCancelled, booking, restaurant, previousStatus: null);

    public Task PublishBookingRestoredAsync(Booking booking, Restaurant? restaurant)
        => PublishBookingAsync(PluginEventTypes.BookingRestored, booking, restaurant, previousStatus: null);

    public Task PublishBookingStatusChangedAsync(Booking booking, BookingStatus previousStatus, Restaurant? restaurant)
        => PublishBookingAsync(PluginEventTypes.BookingStatusChanged, booking, restaurant, previousStatus);

    public Task PublishWaitlistJoinedAsync(WaitlistEntry entry, Restaurant restaurant)
        => PublishWaitlistAsync(PluginEventTypes.WaitlistJoined, entry, restaurant, seatedBooking: null);

    public Task PublishWaitlistNotifiedAsync(WaitlistEntry entry, Restaurant restaurant)
        => PublishWaitlistAsync(PluginEventTypes.WaitlistNotified, entry, restaurant, seatedBooking: null);

    public Task PublishWaitlistSeatedAsync(WaitlistEntry entry, Restaurant restaurant, Booking booking)
        => PublishWaitlistAsync(PluginEventTypes.WaitlistSeated, entry, restaurant, seatedBooking: booking);

    public Task PublishWaitlistLeftAsync(WaitlistEntry entry, Restaurant restaurant)
        => PublishWaitlistAsync(PluginEventTypes.WaitlistLeft, entry, restaurant, seatedBooking: null);

    private async Task PublishBookingAsync(
        string eventType,
        Booking booking,
        Restaurant? restaurant,
        BookingStatus? previousStatus)
    {
        try
        {
            List<Plugin> plugins = await MatchingPluginsAsync(booking.RestaurantId, eventType);
            if (plugins.Count == 0) return;

            Restaurant? resolvedRestaurant = restaurant
                ?? booking.Restaurant
                ?? await restaurantRepository.FindByIdAsync(booking.RestaurantId);
            if (resolvedRestaurant is { IsArchived: true }) return;

            DateTime now = clock.UtcNow;
            List<PluginDelivery> deliveries = [];
            foreach (Plugin plugin in plugins)
            {
                bool includeGuests = PluginEventPayloadBuilder.PluginCanReadGuests(plugin);
                string payload = PluginEventPayloadBuilder.BuildBookingPayload(
                    eventType, booking, resolvedRestaurant, includeGuests, now, previousStatus);

                deliveries.Add(new PluginDelivery
                {
                    DeliveryRef = NewDeliveryRef(),
                    PluginId = plugin.Id,
                    RestaurantId = booking.RestaurantId,
                    EventType = eventType,
                    TargetType = AuditTargets.Booking,
                    TargetId = AuditTargets.IdOf(booking.Id),
                    TargetRef = booking.BookingRef,
                    PayloadJson = payload,
                    Status = PluginDeliveryStatus.Queued,
                    CreatedAt = now,
                    AvailableAt = now,
                });
            }

            await deliveryRepository.AddRangeAsync(deliveries);
        }
        catch (Exception ex)
        {
            // Plugin outbox errors must never break the guest or admin booking flow.
            logger.LogError(ex, "[Plugins] Failed to enqueue {EventType} for booking {BookingId}", eventType, booking.Id);
        }
    }

    private async Task PublishWaitlistAsync(
        string eventType,
        WaitlistEntry entry,
        Restaurant restaurant,
        Booking? seatedBooking)
    {
        try
        {
            if (restaurant.IsArchived) return;

            List<Plugin> plugins = await MatchingPluginsAsync(entry.RestaurantId, eventType);
            if (plugins.Count == 0) return;

            DateTime now = clock.UtcNow;
            List<PluginDelivery> deliveries = [];
            foreach (Plugin plugin in plugins)
            {
                bool includeGuests = PluginEventPayloadBuilder.PluginCanReadGuests(plugin);
                string payload = PluginEventPayloadBuilder.BuildWaitlistPayload(
                    eventType, entry, restaurant, includeGuests, now, seatedBooking);

                deliveries.Add(new PluginDelivery
                {
                    DeliveryRef = NewDeliveryRef(),
                    PluginId = plugin.Id,
                    RestaurantId = entry.RestaurantId,
                    EventType = eventType,
                    TargetType = AuditTargets.WaitlistEntry,
                    TargetId = AuditTargets.IdOf(entry.Id),
                    TargetRef = entry.Ref,
                    PayloadJson = payload,
                    Status = PluginDeliveryStatus.Queued,
                    CreatedAt = now,
                    AvailableAt = now,
                });
            }

            await deliveryRepository.AddRangeAsync(deliveries);
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "[Plugins] Failed to enqueue {EventType} for waitlist entry {EntryId}", eventType, entry.Id);
        }
    }

    private async Task<List<Plugin>> MatchingPluginsAsync(int restaurantId, string eventType)
    {
        List<Plugin> candidates = await pluginRepository.GetEnabledForRestaurantAsync(restaurantId);
        return candidates
            .Where(p => PluginEventPayloadBuilder.ParseEvents(p.EventsJson).Contains(eventType, StringComparer.Ordinal))
            .ToList();
    }

    internal static string NewDeliveryRef()
        => Convert.ToHexString(RandomNumberGenerator.GetBytes(16)).ToLowerInvariant();
}
