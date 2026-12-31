using System.Collections.Concurrent;
using OpenRestoApi.Core.Application.DTOs;
using OpenRestoApi.Core.Application.Exceptions;
using OpenRestoApi.Core.Application.Interfaces;
using OpenRestoApi.Core.Application.Mappings;
using OpenRestoApi.Core.Application.Utilities;
using OpenRestoApi.Core.Domain;

namespace OpenRestoApi.Core.Application.Services;

public class BookingService(
    IBookingRepository bookingRepository,
    ITableRepository tableRepository,
    IRestaurantRepository restaurantRepository,
    IHoldService holdService,
    BookingMapper mapper,
    TableAutoAssigner autoAssigner,
    ITableGroupRepository tableGroupRepository,
    IBookingConfirmationService? confirmationService = null,
    INotificationQueue? notificationQueue = null,
    ICurrentUserService? currentUser = null,
    IPluginEventPublisher? pluginEvents = null,
    BookingPaymentService? payments = null,
    IBrandSettingsRepository? brandSettingsRepository = null,
    ICapService? capService = null)
{
    public BookingService(
        IBookingRepository bookingRepository,
        ITableRepository tableRepository,
        IRestaurantRepository restaurantRepository,
        IHoldService holdService,
        BookingMapper mapper,
        TableAutoAssigner autoAssigner,
        ITableGroupRepository tableGroupRepository,
        IBookingConfirmationService? confirmationService,
        INotificationQueue? notificationQueue,
        ICurrentUserService? currentUser)
        : this(bookingRepository, tableRepository, restaurantRepository, holdService, mapper,
            autoAssigner, tableGroupRepository, confirmationService, notificationQueue, currentUser, null)
    { }

    private static readonly ConcurrentDictionary<int, SemaphoreSlim> _bookingGates = new();

    private readonly IBookingRepository _bookingRepository = bookingRepository;
    private readonly ITableRepository _tableRepository = tableRepository;
    private readonly IRestaurantRepository _restaurantRepository = restaurantRepository;
    private readonly IHoldService _holdService = holdService;
    private readonly BookingMapper _mapper = mapper;
    private readonly TableAutoAssigner _autoAssigner = autoAssigner;
    private readonly ITableGroupRepository _tableGroupRepository = tableGroupRepository;
    private readonly IBookingConfirmationService? _confirmationService = confirmationService;
    private readonly INotificationQueue? _notificationQueue = notificationQueue;
    private readonly ICurrentUserService _currentUser = currentUser ?? NullCurrentUserService.Instance;
    private readonly IPluginEventPublisher _pluginEvents = pluginEvents ?? NullPluginEventPublisher.Instance;
    private readonly BookingPaymentService? _payments = payments;
    private readonly IBrandSettingsRepository? _brandSettingsRepository = brandSettingsRepository;
    private readonly ICapService? _capService = capService;

    public virtual async Task<BookingDto> CreateBookingAsync(BookingDto bookingDto)
    {
        if (!EmailValidator.IsValid(bookingDto.CustomerEmail))
        {
            throw new ValidationException("That email address doesn't look right.") { Code = ErrorCodes.BookingEmailInvalid };
        }

        await RejectIfCaptchaRequiredAndInvalidAsync(bookingDto.CapToken);

        Restaurant restaurant = await _restaurantRepository.GetByIdAsync(bookingDto.RestaurantId)
            ?? throw new NotFoundException("Restaurant not found.") { Code = ErrorCodes.RestaurantNotFound };

        // An Unspecified date is the restaurant's local time; every check below runs on UTC.
        DateTime bookingDate = TimeZoneHelper.ConvertLocalToUtc(bookingDto.Date, restaurant.Timezone);

        RejectIfClosedToOnlineBookings(restaurant, bookingDate, bookingDto.Seats);
        RejectIfPartySizeOutOfRange(bookingDto.Seats);
        RejectIfGuestMayNotChooseTable(restaurant, bookingDto);
        PaymentRequirement? payment = _payments?.RequirementFor(restaurant, bookingDto.Seats);

        Booking newBooking;
        SemaphoreSlim gate = _bookingGates.GetOrAdd(restaurant.Id, static _ => new SemaphoreSlim(1, 1));
        await gate.WaitAsync();
        try
        {
            newBooking = await PlaceBookingAsync(bookingDto, restaurant, bookingDate, payment);
        }
        finally
        {
            gate.Release();
        }

        if (newBooking.IsAwaitingPayment)
        {
            await _payments!.StartCheckoutAsync(newBooking, restaurant);
        }
        else
        {
            await AnnounceBookingAsync(newBooking, restaurant);
        }

        return _mapper.ToDtoWithGroup(newBooking);
    }

    private async Task RejectIfCaptchaRequiredAndInvalidAsync(string? capToken)
    {
        if (_brandSettingsRepository == null || _capService == null)
        {
            return;
        }

        BrandSettings? brand = await _brandSettingsRepository.GetAsync();
        if (brand?.BookingCaptchaEnabled != true)
        {
            return;
        }

        if (string.IsNullOrWhiteSpace(capToken))
        {
            throw new ValidationException("Please complete the human verification before booking.")
            {
                Code = ErrorCodes.BookingCaptchaRequired
            };
        }

        if (!_capService.TryConsumeToken(capToken))
        {
            throw new ValidationException("Human verification expired or invalid. Please try again.")
            {
                Code = ErrorCodes.BookingCaptchaInvalid
            };
        }
    }

    /// <summary>
    /// Every check here reads the bookings already written and then writes one, so two requests for
    /// the same unit or the last covers of a slot must not interleave. The caller serialises them per
    /// location; holds live in this process too, so a process-wide lock is the whole of it.
    /// </summary>
    /// <seealso>BookingServiceTests.CreateBookingAsync_ConcurrentRequestsForOneTable_BookItOnce</seealso>
    private async Task<Booking> PlaceBookingAsync(BookingDto bookingDto, Restaurant restaurant, DateTime bookingDate, PaymentRequirement? payment)
    {
        await RejectIfOverCoverCapAsync(restaurant, bookingDate, bookingDto.Seats);

        if (bookingDto.TableGroupId.HasValue && bookingDto.TableId is null)
        {
            return await CreateGroupBookingAsync(bookingDto, restaurant, bookingDate, payment);
        }

        if (bookingDto.TableId is null)
        {
            await ResolveAutoAssignAsync(bookingDto, restaurant, bookingDate);
        }
        else if (bookingDto.SectionId is null)
        {
            throw new ValidationException("Specify the SectionId of the TableId, or omit TableId for auto-assign.") { Code = ErrorCodes.BookingAmbiguousTableSelection };
        }

        // Auto-assign may have landed on a group rather than a table.
        if (bookingDto.TableGroupId.HasValue)
        {
            return await CreateGroupBookingAsync(bookingDto, restaurant, bookingDate, payment);
        }

        int tableId = bookingDto.TableId!.Value;
        int sectionId = bookingDto.SectionId!.Value;
        int durationMinutes = BookingDuration.For(restaurant, bookingDto.Seats);

        Table table = await _tableRepository.GetForRestaurantAsync(tableId, sectionId, restaurant.Id)
            ?? throw new ValidationException("Invalid table for this restaurant.") { Code = ErrorCodes.BookingInvalidTableForRestaurant };

        bool alreadyBooked = await _bookingRepository.IsUnitBookedOnDateAsync(
            tableId, tableGroupId: null, bookingDate, durationMinutes);
        if (alreadyBooked)
        {
            throw new ConflictException("This table is already booked for that time.") { Code = ErrorCodes.BookingTableConflict };
        }

        bool heldByOther = _holdService.IsTableHeld(
            tableId, bookingDate, excludeHoldId: bookingDto.HoldId,
            durationMinutes: durationMinutes);
        if (heldByOther)
        {
            throw new ConflictException("This table is currently being held by another user. Please try again shortly.") { Code = ErrorCodes.BookingTableHeld };
        }

        RejectIfTableCannotSeat(table, restaurant, bookingDto.Seats);
        if (table.WalkInOnly)
        {
            throw WalkInOnlyTable();
        }

        Booking booking = _mapper.ToEntity(bookingDto);
        booking.Date = bookingDate;
        booking.BookingRef = BookingRefFactory.GenerateFor(restaurant);
        booking.EndTime = bookingDate.AddMinutes(durationMinutes);
        booking.Table = table;
        booking.Section = table.Section;
        booking.Restaurant = restaurant;
        booking.Payment = payment is null ? null : _payments!.NewPendingPayment(payment);

        Booking newBooking = await _bookingRepository.AddAsync(booking);

        if (!string.IsNullOrEmpty(bookingDto.HoldId))
        {
            _holdService.ReleaseHold(bookingDto.HoldId);
        }

        return newBooking;
    }

    /// <summary>
    /// The ways a location refuses an online booking for a given sitting. Admin-recorded
    /// bookings go through <c>AdminService.CreateBookingAsync</c> and are deliberately exempt
    /// from all of them, so staff can still log a walk-in during a pause or after the day's
    /// last booking time.
    /// </summary>
    /// <seealso>BookingServiceTests.CreateBookingAsync_RejectsBooking_InsideThePauseWindow</seealso>
    /// <seealso>BookingServiceTests.CreateBookingAsync_AllowsBooking_AfterThePauseWindow</seealso>
    /// <seealso>BookingServiceTests.CreateBookingAsync_AcceptsABookingAtTheLastBookingTime</seealso>
    /// <seealso>BookingServiceTests.CreateBookingAsync_RejectsABookingAfterTheLastBookingTime</seealso>
    /// <seealso>BookingServiceTests.CreateBookingAsync_RejectsABookingPastTheHorizon</seealso>
    /// <seealso>BookingServiceTests.CreateBookingAsync_AcceptsABookingOnTheLastDayOfTheHorizon</seealso>
    /// <seealso>BookingServiceTests.CreateBookingAsync_RejectsABookingInsideTheMinimumNotice</seealso>
    /// <seealso>BookingServiceTests.CreateBookingAsync_RejectsAPartyOverTheOnlineMaximum</seealso>
    /// <seealso>BookingServiceTests.CreateBookingAsync_RejectsABookingOnAWalkInOnlyDate</seealso>
    /// <seealso>BookingServiceTests.CreateBookingAsync_RejectsABookingOutsideOpeningHours_WithoutAHold</seealso>
    /// <seealso>BookingServiceTests.CreateBookingAsync_AcceptsABookingInsideOpeningHours_WithoutAHold</seealso>
    /// <seealso>BookingServiceTests.CreateBookingAsync_RejectsABookingOffTheSlotInterval</seealso>
    /// <seealso>BookingServiceTests.CreateBookingAsync_AcceptsABookingOnTheSlotInterval</seealso>
    private static void RejectIfClosedToOnlineBookings(Restaurant restaurant, DateTime bookingDate, int seats)
    {
        DateTime nowUtc = DateTime.UtcNow;
        if (bookingDate < nowUtc.AddMinutes(-Booking.CancellationGraceMinutes))
        {
            throw new ConflictException("Cannot create a booking in the past.") { Code = ErrorCodes.BookingPastDate };
        }

        if (restaurant.IsPausedFor(bookingDate))
        {
            PauseHelper.Rejection pause = PauseHelper.RejectionFor(restaurant);
            throw new ConflictException(pause.Message) { Code = pause.Code, Args = pause.Args };
        }

        if (BookingLimitsHelper.RejectionFor(restaurant, bookingDate, seats, nowUtc) is BookingLimitsHelper.Rejection limit)
        {
            throw new ConflictException(limit.Message) { Code = limit.Code, Args = limit.Args };
        }

        if (restaurant.IsWalkInOnlyAt(bookingDate))
        {
            throw new ConflictException(restaurant.WalkInOnly
                ? "This location accepts walk-ins only and does not take online bookings."
                : "This location accepts walk-ins only on the selected day. Please choose another day or just come in.")
            { Code = restaurant.WalkInOnly ? ErrorCodes.BookingWalkInOnly : ErrorCodes.BookingWalkInOnlyToday };
        }

        if (!restaurant.IsOpenAt(bookingDate))
        {
            throw new ConflictException("The restaurant is closed at the requested time.") { Code = ErrorCodes.RestaurantClosedAtTime };
        }

        if (!restaurant.IsAcceptingBookingsAt(bookingDate))
        {
            LastBookingHelper.Rejection cutoff = LastBookingHelper.RejectionFor(restaurant, bookingDate);
            throw new ConflictException(cutoff.Message) { Code = cutoff.Code, Args = cutoff.Args };
        }

        if (!restaurant.IsOnBookingSlotInterval(bookingDate))
        {
            SlotIntervalHelper.Rejection interval = SlotIntervalHelper.RejectionFor(restaurant);
            throw new ConflictException(interval.Message) { Code = interval.Code, Args = interval.Args };
        }
    }

    /// <summary>
    /// Re-checks the cover cap at write time, since availability only reflected it when the guest
    /// loaded the page. A hold reserves a table, not covers, so two guests can race for the last
    /// seats in a slot and the second is refused here.
    /// </summary>
    /// <seealso>BookingServiceTests.CreateBookingAsync_AcceptsAPartyThatExactlyFillsTheCoverCap</seealso>
    /// <seealso>BookingServiceTests.CreateBookingAsync_RejectsAPartyOneGuestOverTheCoverCap</seealso>
    private async Task RejectIfOverCoverCapAsync(Restaurant restaurant, DateTime bookingDate, int seats)
    {
        if (restaurant.MaxCoversPerSlot is not int cap)
        {
            return;
        }

        DateTime slotStart = CoverPacing.SlotStartUtc(restaurant, bookingDate);
        IEnumerable<Booking> bookings = await _bookingRepository.GetActiveBookingsForDateAsync(restaurant.Id, bookingDate);
        int remaining = CoverPacing.Remaining(restaurant, bookings, slotStart)!.Value;
        if (seats > remaining)
        {
            string time = TimeZoneHelper.ConvertUtcToLocal(slotStart, restaurant.Timezone)
                .ToString("HH:mm", System.Globalization.CultureInfo.InvariantCulture);
            throw new ConflictException($"Only {remaining} more guests can start at {time}.")
            {
                Code = ErrorCodes.BookingPacingFull,
                Args = new Dictionary<string, object> { ["cap"] = cap, ["remaining"] = remaining, ["time"] = time }
            };
        }
    }

    private static ConflictException WalkInOnlyTable()
        => new("This table is kept for walk-ins and can't be booked online.") { Code = ErrorCodes.TableWalkInOnly };

    /// <summary>
    /// Defence in depth behind the DTO's <c>[Range]</c>: without it a party of zero clears the
    /// upper-bound capacity check on any table and persists.
    /// </summary>
    private static void RejectIfPartySizeOutOfRange(int seats)
    {
        if (seats < BookingLimits.MinSeats || seats > BookingLimits.MaxSeats)
        {
            throw new ValidationException(
                $"Party size must be between {BookingLimits.MinSeats} and {BookingLimits.MaxSeats}.")
            { Code = ErrorCodes.BookingPartySizeOutOfRange, Args = new Dictionary<string, object> { ["min"] = BookingLimits.MinSeats, ["max"] = BookingLimits.MaxSeats } };
        }
    }

    private static void RejectIfTableCannotSeat(Table? table, Restaurant? restaurant, int seats)
    {
        if (table == null)
        {
            return;
        }

        if (seats > table.Seats)
        {
            throw new ConflictException($"This table only has {table.Seats} seats, but {seats} guests were requested.") { Code = ErrorCodes.TableSeatsExceeded, Args = new Dictionary<string, object> { ["seats"] = table.Seats, ["requested"] = seats } };
        }

        if (restaurant?.ExceedsOversizeCap(table.Seats, seats) == true)
        {
            throw new ConflictException(
                $"This table has {table.Seats} seats, which is too large for a party of {seats}.")
            { Code = ErrorCodes.TableOversizeCap, Args = new Dictionary<string, object> { ["seats"] = table.Seats, ["partySize"] = seats } };
        }
    }

    /// <summary>
    /// Confirms a booking whose guest just finished paying: the confirmation email, admin push
    /// and plugin events a booking without payment sends at once.
    /// </summary>
    public virtual async Task<bool> HandlePaymentWebhookAsync(string body, string signatureHeader)
    {
        if (_payments is null || !_payments.IsEnabled)
        {
            return false;
        }

        Booking? confirmed = await _payments.HandleWebhookAsync(body, signatureHeader);
        if (confirmed is not null)
        {
            await AnnounceBookingAsync(confirmed, confirmed.Restaurant);
        }

        return true;
    }

    /// <summary>Settles checkouts whose webhook never came, announcing the bookings that turn out to be paid.</summary>
    /// <seealso>BookingServiceTests.SweepAbandonedPaymentsAsync_ConfirmsAPaidBooking_WhoseWebhookNeverCame</seealso>
    public virtual async Task SweepAbandonedPaymentsAsync()
    {
        if (_payments is null)
        {
            return;
        }

        foreach (Booking confirmed in await _payments.ExpireAbandonedAsync())
        {
            await AnnounceBookingAsync(confirmed, confirmed.Restaurant);
        }
    }

    /// <summary>Best-effort side effects: neither the push nor the email may fail the booking.</summary>
    private async Task AnnounceBookingAsync(Booking booking, Restaurant restaurant)
    {
        if (_notificationQueue != null)
        {
            _notificationQueue.EnqueueBookingCreated(booking, restaurant.Name);
            _notificationQueue.EnqueueCapacityCheck(restaurant.Id, restaurant.Name, booking.Date);
        }

        if (_confirmationService != null)
        {
            await _confirmationService.SendConfirmationAsync(booking, restaurant);
        }

        await _pluginEvents.PublishBookingCreatedAsync(booking, restaurant);
    }

    /// <summary>
    /// A location that picks tables itself refuses a guest booking that names a table or a group;
    /// the auto-assign path writes the picked unit onto the request only after this runs.
    /// </summary>
    /// <seealso>BookingServiceTests.CreateBookingAsync_RejectsAChosenTable_WhenGuestsMayNotChooseTables</seealso>
    /// <seealso>BookingServiceTests.CreateBookingAsync_RejectsAChosenGroup_WhenGuestsMayNotChooseTables</seealso>
    /// <seealso>BookingServiceTests.CreateBookingAsync_AutoAssignsWithinTheSection_WhenGuestsMayNotChooseTables</seealso>
    private static void RejectIfGuestMayNotChooseTable(Restaurant restaurant, BookingDto bookingDto)
    {
        if (!restaurant.GuestsChooseTable && (bookingDto.TableId.HasValue || bookingDto.TableGroupId.HasValue))
        {
            throw new ValidationException(TableChoice.DisabledMessage) { Code = ErrorCodes.BookingTableChoiceDisabled };
        }
    }

    /// <summary>
    /// Resolves an auto-assign request (no table; one section, or any) by writing concrete ids
    /// back onto <paramref name="bookingDto"/>, so everything downstream runs unchanged. A hold the caller
    /// already owns is adopted rather than re-raced; otherwise a fresh one is placed atomically.
    /// The resulting <see cref="BookingDto.HoldId"/> is always the one to release after persisting.
    /// </summary>
    private async Task ResolveAutoAssignAsync(BookingDto bookingDto, Restaurant restaurant, DateTime bookingDate)
    {
        if (await TryAdoptExistingHoldAsync(bookingDto, restaurant, bookingDate))
        {
            return;
        }

        IReadOnlyList<TableCandidate> candidates = await _autoAssigner.BuildCandidatesAsync(
            restaurant, bookingDto.Seats, bookingDate, sectionId: bookingDto.SectionId);

        if (candidates.Count == 0)
        {
            throw new ConflictException("No tables are available for the requested time and party size.") { Code = ErrorCodes.BookingNoTablesAvailable };
        }

        AutoAssignResult assigned = _holdService.PlaceAutoHold(
            restaurant.Id,
            candidates,
            bookingDate,
            currentHoldId: bookingDto.HoldId,
            BookingDuration.For(restaurant, bookingDto.Seats))
            ?? throw new ConflictException("All suitable tables are currently being held by other users. Please try again shortly.") { Code = ErrorCodes.BookingAllTablesHeld };

        if (assigned.IsGroup)
        {
            AssignGroup(bookingDto, assigned.TableGroupId, assigned.Members, assigned.SectionId);
        }
        else
        {
            bookingDto.TableId = assigned.TableId;
            bookingDto.SectionId = assigned.SectionId;
        }

        bookingDto.HoldId = assigned.HoldId;
    }

    /// <summary>
    /// A hold was placed atomically, so the unit behind it is the caller's until the booking lands
    /// or the hold expires — adopting it avoids racing for a second one. The hold only guards
    /// against other in-memory holds though, so the database is still asked whether the unit was
    /// booked in the meantime; if it was, the caller falls through to a fresh candidate search.
    /// </summary>
    private async Task<bool> TryAdoptExistingHoldAsync(BookingDto bookingDto, Restaurant restaurant, DateTime bookingDate)
    {
        if (string.IsNullOrEmpty(bookingDto.HoldId))
        {
            return false;
        }

        HoldEntry? held = _holdService.GetHold(bookingDto.HoldId);
        if (held is null || held.RestaurantId != restaurant.Id)
        {
            return false;
        }

        bool booked = await _bookingRepository.IsUnitBookedOnDateAsync(
            tableId: held.IsGroup ? null : held.TableId,
            tableGroupId: held.TableGroupId,
            bookingDate,
            BookingDuration.For(restaurant, bookingDto.Seats));
        if (booked)
        {
            return false;
        }

        if (held.IsGroup)
        {
            AssignGroup(bookingDto, held.TableGroupId, held.Members, held.SectionId);
        }
        else
        {
            bookingDto.TableId = held.TableId;
            bookingDto.SectionId = held.SectionId;
        }

        return true;
    }

    /// <summary>
    /// A group booking reserves the group, not one of its tables, so <c>TableId</c> is cleared —
    /// leaving a stale one behind would route the request back down the single-table path.
    /// </summary>
    private static void AssignGroup(BookingDto bookingDto, int? tableGroupId, IReadOnlyList<int> memberTableIds, int sectionId)
    {
        bookingDto.TableGroupId = tableGroupId;
        bookingDto.MemberTableIds = memberTableIds;
        bookingDto.SectionId = sectionId;
        bookingDto.TableId = null;
    }

    /// <summary>
    /// Persists a booking against a combinable-table group. The booking is written with
    /// <see cref="Booking.TableGroupId"/> set and <see cref="Booking.TableId"/> null: it reserves
    /// the group, not one of its tables.
    /// </summary>
    private async Task<Booking> CreateGroupBookingAsync(BookingDto bookingDto, Restaurant restaurant, DateTime bookingDate, PaymentRequirement? payment)
    {
        TableGroup group = await _tableGroupRepository.GetByIdWithMembersAsync(bookingDto.TableGroupId!.Value, restaurant.Id)
            ?? throw new NotFoundException("The selected table group no longer exists.") { Code = ErrorCodes.TableGroupNotFound };

        RejectIfGroupCannotSeat(group, restaurant, bookingDto.Seats);
        if (group.HasWalkInOnlyMember())
        {
            throw WalkInOnlyTable();
        }

        // Member tables come from the persisted group, never from the request: MemberTableIds is
        // part of the public POST body, so trusting it would let a caller omit members and skip the
        // hold check for the ones they left out.
        var memberIds = group.Members.Select(m => m.TableId).ToList();
        int durationMinutes = BookingDuration.For(restaurant, bookingDto.Seats);

        bool groupConflict = await _bookingRepository.IsUnitBookedOnDateAsync(
            tableId: null, tableGroupId: group.Id, bookingDate, durationMinutes);
        if (groupConflict)
        {
            throw new ConflictException("One of the combined tables is already booked for that time.") { Code = ErrorCodes.TableGroupBookingConflict };
        }

        bool anyMemberHeldByOther = memberIds.Any(id => _holdService.IsTableHeld(
            id, bookingDate, excludeHoldId: bookingDto.HoldId, durationMinutes: durationMinutes));
        if (anyMemberHeldByOther)
        {
            throw new ConflictException("One of the combined tables is currently being held by another user. Please try again shortly.") { Code = ErrorCodes.TableGroupHoldConflict };
        }

        Booking booking = _mapper.ToEntity(bookingDto);
        booking.Date = bookingDate;
        booking.BookingRef = BookingRefFactory.GenerateFor(restaurant);
        booking.EndTime = bookingDate.AddMinutes(durationMinutes);
        booking.TableId = null;
        booking.TableGroupId = group.Id;
        booking.TableGroup = group;
        // Kept so the admin grid can still group the booking by section.
        booking.SectionId = bookingDto.SectionId
            ?? group.Members.OrderBy(m => m.TableId).FirstOrDefault()?.Table?.SectionId;
        booking.Restaurant = restaurant;
        booking.Payment = payment is null ? null : _payments!.NewPendingPayment(payment);

        Booking newBooking = await _bookingRepository.AddAsync(booking);

        if (!string.IsNullOrEmpty(bookingDto.HoldId))
        {
            _holdService.ReleaseHold(bookingDto.HoldId);
        }

        return newBooking;
    }

    private static void RejectIfGroupCannotSeat(TableGroup group, Restaurant restaurant, int seats)
    {
        // A group that has lost members — a member table was deleted — is no longer a combinable
        // unit, and its stored CombinedSeats no longer describes anything real.
        if (group.Members.Count < 2)
        {
            throw new ConflictException("These tables can no longer be combined. Please pick another time or table.") { Code = ErrorCodes.TableGroupDisbanded };
        }

        if (seats > group.CombinedSeats)
        {
            throw new ConflictException(
                $"This group only has {group.CombinedSeats} combined seats, but {seats} guests were requested.")
            { Code = ErrorCodes.TableGroupSeatsExceeded, Args = new Dictionary<string, object> { ["seats"] = group.CombinedSeats, ["requested"] = seats } };
        }

        if (restaurant.ExceedsOversizeCap(group.CombinedSeats, seats))
        {
            throw new ConflictException(
                $"This group has {group.CombinedSeats} combined seats, which is too large for a party of {seats}.")
            { Code = ErrorCodes.TableGroupOversizeCap, Args = new Dictionary<string, object> { ["seats"] = group.CombinedSeats, ["partySize"] = seats } };
        }
    }

    // Admin-only read (see BookingsController) — the only path here that needs guest-visibility
    // redaction. GetBookingByRefAsync below is the customer's own unauthenticated lookup and must
    // never be redacted, so it deliberately does not route through BookingGuestVisibility.
    public virtual async Task<BookingDto?> GetBookingByIdAsync(int id)
    {
        Booking? booking = await _bookingRepository.GetByIdAsync(id);
        return booking == null ? null : BookingGuestVisibility.Apply(_mapper.ToDtoWithGroup(booking), _currentUser);
    }

    public virtual async Task<BookingDto?> GetBookingByRefAsync(string bookingRef)
    {
        Booking? booking = await _bookingRepository.GetByRefAsync(bookingRef);
        return booking == null ? null : _mapper.ToDtoWithGroup(booking);
    }

    // Admin-only read (see BookingsController) — see the note on GetBookingByIdAsync above.
    public virtual async Task<IEnumerable<BookingDto>> GetBookingsByRestaurantAsync(int restaurantId)
    {
        IEnumerable<Booking> bookings = await _bookingRepository.GetBookingsByRestaurantIdAsync(restaurantId);
        return BookingGuestVisibility.Apply(_mapper.ToDtoWithGroupList(bookings), _currentUser);
    }

    public virtual async Task UpdateBookingAsync(int id, BookingDto bookingDto)
    {
        Booking booking = _mapper.ToEntity(bookingDto);
        booking.Id = id;
        Restaurant? restaurant = await _restaurantRepository.GetByIdAsync(booking.RestaurantId);

        if (bookingDto.Seats > 0 && booking.TableId.HasValue)
        {
            Table? table = await _tableRepository.GetByIdAsync(booking.TableId.Value);
            RejectIfTableCannotSeat(table, restaurant, bookingDto.Seats);
        }

        if (!booking.EndTime.HasValue || booking.EndTime.Value < booking.Date)
        {
            booking.EndTime = booking.Date.AddMinutes(restaurant?.DefaultBookingDurationMinutes ?? 60);
        }

        await _bookingRepository.UpdateAsync(booking);
        await _pluginEvents.PublishBookingUpdatedAsync(booking, restaurant);
    }

    public virtual async Task DeleteBookingAsync(int id)
    {
        await _bookingRepository.DeleteAsync(id);
    }

    public virtual async Task<string?> GetRestaurantNameAsync(int restaurantId)
    {
        Restaurant? restaurant = await _restaurantRepository.GetByIdAsync(restaurantId);
        return restaurant?.Name;
    }

    public virtual async Task<bool> CancelBookingAsync(string bookingRef, string email)
    {
        Booking? booking = await _bookingRepository.GetByRefAsync(bookingRef);
        if (booking == null)
        {
            return false;
        }

        // Both misses return the same false, and neither is logged. A guessed ref is the whole
        // attack against this endpoint, so writing the stored address beside the supplied one put
        // a victim's email into stdout on every failed guess — the same PII the audit trail is
        // careful never to record. The 404 is the only thing a caller learns either way.
        if (!string.Equals(booking.CustomerEmail?.Trim(), email.Trim(), StringComparison.OrdinalIgnoreCase))
        {
            return false;
        }

        if (booking.IsCancelled)
        {
            return true;
        }

        if (!booking.CanBeCancelledAt(DateTime.UtcNow))
        {
            throw new ConflictException("Cannot cancel a booking that has already passed.") { Code = ErrorCodes.BookingAlreadyPast };
        }

        bool wasAnnounced = !booking.IsAwaitingPayment;
        booking.IsCancelled = true;
        booking.CancelledAt = DateTime.UtcNow;
        await _bookingRepository.UpdateAsync(booking);
        if (_payments is not null)
        {
            await _payments.SettleCancellationAsync(booking);
        }

        if (!wasAnnounced)
        {
            return true;
        }

        Restaurant? restaurant = await _restaurantRepository.GetByIdAsync(booking.RestaurantId);
        if (_notificationQueue != null)
        {
            _notificationQueue.EnqueueBookingCancelled(booking, restaurant?.Name ?? "");
        }

        await _pluginEvents.PublishBookingCancelledAsync(booking, restaurant);

        return true;
    }
}
