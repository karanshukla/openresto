namespace OpenRestoApi.Core.Application.Utilities;

/// <summary>
/// The allow-list of domain event types a plugin may subscribe to, plus the synthetic
/// <see cref="PluginTest"/> event emitted when an owner verifies a plugin's connectivity.
/// </summary>
public static class PluginEventTypes
{
    public const string BookingCreated = "booking.created";
    public const string BookingUpdated = "booking.updated";
    public const string BookingCancelled = "booking.cancelled";
    public const string BookingRestored = "booking.restored";
    public const string BookingStatusChanged = "booking.status_changed";

    public const string WaitlistJoined = "waitlist.joined";
    public const string WaitlistNotified = "waitlist.notified";
    public const string WaitlistSeated = "waitlist.seated";
    public const string WaitlistLeft = "waitlist.left";

    /// <summary>Synthetic ping event queued by the admin test action; always accepted by any plugin.</summary>
    public const string PluginTest = "plugin.test";

    public static readonly IReadOnlyList<string> SubscribableOrdered =
    [
        BookingCreated,
        BookingUpdated,
        BookingCancelled,
        BookingRestored,
        BookingStatusChanged,
        WaitlistJoined,
        WaitlistNotified,
        WaitlistSeated,
        WaitlistLeft,
    ];

    public static readonly HashSet<string> Subscribable =
        new(SubscribableOrdered, StringComparer.Ordinal);

    public static bool IsSubscribable(string? eventType)
        => eventType is not null && Subscribable.Contains(eventType);
}
