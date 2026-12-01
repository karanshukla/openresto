using OpenRestoApi.Core.Application.Utilities;
using OpenRestoApi.Core.Domain;

namespace OpenRestoApi.Core.Application.Services;

/// <summary>
/// Wording for an online booking or hold turned away because its start time does not align with
/// the location's <see cref="Restaurant.BookingSlotIntervalMinutes"/> grid. Booking creation and
/// hold placement reject on the same rule (<see cref="Restaurant.IsOnBookingSlotInterval"/>), so
/// they share one message, code and argument.
/// </summary>
public static class SlotIntervalHelper
{
    public readonly record struct Rejection(
        string Message,
        string Code,
        IReadOnlyDictionary<string, object>? Args);

    public static Rejection RejectionFor(Restaurant restaurant)
    {
        int minutes = restaurant.EffectiveSlotIntervalMinutes();
        return new Rejection(
            $"Bookings at this location start every {minutes} minutes. Please choose an available time slot.",
            ErrorCodes.BookingOffSlotInterval,
            new Dictionary<string, object> { ["minutes"] = minutes });
    }
}
