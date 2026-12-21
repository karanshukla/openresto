using CustomAccessibility.Attributes;
using Microsoft.EntityFrameworkCore;
using OpenRestoApi.Core.Application.Interfaces;
using OpenRestoApi.Core.Domain;

namespace OpenRestoApi.Infrastructure.Persistence.Repositories;

[OnlyAccessibleBy("OpenRestoApi.Extensions.ServiceCollectionExtensions")]
[OnlyAccessibleBy("OpenRestoApi.Tests.Services.BookingServiceTests")]
[ExternalAccessAllowed]
internal sealed class BookingPaymentRepository(AppDbContext db) : IBookingPaymentRepository
{
    public Task<Booking?> GetBookingByCheckoutSessionAsync(string checkoutSessionId)
        => WithDetails().FirstOrDefaultAsync(b => b.Payment!.CheckoutSessionId == checkoutSessionId);

    public Task<Booking?> GetBookingAsync(int bookingId)
        => WithDetails().FirstOrDefaultAsync(b => b.Id == bookingId);

    public Task<List<Booking>> GetAbandonedAsync(DateTime startedBeforeUtc)
        => WithDetails()
            .Where(b => b.Payment!.State == BookingPaymentState.Pending && b.Payment.CreatedAt < startedBeforeUtc)
            .ToListAsync();

    public async Task DeleteBookingAsync(Booking booking)
    {
        db.Bookings.Remove(booking);
        await db.SaveChangesAsync();
    }

    public Task SaveChangesAsync() => db.SaveChangesAsync();

    /// <summary>What the confirmation email and plugin events read off a booking.</summary>
    private IQueryable<Booking> WithDetails()
        => db.Bookings
            .Include(b => b.Table)
            .Include(b => b.Section)
            .Include(b => b.TableGroup)!
                .ThenInclude(g => g.Members)
                    .ThenInclude(m => m.Table)
            .Include(b => b.Restaurant);
}
