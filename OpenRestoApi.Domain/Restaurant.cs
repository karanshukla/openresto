
namespace OpenRestoApi.Core.Domain;

public class Restaurant
{
    public int Id { get; set; }
    public string Name { get; set; } = null!;
    public string? Address { get; set; }
    public string OpenTime { get; set; } = OpeningHourDefaults.Open;
    public string CloseTime { get; set; } = OpeningHourDefaults.Close;

    /// <summary>
    /// Comma-separated day numbers (ISO 8601: 1=Monday, 7=Sunday).
    /// Default: all days open. Example: "1,2,3,4,5" = weekdays only.
    /// </summary>
    public string OpenDays { get; set; } = "1,2,3,4,5,6,7";

    /// <summary>
    /// Optional per-day opening hour overrides as JSON keyed by ISO day number,
    /// e.g. {"1":{"open":"12:00","close":"22:00"}}. Null means every day uses
    /// OpenTime/CloseTime. Days missing from the JSON also fall back to them.
    /// </summary>
    public string? OpenHoursJson { get; set; }

    /// <summary>
    /// Optional HH:mm after which no new online booking may start, for days whose
    /// <see cref="OpenHoursJson"/> entry carries no <c>lastBooking</c> of its own. Null means
    /// bookings run up to closing time. Guests still see the real closing time; only the slots
    /// offered and accepted stop here. Resolve with <c>OpeningHours.GetLastBookingForDay</c>.
    /// </summary>
    public string? LastBookingTime { get; set; }

    /// <summary>
    /// IANA timezone identifier (e.g. "Europe/London", "America/New_York").
    /// All booking times are interpreted in this timezone.
    /// </summary>
    public string Timezone { get; set; } = "UTC";

    public ICollection<Section> Sections { get; set; } = new List<Section>();

    public ICollection<TableGroup> Groups { get; set; } = new List<TableGroup>();

    /// <summary>
    /// If set, sittings that start before this instant (UTC) are closed to new bookings.
    /// </summary>
    public DateTime? BookingsPausedUntil { get; set; }

    public string? Tags { get; set; }

    public string? ImageUrl { get; set; }

    /// <summary>
    /// Optional freeform blurb shown on the public location detail page. Supports basic
    /// markdown-style inline links (e.g. "See our [menu](https://example.com/menu)").
    /// Null/empty hides the blurb entirely.
    /// </summary>
    public string? Description { get; set; }

    /// <summary>
    /// Optional link to this location's menu — a PDF, a page on their site, wherever it
    /// lives. Null/empty hides the "View menu" affordance on the location page.
    /// </summary>
    public string? MenuUrl { get; set; }

    /// <summary>
    /// Optional contact phone number for this location. Overrides
    /// <see cref="BrandSettings.PhoneNumber"/> wherever a contact is surfaced.
    /// Null/empty falls back to the global value.
    /// </summary>
    public string? PhoneNumber { get; set; }

    /// <summary>
    /// Optional contact email address for this location. Overrides
    /// <see cref="BrandSettings.EmailAddress"/>. Null/empty falls back to the global value.
    /// </summary>
    public string? EmailAddress { get; set; }

    public bool IsArchived { get; set; }

    /// <summary>
    /// When true the location accepts walk-ins only: it stays listed publicly
    /// but online bookings (and holds) are rejected for every day.
    /// </summary>
    public bool WalkInOnly { get; set; }

    /// <summary>
    /// Comma-separated ISO day numbers (1=Monday … 7=Sunday) on which the
    /// location accepts walk-ins only. Ignored when <see cref="WalkInOnly"/>
    /// is true (the whole week is walk-in only). Null/empty means bookings
    /// are accepted on every open day.
    /// </summary>
    public string? WalkInDays { get; set; }

    /// <summary>
    /// Optional per-date overrides of the weekly schedule as a JSON array, e.g.
    /// [{"date":"2026-12-25","type":"closed"},{"date":"2026-12-31","type":"specialHours","open":"18:00","close":"01:00","lastBooking":"23:00"}].
    /// A date is "closed" (no service), "specialHours" (its own open/close and last booking,
    /// replacing the weekly hours) or "walkInOnly" (open on the weekly hours, no online
    /// bookings). Null means every date follows the weekly schedule. Resolve with
    /// <see cref="ServiceWindowHelper.ScheduleFor"/>; validating a write is <c>DateExceptionsHelper</c>.
    /// </summary>
    public string? DateExceptionsJson { get; set; }

    /// <summary>
    /// How many days ahead a guest may book online: the latest bookable local date is today
    /// plus this many days, so 0 is same-day only. Null is no limit. Staff bookings are exempt.
    /// </summary>
    public int? MaxBookingDaysAhead { get; set; }

    /// <summary>
    /// The least notice, in minutes, an online booking must give: a sitting starting sooner
    /// than this from now is refused. Null is no minimum. Staff bookings are exempt.
    /// </summary>
    public int? MinBookingNoticeMinutes { get; set; }

    /// <summary>Smallest party that may book online. Null is 1. Staff bookings are exempt.</summary>
    public int? MinOnlinePartySize { get; set; }

    /// <summary>
    /// Largest party that may book online; a bigger party is asked to contact the location
    /// instead of being shown no slots. Null is no limit beyond the tables themselves.
    /// </summary>
    public int? MaxOnlinePartySize { get; set; }

    /// <summary>
    /// Length, in minutes, of a single table's occupancy window for a new booking.
    /// Used wherever a booking's end time is computed (creation, availability, holds).
    /// </summary>
    public int DefaultBookingDurationMinutes { get; set; } = 60;

    /// <summary>
    /// Optional sitting lengths by party size as a JSON array, e.g.
    /// [{"minSeats":1,"minutes":60},{"minSeats":5,"minutes":120}]. A party gets the rule with the
    /// largest minSeats at or below its size; null, or a party below every rule, gets
    /// <see cref="DefaultBookingDurationMinutes"/>. Resolve with <c>BookingDuration.For</c>.
    /// </summary>
    public string? TurnTimesJson { get; set; }

    /// <summary>
    /// Step, in minutes, between selectable booking start times. Deliberately independent of
    /// <see cref="DefaultBookingDurationMinutes"/>, so a restaurant can offer 90-minute
    /// sittings that still start every 15 minutes. Constrained to 15/30/60 server-side.
    /// </summary>
    public int BookingSlotIntervalMinutes { get; set; } = 30;

    /// <summary>
    /// When set, the largest number of spare seats a table may carry over the party size and
    /// still be offered — a table qualifies while
    /// <c>table.Seats - partySize &lt;= MaxTableOversizeSeats</c>. Null is unrestricted. It has
    /// to be applied identically in availability, booking creation/update and auto-assign, or
    /// the customer is offered a table the server will then refuse. Admin-recorded walk-ins
    /// are intentionally exempt.
    /// </summary>
    public int? MaxTableOversizeSeats { get; set; }

    /// <summary>
    /// Pacing: the most guests whose online bookings may start in one slot, a slot being
    /// <see cref="BookingSlotIntervalMinutes"/> long. Null is no cap. Only starts count, so a
    /// party seated in the previous slot is not new kitchen load. Admin-recorded bookings and
    /// the waitlist are exempt but still count toward the total. Resolve with <c>CoverPacing</c>.
    /// </summary>
    public int? MaxCoversPerSlot { get; set; }

    /// <summary>
    /// False when guests booking online may only choose a section and the server always picks
    /// the table. Holds and bookings that name a table or a combinable group are then refused;
    /// staff bookings and the waitlist are exempt.
    /// </summary>
    public bool GuestsChooseTable { get; set; } = true;

    /// <summary>
    /// What a guest booking online must leave: nothing, a card hold or a deposit. Only enforced
    /// while Stripe is configured; resolve the amount with <see cref="GuestPaymentPolicy.For"/>.
    /// </summary>
    public GuestPaymentMode PaymentMode { get; set; } = GuestPaymentMode.None;

    /// <summary>Minor units (cents) per guest; added to <see cref="PaymentFlatAmount"/>.</summary>
    public long PaymentAmountPerGuest { get; set; }

    /// <summary>Minor units (cents) per booking, whatever the party size.</summary>
    public long PaymentFlatAmount { get; set; }

    /// <summary>Lower-case ISO 4217 code, e.g. <c>eur</c>.</summary>
    public string? PaymentCurrency { get; set; }

    /// <summary>Parties smaller than this book without paying. Null applies the policy to every party.</summary>
    public int? PaymentMinPartySize { get; set; }

    /// <summary>
    /// Hours before the sitting inside which a cancellation keeps the hold or deposit for staff to
    /// settle. Earlier cancellations release or refund automatically.
    /// </summary>
    public int CancellationCutoffHours { get; set; } = GuestPaymentPolicy.DefaultCutoffHours;

    /// <summary>
    /// True when a bookable unit of <paramref name="unitSeats"/> seats — a table or a
    /// combinable group — may take a party of <paramref name="partySize"/>: large enough to
    /// seat them, and not so much larger that <see cref="MaxTableOversizeSeats"/> would rather
    /// hold it for a bigger group.
    /// </summary>
    /// <seealso>RestaurantTests.CanSeat_True_WhenTheUnitIsExactlyAtTheOversizeCap</seealso>
    /// <seealso>RestaurantTests.CanSeat_False_WhenTheUnitIsOneSeatOverTheCap</seealso>
    public bool CanSeat(int unitSeats, int partySize)
        => unitSeats >= partySize && !ExceedsOversizeCap(unitSeats, partySize);

    /// <summary>
    /// The upper half of <see cref="CanSeat"/>, for the paths that reject a too-small unit
    /// with their own message and only need the cap. Availability, holds, booking
    /// creation/update and auto-assign must all answer this identically: a path that is more
    /// permissive offers the customer a table the next one then refuses.
    /// </summary>
    public bool ExceedsOversizeCap(int unitSeats, int partySize)
        => MaxTableOversizeSeats.HasValue && unitSeats - partySize > MaxTableOversizeSeats.Value;

    /// <summary>
    /// Shape of the booking references handed to this location's customers. Only consulted
    /// when a reference is minted, so changing it leaves already-issued references alone.
    /// </summary>
    public BookingRefFormat BookingRefFormat { get; set; } = BookingRefFormat.AlphaNumeric;

    /// <summary>True while a pause is running — for badges and counts, not as a booking gate.</summary>
    public bool IsPaused()
        => BookingsPausedUntil.HasValue && BookingsPausedUntil.Value > DateTime.UtcNow;

    /// <summary>
    /// The booking gate: true when a sitting starting at <paramref name="bookingUtc"/> falls
    /// inside the active pause window. Pausing means "stop seating new arrivals for the next
    /// X hours", so next Saturday stays bookable while tonight's service is paused.
    /// </summary>
    /// <seealso>RestaurantTests.IsPausedFor_True_WhenTheSittingStartsInsideThePauseWindow</seealso>
    /// <seealso>RestaurantTests.IsPausedFor_False_WhenTheSittingStartsAfterThePauseWindow</seealso>
    public bool IsPausedFor(DateTime bookingUtc)
        => IsPaused() && bookingUtc < BookingsPausedUntil!.Value;

    public bool IsWalkInOnlyAt(DateTime utc)
        => WalkInPolicy.IsWalkInOnlyAt(this, utc);

    /// <summary>
    /// True when a service the restaurant runs covers the given UTC instant, resolved through
    /// <see cref="Timezone"/> — which falls back to UTC when it is not a known IANA id. A
    /// service that closes after midnight belongs to the day it opened, so an 01:00 sitting is
    /// open only if the <em>previous</em> day runs that late.
    /// </summary>
    /// <seealso>RestaurantTests.IsOpenAt_True_ForOvernightWindow_AfterMidnightClose</seealso>
    /// <seealso>RestaurantTests.IsOpenAt_False_ForOvernightWindow_OutsideBothSegments</seealso>
    public bool IsOpenAt(DateTime utc) => ServiceWindowHelper.IsServingAt(this, utc);

    /// <summary>
    /// Open at <paramref name="utc"/> and not yet past that service's last booking time. The
    /// gate every online path uses (availability, holds, booking create); staff-recorded
    /// bookings and the waitlist ask <see cref="IsOpenAt"/> instead, since the kitchen is open
    /// past the cutoff even though the book is closed.
    /// </summary>
    public bool IsAcceptingBookingsAt(DateTime utc) => ServiceWindowHelper.IsAcceptingBookingsAt(this, utc);

    /// <summary>
    /// Stored slot interval when positive, otherwise the 30-minute default — keeps every caller
    /// (availability, cover pacing, and start-time alignment) on the same step even for a stale row.
    /// </summary>
    public int EffectiveSlotIntervalMinutes()
        => BookingSlotIntervalMinutes > 0 ? BookingSlotIntervalMinutes : 30;

    /// <summary>
    /// True when <paramref name="utc"/> lands on a start time the location's availability grid
    /// offers, measured in <see cref="EffectiveSlotIntervalMinutes"/> steps from the opening of
    /// the service covering it. Enforced for online holds and bookings; staff bookings are exempt.
    /// </summary>
    public bool IsOnBookingSlotInterval(DateTime utc) => ServiceWindowHelper.IsOnBookingSlotInterval(this, utc);

    /// <summary>
    /// True when a sitting at <paramref name="bookingUtc"/> is further ahead than
    /// <see cref="MaxBookingDaysAhead"/> allows, measured in local calendar days from today.
    /// </summary>
    public bool IsBeyondBookingHorizon(DateTime bookingUtc, DateTime nowUtc)
        => OnlineBookingLimits.IsBeyondHorizon(this, bookingUtc, nowUtc);

    /// <summary>True when a sitting at <paramref name="bookingUtc"/> gives less than <see cref="MinBookingNoticeMinutes"/> of notice.</summary>
    public bool IsInsideBookingNotice(DateTime bookingUtc, DateTime nowUtc)
        => OnlineBookingLimits.IsInsideNotice(this, bookingUtc, nowUtc);

    /// <summary>True when a party of <paramref name="seats"/> is inside the online party size limits.</summary>
    public bool AcceptsOnlinePartySize(int seats) => OnlineBookingLimits.AcceptsPartySize(this, seats);
}
