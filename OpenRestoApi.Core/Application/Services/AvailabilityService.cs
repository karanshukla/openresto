using OpenRestoApi.Core.Application.DTOs;
using OpenRestoApi.Core.Application.Exceptions;
using OpenRestoApi.Core.Application.Interfaces;
using OpenRestoApi.Core.Application.Utilities;
using OpenRestoApi.Core.Domain;

namespace OpenRestoApi.Core.Application.Services;

public sealed class AvailabilityService(
    IBookingRepository bookingRepository,
    IRestaurantRepository restaurantRepository,
    IHoldService holdService) : IAvailabilityService
{
    private readonly IBookingRepository _bookingRepository = bookingRepository;
    private readonly IRestaurantRepository _restaurantRepository = restaurantRepository;
    private readonly IHoldService _holdService = holdService;

    public async Task<AvailabilityResponseDto> GetAvailabilityAsync(int restaurantId, DateTime bookingDate, int seats)
    {
        Restaurant? restaurant = await _restaurantRepository.GetByIdAsync(restaurantId)
            ?? throw new NotFoundException("Restaurant not found.") { Code = ErrorCodes.RestaurantNotFound };

        TimeZoneInfo tz = TimeZoneHelper.Resolve(restaurant.Timezone);

        IEnumerable<Booking> activeBookings = await _bookingRepository.GetActiveBookingsForDateAsync(restaurantId, bookingDate);

        // bookingDate arrives as YYYY-MM-DD, already the local date in the restaurant's
        // timezone. Converting it from UTC would shift midnight into the previous day for any
        // UTC-negative timezone.
        DateTime localDate = bookingDate.Date;
        DateTime nowUtc = DateTime.UtcNow;

        if (!OffersOnlineBookingsOn(restaurant, localDate, seats, nowUtc))
        {
            return NoSlots(restaurantId, bookingDate);
        }

        (DateTime localStart, DateTime localEnd) = ServiceWindowHelper.LocalWindowFor(restaurant, localDate);
        DateTime lastStart = LastBookableStart(restaurant, localDate, localEnd);
        var reservations = new UnitReservations(restaurant, activeBookings);
        List<Table> eligibleTables = EligibleTables(restaurant, seats);
        List<TableGroup> eligibleGroups = EligibleGroups(restaurant, seats);
        int durationMinutes = BookingDuration.For(restaurant, seats);

        var slots = new List<TimeSlotDto>();
        for (DateTime current = localStart; current < localEnd && current <= lastStart; current = current.AddMinutes(SlotInterval(restaurant)))
        {
            if (SkippedByClockChange(current, tz))
            {
                continue;
            }

            DateTime slotUtc = TimeZoneInfo.ConvertTimeToUtc(current, tz);

            // A pause closes the slots inside its window only; later sittings — including
            // later today — stay bookable. A slot inside the minimum notice, or one this party
            // would push over the cover cap, is closed the same way.
            if (restaurant.IsPausedFor(slotUtc)
                || restaurant.IsInsideBookingNotice(slotUtc, nowUtc)
                || !HasPacingRoom(restaurant, activeBookings, slotUtc, seats))
            {
                slots.Add(ClosedSlot(current));
                continue;
            }

            List<int> availableTableIds = eligibleTables
                .Where(t => IsTableFree(t.Id, reservations, slotUtc, durationMinutes))
                .Select(t => t.Id)
                .ToList();
            List<int> availableGroupIds = eligibleGroups
                .Where(g => IsGroupFree(g, reservations, slotUtc, durationMinutes))
                .Select(g => g.Id)
                .ToList();

            slots.Add(new TimeSlotDto
            {
                Time = FormatSlotTime(current),
                IsAvailable = availableTableIds.Count > 0 || availableGroupIds.Count > 0,
                AvailableTableIds = availableTableIds,
                AvailableGroupIds = availableGroupIds,
                Category = GetCategory(current)
            });
        }

        return new AvailabilityResponseDto
        {
            RestaurantId = restaurantId,
            Date = bookingDate,
            Slots = slots
        };
    }

    private static AvailabilityResponseDto NoSlots(int restaurantId, DateTime bookingDate) => new()
    {
        RestaurantId = restaurantId,
        Date = bookingDate,
        Slots = new List<TimeSlotDto>()
    };

    private static TimeSlotDto ClosedSlot(DateTime local) => new()
    {
        Time = FormatSlotTime(local),
        IsAvailable = false,
        AvailableTableIds = new List<int>(),
        Category = GetCategory(local)
    };

    /// <summary>
    /// The latest local start the grid may offer: the day's last booking time when it has one,
    /// otherwise anything before close. Slots past it are left out rather than marked closed,
    /// since the service is still open then and "unavailable" would read as "fully booked".
    /// </summary>
    /// <seealso>AvailabilityServiceTests.GetAvailabilityAsync_OffersTheSlotAtTheLastBookingTime</seealso>
    /// <seealso>AvailabilityServiceTests.GetAvailabilityAsync_OffersNoSlotAfterTheLastBookingTime</seealso>
    /// <seealso>AvailabilityServiceTests.GetAvailabilityAsync_OffersSlotsUpToClose_WhenNoLastBookingTimeIsSet</seealso>
    private static DateTime LastBookableStart(Restaurant restaurant, DateTime localDate, DateTime localEnd)
        => ServiceWindowHelper.LastBookingCutoffFor(restaurant, localDate) ?? localEnd;

    /// <summary>
    /// Whether the grid has anything to offer <paramref name="seats"/> guests on
    /// <paramref name="localDate"/> at all: the date has to be open and taking online bookings,
    /// inside the booking horizon, and the party inside the online party size limits. Each of
    /// these empties the whole day, so the answer is an empty slot list rather than a closed one.
    /// </summary>
    /// <seealso>AvailabilityServiceTests.GetAvailabilityAsync_ReturnsNoSlots_OnAClosedDate</seealso>
    /// <seealso>AvailabilityServiceTests.GetAvailabilityAsync_ReturnsNoSlots_OnAWalkInOnlyDate</seealso>
    /// <seealso>AvailabilityServiceTests.GetAvailabilityAsync_ReturnsNoSlots_PastTheBookingHorizon</seealso>
    /// <seealso>AvailabilityServiceTests.GetAvailabilityAsync_ReturnsNoSlots_ForAPartyOverTheOnlineMaximum</seealso>
    private static bool OffersOnlineBookingsOn(Restaurant restaurant, DateTime localDate, int seats, DateTime nowUtc)
        => ServiceWindowHelper.IsOpenOn(restaurant, localDate)
            && !WalkInPolicy.IsWalkInOnlyOn(restaurant, localDate)
            && !OnlineBookingLimits.IsBeyondHorizonOn(restaurant, localDate, nowUtc)
            && restaurant.AcceptsOnlinePartySize(seats);

    /// <summary>
    /// A wall-clock time the clocks jump over when daylight saving starts. It names no instant, so
    /// it is no slot; converting it would throw.
    /// </summary>
    /// <seealso>AvailabilityServiceTests.GetAvailabilityAsync_LeavesOutTheHourTheClocksSkip</seealso>
    /// <seealso>AvailabilityServiceTests.GetAvailabilityAsync_OffersThatHour_OnAnOrdinaryNight</seealso>
    private static bool SkippedByClockChange(DateTime local, TimeZoneInfo tz) => tz.IsInvalidTime(local);

    private static string FormatSlotTime(DateTime local)
        => local.ToString("HH:mm", System.Globalization.CultureInfo.InvariantCulture);

    /// <summary>
    /// A zero or negative stored interval would spin the slot loop forever. Validation keeps
    /// the column to 15/30/60, so this only ever catches a stale or hand-edited row.
    /// </summary>
    internal static int SlotInterval(Restaurant restaurant)
        => restaurant.EffectiveSlotIntervalMinutes();

    /// <summary>Whether this party still fits under the cover cap in the slot starting at <paramref name="slotUtc"/>.</summary>
    /// <seealso>AvailabilityServiceTests.GetAvailabilityAsync_ClosesASlot_ThePartyWouldTakeOverTheCoverCap</seealso>
    private static bool HasPacingRoom(Restaurant restaurant, IEnumerable<Booking> activeBookings, DateTime slotUtc, int seats)
        => (CoverPacing.Remaining(restaurant, activeBookings, slotUtc) ?? int.MaxValue) >= seats;

    /// <summary>Tables that can seat the party online. Walk-in-only tables are never offered.</summary>
    /// <seealso>AvailabilityServiceTests.GetAvailabilityAsync_NeverOffersAWalkInOnlyTable</seealso>
    private static List<Table> EligibleTables(Restaurant restaurant, int seats)
        => restaurant.Sections
            ?.SelectMany(s => s.Tables ?? new List<Table>())
            .Where(t => t != null && !t.WalkInOnly && restaurant.CanSeat(t.Seats, seats))
            .ToList() ?? new List<Table>();

    /// <summary>
    /// Combinable groups are bookable units alongside the individual tables. Member tables
    /// stay in the eligible set — grouping a table does not stop it being booked on its own —
    /// so the mutual exclusion between a member and its group is resolved per slot by
    /// <see cref="UnitReservations"/> rather than by hiding the members here. A group holding a
    /// walk-in-only table is left out, or booking it online would take that table.
    /// </summary>
    /// <seealso>AvailabilityServiceTests.GetAvailabilityAsync_StillOffersGroupMembers_Individually</seealso>
    /// <seealso>AvailabilityServiceTests.GetAvailabilityAsync_RemovesGroupMember_WhenReservedByItsGroupBooking</seealso>
    /// <seealso>AvailabilityServiceTests.GetAvailabilityAsync_NeverOffersAGroupWithAWalkInOnlyMember</seealso>
    private static List<TableGroup> EligibleGroups(Restaurant restaurant, int seats)
        => (restaurant.Groups ?? Enumerable.Empty<TableGroup>())
            .Where(g => !g.HasWalkInOnlyMember() && restaurant.CanSeat(g.CombinedSeats, seats))
            .ToList();

    /// <summary>
    /// 
    /// </summary>
    /// <seealso>AvailabilityServiceTests.GetAvailabilityAsync_RefusesALargePartyAGapThatOnlyFitsTheSmallerTurnTime</seealso>
    private bool IsTableFree(int tableId, UnitReservations reservations, DateTime slotUtc, int durationMinutes)
        => !reservations.IsTableReserved(tableId, slotUtc, slotUtc.AddMinutes(durationMinutes))
            && !_holdService.IsTableHeld(tableId, slotUtc, durationMinutes: durationMinutes);

    private bool IsGroupFree(TableGroup group, UnitReservations reservations, DateTime slotUtc, int durationMinutes)
        => !reservations.IsGroupReserved(group, slotUtc, slotUtc.AddMinutes(durationMinutes))
            && group.Members.All(m => !_holdService.IsTableHeld(m.TableId, slotUtc, durationMinutes: durationMinutes));

    /// <summary>
    /// Indexes the day's bookings so each slot can be answered without rescanning them. A
    /// group booking stores <c>TableId = null</c>, so it is invisible to a table-keyed lookup;
    /// its members' table ids are resolved up front, or a table reserved by its group's
    /// booking would be advertised as available.
    /// </summary>
    private sealed class UnitReservations
    {
        private readonly int _defaultDurationMinutes;
        private readonly Dictionary<int, List<Booking>> _byTable;
        private readonly List<Booking> _groupBookings;
        private readonly List<(int TableId, Booking Booking)> _tablesHeldByGroupBookings;

        public UnitReservations(Restaurant restaurant, IEnumerable<Booking> activeBookings)
        {
            _defaultDurationMinutes = restaurant.DefaultBookingDurationMinutes;

            _byTable = activeBookings
                .Where(b => b.TableId.HasValue)
                .GroupBy(b => b.TableId!.Value)
                .ToDictionary(g => g.Key, g => g.ToList());

            _groupBookings = activeBookings.Where(b => b.TableGroupId.HasValue).ToList();

            Dictionary<int, HashSet<int>> memberTableIdsByGroup = (restaurant.Groups ?? Enumerable.Empty<TableGroup>())
                .ToDictionary(g => g.Id, g => g.Members.Select(m => m.TableId).ToHashSet());

            _tablesHeldByGroupBookings = _groupBookings
                .Where(b => memberTableIdsByGroup.ContainsKey(b.TableGroupId!.Value))
                .SelectMany(b => memberTableIdsByGroup[b.TableGroupId!.Value].Select(id => (id, b)))
                .ToList();
        }

        public bool IsTableReserved(int tableId, DateTime slotUtc, DateTime slotEndUtc)
        {
            if (_byTable.TryGetValue(tableId, out List<Booking>? tableBookings)
                && tableBookings.Any(b => Overlaps(b, slotUtc, slotEndUtc)))
            {
                return true;
            }

            return _tablesHeldByGroupBookings.Any(x => x.TableId == tableId && Overlaps(x.Booking, slotUtc, slotEndUtc));
        }

        public bool IsGroupReserved(TableGroup group, DateTime slotUtc, DateTime slotEndUtc)
            => _groupBookings.Any(b => b.TableGroupId == group.Id && Overlaps(b, slotUtc, slotEndUtc))
                || group.Members.Any(m => IsTableReserved(m.TableId, slotUtc, slotEndUtc));

        private bool Overlaps(Booking booking, DateTime slotUtc, DateTime slotEndUtc)
            => booking.Date < slotEndUtc
                && (booking.EndTime ?? booking.Date.AddMinutes(_defaultDurationMinutes)) > slotUtc;
    }

    // Windows are calibrated to North American restaurant data (Toast/Square/Yelp): lunch
    // peaks 12–1 PM with 2 PM starting the afternoon dead zone, dinner peaks at 6 PM (22% at
    // 5 PM, 37% at 6 PM) and drops sharply after 9 PM.
    private static string GetCategory(DateTime time)
    {
        TimeSpan t = time.TimeOfDay;
        if (t >= new TimeSpan(11, 30, 0) && t < new TimeSpan(14, 0, 0))
        {
            return "Lunch";
        }
        if (t >= new TimeSpan(17, 0, 0) && t < new TimeSpan(21, 0, 0))
        {
            return "Dinner";
        }
        return "Off-Peak";
    }
}
