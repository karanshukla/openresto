using OpenRestoApi.Core.Domain;

namespace OpenRestoApi.Core.Application.Interfaces;

public interface IBookingPaymentRepository
{
    /// <summary>The booking with its restaurant and payment, as the webhook names it by its checkout session.</summary>
    Task<Booking?> GetBookingByCheckoutSessionAsync(string checkoutSessionId);

    Task<Booking?> GetBookingAsync(int bookingId);

    /// <summary>Bookings whose payment step was started before <paramref name="startedBeforeUtc"/> and never finished.</summary>
    Task<List<Booking>> GetAbandonedAsync(DateTime startedBeforeUtc);

    Task DeleteBookingAsync(Booking booking);

    Task SaveChangesAsync();
}
