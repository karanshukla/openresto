using OpenRestoApi.Core.Application.Interfaces;
using OpenRestoApi.Core.Application.Utilities;
using OpenRestoApi.Core.Domain;

namespace OpenRestoApi.Core.Application.Services;

/// <summary>
/// Pre-flight validation for table holds. Enforces the same open-hours / walk-in /
/// pause / past-date policy as <c>BookingService.CreateBookingAsync</c>, then checks
/// for a conflicting confirmed booking. Extracted from <c>HoldsController</c> so the
/// controller is a thin HTTP mapper. Stateless apart from its repository dependencies;
/// safe to share one Scoped instance per request.
/// </summary>
public sealed class HoldPolicyService(
    IRestaurantRepository restaurantRepository,
    IBookingRepository bookingRepository) : IHoldPolicyService
{
    private readonly IRestaurantRepository _restaurantRepository = restaurantRepository;
    private readonly IBookingRepository _bookingRepository = bookingRepository;

    public async Task<HoldPolicyResult> ValidateAsync(int restaurantId, int tableId, DateTime requestedDate, int seats)
    {
        HoldPolicyResult restaurantPolicy = await ValidateRestaurantPolicyAsync(restaurantId, requestedDate, seats);
        if (restaurantPolicy.Status != HoldPolicyStatus.Eligible)
        {
            return restaurantPolicy;
        }

        DateTime bookingDate = restaurantPolicy.BookingDate;
        Restaurant restaurant = restaurantPolicy.Restaurant!;
        if (!restaurant.GuestsChooseTable)
        {
            return HoldPolicyResult.Rejected(TableChoice.DisabledMessage, ErrorCodes.BookingTableChoiceDisabled);
        }

        bool walkInOnly = restaurant.Sections?
            .SelectMany(s => s.Tables ?? [])
            .Any(t => t.Id == tableId && t.WalkInOnly) == true;
        if (walkInOnly)
        {
            return HoldPolicyResult.Booked("This table is kept for walk-ins and can't be booked online.", ErrorCodes.TableWalkInOnly);
        }

        // Existing confirmed booking on the same table.
        bool alreadyBooked = await _bookingRepository.IsTableBookedOnDateAsync(
            tableId, bookingDate, BookingDuration.For(restaurant, seats));
        if (alreadyBooked)
        {
            return HoldPolicyResult.Booked("This table is already booked for that time.", ErrorCodes.BookingTableConflict);
        }

        return restaurantPolicy;
    }

    public async Task<HoldPolicyResult> ValidateAnyTableAsync(int restaurantId, DateTime requestedDate, int seats)
    {
        // Same restaurant-level policy gates as ValidateAsync, but no per-table booking
        // check — the caller will compute the candidate pool and HoldService.PlaceAutoHold
        // will atomically pick the first free table under its lock.
        return await ValidateRestaurantPolicyAsync(restaurantId, requestedDate, seats);
    }

    /// <summary>
    /// Shared restaurant-level policy checks (1–6 of the original ValidateAsync): fetch +
    /// timezone-normalize + past-date + pause + walk-in + operating hours. Returns
    /// <see cref="HoldPolicyStatus.Eligible"/> with the resolved restaurant and UTC booking
    /// date, or the appropriate rejection status. The per-table booking check is left to
    /// the callers because auto-assign needs to evaluate it per-candidate, not upfront.
    /// </summary>
    /// <seealso>HoldPolicyServiceTests.ValidateAsync_ReturnsRejected_PastTheBookingHorizon</seealso>
    /// <seealso>HoldPolicyServiceTests.ValidateAsync_ReturnsEligible_OnTheLastDayOfTheBookingHorizon</seealso>
    /// <seealso>HoldPolicyServiceTests.ValidateAsync_ReturnsRejected_InsideTheMinimumNotice</seealso>
    /// <seealso>HoldPolicyServiceTests.ValidateAsync_ReturnsRejected_ForAPartyOverTheOnlineMaximum</seealso>
    /// <seealso>HoldPolicyServiceTests.ValidateAsync_ReturnsRejected_OnAClosedDate</seealso>
    /// <seealso>HoldPolicyServiceTests.ValidateAsync_ReturnsRejected_OnAWalkInOnlyDate</seealso>
    /// <seealso>HoldPolicyServiceTests.ValidateAsync_ReturnsRejected_OffTheBookingSlotInterval</seealso>
    /// <seealso>HoldPolicyServiceTests.ValidateAsync_ReturnsEligible_OnTheBookingSlotInterval</seealso>
    private async Task<HoldPolicyResult> ValidateRestaurantPolicyAsync(int restaurantId, DateTime requestedDate, int seats)
    {
        // 1. Fetch restaurant first to get its timezone.
        Restaurant? restaurant = await _restaurantRepository.GetByIdAsync(restaurantId);
        if (restaurant == null)
        {
            return HoldPolicyResult.NotFound();
        }

        // 2. Normalize date: if Unspecified, treat as restaurant local and convert to UTC.
        DateTime bookingDate = TimeZoneHelper.ConvertLocalToUtc(requestedDate, restaurant.Timezone);

        // 3. Past-date guard (same 5-min tolerance as booking create/cancel).
        if (bookingDate < DateTime.UtcNow.AddMinutes(-Booking.CancellationGraceMinutes))
        {
            return HoldPolicyResult.Rejected("Cannot hold a table for a past time.", ErrorCodes.BookingPastDate);
        }

        // 4. Pause window — scoped to the sittings inside it, not to every future date.
        if (restaurant.IsPausedFor(bookingDate))
        {
            PauseHelper.Rejection pause = PauseHelper.RejectionFor(restaurant);
            return HoldPolicyResult.Rejected(pause.Message, pause.Code, pause.Args);
        }

        // 5. Booking horizon, minimum notice and online party size.
        if (BookingLimitsHelper.RejectionFor(restaurant, bookingDate, seats, DateTime.UtcNow) is BookingLimitsHelper.Rejection limit)
        {
            return HoldPolicyResult.Rejected(limit.Message, limit.Code, limit.Args);
        }

        // 6. Walk-in-only policy (location-wide, per ISO day or per date).
        if (restaurant.IsWalkInOnlyAt(bookingDate))
        {
            return HoldPolicyResult.Rejected(
                restaurant.WalkInOnly
                    ? "This location accepts walk-ins only and does not take online bookings."
                    : "This location accepts walk-ins only on the selected day.",
                restaurant.WalkInOnly ? ErrorCodes.BookingWalkInOnly : ErrorCodes.BookingWalkInOnlyToday);
        }

        // 7. Operating hours / open days / closed dates.
        if (!restaurant.IsOpenAt(bookingDate))
        {
            return HoldPolicyResult.Rejected("The restaurant is closed at the requested time.", ErrorCodes.RestaurantClosedAtTime);
        }

        // 8. Last booking time — open, but the book for that service has closed.
        if (!restaurant.IsAcceptingBookingsAt(bookingDate))
        {
            LastBookingHelper.Rejection cutoff = LastBookingHelper.RejectionFor(restaurant, bookingDate);
            return HoldPolicyResult.Rejected(cutoff.Message, cutoff.Code, cutoff.Args);
        }

        // 9. Booking start-time interval — aligns online holds with the availability grid.
        if (!restaurant.IsOnBookingSlotInterval(bookingDate))
        {
            SlotIntervalHelper.Rejection interval = SlotIntervalHelper.RejectionFor(restaurant);
            return HoldPolicyResult.Rejected(interval.Message, interval.Code, interval.Args);
        }

        return HoldPolicyResult.Eligible(restaurant, bookingDate);
    }
}
