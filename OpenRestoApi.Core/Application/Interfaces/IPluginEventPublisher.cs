using OpenRestoApi.Core.Domain;

namespace OpenRestoApi.Core.Application.Interfaces;

/// <summary>
/// Publishes durable domain events to the plugin outbox for all enabled matching plugins.
/// Optional on core services (falling back to <see cref="NullPluginEventPublisher.Instance"/>)
/// so existing hand-constructed service unit tests keep compiling with no extra arrangement.
/// </summary>
public interface IPluginEventPublisher
{
    Task PublishBookingCreatedAsync(Booking booking, Restaurant restaurant);
    Task PublishBookingUpdatedAsync(Booking booking, Restaurant? restaurant);
    Task PublishBookingCancelledAsync(Booking booking, Restaurant? restaurant);
    Task PublishBookingRestoredAsync(Booking booking, Restaurant? restaurant);
    Task PublishBookingStatusChangedAsync(Booking booking, BookingStatus previousStatus, Restaurant? restaurant);
    Task PublishWaitlistJoinedAsync(WaitlistEntry entry, Restaurant restaurant);
    Task PublishWaitlistNotifiedAsync(WaitlistEntry entry, Restaurant restaurant);
    Task PublishWaitlistSeatedAsync(WaitlistEntry entry, Restaurant restaurant, Booking booking);
    Task PublishWaitlistLeftAsync(WaitlistEntry entry, Restaurant restaurant);
}

public sealed class NullPluginEventPublisher : IPluginEventPublisher
{
    public static readonly IPluginEventPublisher Instance = new NullPluginEventPublisher();
    private NullPluginEventPublisher() { }

    public Task PublishBookingCreatedAsync(Booking booking, Restaurant restaurant) => Task.CompletedTask;
    public Task PublishBookingUpdatedAsync(Booking booking, Restaurant? restaurant) => Task.CompletedTask;
    public Task PublishBookingCancelledAsync(Booking booking, Restaurant? restaurant) => Task.CompletedTask;
    public Task PublishBookingRestoredAsync(Booking booking, Restaurant? restaurant) => Task.CompletedTask;
    public Task PublishBookingStatusChangedAsync(Booking booking, BookingStatus previousStatus, Restaurant? restaurant) => Task.CompletedTask;
    public Task PublishWaitlistJoinedAsync(WaitlistEntry entry, Restaurant restaurant) => Task.CompletedTask;
    public Task PublishWaitlistNotifiedAsync(WaitlistEntry entry, Restaurant restaurant) => Task.CompletedTask;
    public Task PublishWaitlistSeatedAsync(WaitlistEntry entry, Restaurant restaurant, Booking booking) => Task.CompletedTask;
    public Task PublishWaitlistLeftAsync(WaitlistEntry entry, Restaurant restaurant) => Task.CompletedTask;
}
