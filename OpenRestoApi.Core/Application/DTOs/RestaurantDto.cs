using System.ComponentModel.DataAnnotations;
using OpenRestoApi.Core.Application.Utilities;
using OpenRestoApi.Core.Domain;

namespace OpenRestoApi.Core.Application.DTOs;

// ── Request types ──────────────────────────────────────────────────────────

public class UpdateRestaurantRequest
{
    public string Name { get; set; } = null!;

    /// <summary>Empty string clears the field; null leaves it untouched.</summary>
    public string? Address { get; set; }

    public string? OpenTime { get; set; }
    public string? CloseTime { get; set; }
    public string? OpenDays { get; set; }

    /// <summary>
    /// Optional freeform blurb shown on the public location detail page. Supports basic
    /// markdown-style inline links. Empty string clears the field; null leaves it untouched.
    /// </summary>
    public string? Description { get; set; }

    /// <summary>
    /// Optional link to this location's menu (PDF, page, etc.). Empty string clears the
    /// field; null leaves it untouched.
    /// </summary>
    public string? MenuUrl { get; set; }

    /// <summary>
    /// Optional contact phone number for this location, overriding the global brand phone.
    /// Empty string clears the field; null leaves it untouched.
    /// </summary>
    public string? PhoneNumber { get; set; }

    /// <summary>
    /// Optional contact email address for this location, overriding the global brand email.
    /// Empty string clears the field; null leaves it untouched.
    /// </summary>
    public string? EmailAddress { get; set; }

    /// <summary>
    /// Per-day opening hours (ISO day 1=Monday … 7=Sunday). When provided, takes
    /// precedence over OpenTime/CloseTime; identical hours for all 7 days collapse
    /// back into the uniform OpenTime/CloseTime pair.
    /// </summary>
    public List<DayHoursDto>? OpenHours { get; set; }

    /// <summary>
    /// Latest start (HH:mm) for a new online booking on days whose <see cref="OpenHours"/> entry
    /// sets no <c>lastBooking</c> of its own. Empty string clears it (bookings run up to close);
    /// null leaves it untouched. Must fall inside the uniform OpenTime/CloseTime window.
    /// </summary>
    public string? LastBookingTime { get; set; }

    public string? Timezone { get; set; }
    public string? Tags { get; set; }
    public int? DefaultBookingDurationMinutes { get; set; }

    /// <summary>
    /// Sitting lengths by party size. Null leaves the stored rules untouched; an empty list
    /// clears them so every party gets the default duration.
    /// </summary>
    public List<TurnTimeDto>? TurnTimes { get; set; }

    /// <summary>
    /// Step, in minutes, between selectable booking start times. Null leaves the stored
    /// value untouched (PATCH-style); validated server-side against the allowed set (15/30/60).
    /// </summary>
    public int? BookingSlotIntervalMinutes { get; set; }

    /// <summary>
    /// Max allowed <c>table.Seats - partySize</c> before a table is considered too large to
    /// offer/book; validated server-side as non-negative. Null leaves it untouched;
    /// <see cref="ClearMaxTableOversizeSeats"/> removes it.
    /// </summary>
    public int? MaxTableOversizeSeats { get; set; }

    /// <summary>Removes the cap. Wins over <see cref="MaxTableOversizeSeats"/> when both are sent.</summary>
    public bool ClearMaxTableOversizeSeats { get; set; }

    /// <summary>
    /// Most guests whose online bookings may start in one slot; validated as 1 or more. Null
    /// leaves it untouched; <see cref="ClearMaxCoversPerSlot"/> removes it.
    /// </summary>
    public int? MaxCoversPerSlot { get; set; }

    /// <summary>Removes the cap. Wins over <see cref="MaxCoversPerSlot"/> when both are sent.</summary>
    public bool ClearMaxCoversPerSlot { get; set; }

    /// <summary>False lets guests choose only a section, never a table. Null leaves it untouched.</summary>
    public bool? GuestsChooseTable { get; set; }

    /// <summary>
    /// Booking reference format for new bookings — "AlphaNumeric" (three words) or "Numeric"
    /// (digits only), case-insensitive. Null leaves the stored value untouched (PATCH-style).
    /// Sent as a string rather than the enum because the API has no string-enum converter
    /// configured, and a bare int would be an opaque contract for the client.
    /// </summary>
    public string? BookingRefFormat { get; set; }

    /// <summary>When true the whole location becomes walk-in only (no online bookings).</summary>
    public bool? WalkInOnly { get; set; }

    /// <summary>Comma-separated ISO days (1=Monday … 7=Sunday) that are walk-in only. Empty string clears.</summary>
    public string? WalkInDays { get; set; }

    /// <summary>
    /// Per-date overrides of the weekly schedule. Null leaves the stored list untouched; an empty
    /// list clears it. Each date may appear once; dates already past are dropped on save.
    /// </summary>
    public List<DateExceptionDto>? DateExceptions { get; set; }

    /// <summary>
    /// How many days ahead guests may book online (0 is today only); validated as 0–365. Null
    /// leaves it untouched; <see cref="ClearMaxBookingDaysAhead"/> removes it.
    /// </summary>
    public int? MaxBookingDaysAhead { get; set; }

    /// <summary>Removes the limit. Wins over <see cref="MaxBookingDaysAhead"/> when both are sent.</summary>
    public bool ClearMaxBookingDaysAhead { get; set; }

    /// <summary>
    /// Least notice, in minutes, an online booking must give; validated as 1 minute to 7 days.
    /// Null leaves it untouched; <see cref="ClearMinBookingNoticeMinutes"/> removes it.
    /// </summary>
    public int? MinBookingNoticeMinutes { get; set; }

    /// <summary>Removes the limit. Wins over <see cref="MinBookingNoticeMinutes"/> when both are sent.</summary>
    public bool ClearMinBookingNoticeMinutes { get; set; }

    /// <summary>
    /// Smallest party that may book online. Null leaves it untouched;
    /// <see cref="ClearMinOnlinePartySize"/> removes it.
    /// </summary>
    public int? MinOnlinePartySize { get; set; }

    /// <summary>Removes the limit. Wins over <see cref="MinOnlinePartySize"/> when both are sent.</summary>
    public bool ClearMinOnlinePartySize { get; set; }

    /// <summary>
    /// Largest party that may book online; bigger parties are asked to get in touch. Validated
    /// as at least the minimum and at most <see cref="BookingLimits.MaxSeats"/>. Null leaves it
    /// untouched; <see cref="ClearMaxOnlinePartySize"/> removes it.
    /// </summary>
    public int? MaxOnlinePartySize { get; set; }

    /// <summary>Removes the limit. Wins over <see cref="MaxOnlinePartySize"/> when both are sent.</summary>
    public bool ClearMaxOnlinePartySize { get; set; }
}

/// <summary>
/// Pause online bookings for a window starting now: either <see cref="Minutes"/> long, or, with
/// <see cref="Until"/> set to <c>endOfService</c>, until the current or next service today ends.
/// Exactly one of the two is given.
/// </summary>
public class PauseRestaurantRequest
{
    public int? Minutes { get; set; }

    /// <summary>Only <c>endOfService</c> is recognised: pause until today's service closes.</summary>
    public string? Until { get; set; }

    public const string EndOfService = "endOfService";
}

public class PauseResponse
{
    public string Message { get; set; } = null!;

    /// <summary>When the pause lifts, UTC, so the client can show it without re-fetching the location.</summary>
    public DateTime BookingsPausedUntil { get; set; }
}

/// <summary>
/// One date that departs from the weekly schedule. <see cref="Open"/>, <see cref="Close"/> and
/// <see cref="LastBooking"/> are read for <c>specialHours</c> only and must be set for it.
/// </summary>
public class DateExceptionDto
{
    /// <summary>Local calendar date, yyyy-MM-dd.</summary>
    public string Date { get; set; } = null!;

    /// <summary>"closed", "specialHours" or "walkInOnly".</summary>
    public string Type { get; set; } = null!;

    public string? Open { get; set; }
    public string? Close { get; set; }

    /// <summary>Latest start (HH:mm) for a special-hours date, inside its own window. Null runs up to <see cref="Close"/>.</summary>
    public string? LastBooking { get; set; }
}

public class ExtendRestaurantRequest
{
    [Range(1, BookingLimits.MaxExtensionMinutes)]
    public int Minutes { get; set; }
}

public class ExtendRestaurantResponse
{
    public string Message { get; set; } = null!;
    public List<BookingDetailDto> ExtendedBookings { get; set; } = [];

    /// <summary>Extended sittings that now run into the next booking on their table.</summary>
    public List<SittingOverrunDto> Overruns { get; set; } = [];

    /// <summary>Sittings left alone because the extension would take them over the maximum length.</summary>
    public int SkippedCount { get; set; }
}

public class SittingOverrunDto
{
    public int BookingId { get; set; }
    public string? TableName { get; set; }
    public int NextBookingId { get; set; }
    public DateTime NextBookingAt { get; set; }
}

/// <summary>Takes back one extension: the minutes it added and the end each booking was given.</summary>
public class UndoExtendRestaurantRequest
{
    [Range(1, BookingLimits.MaxExtensionMinutes)]
    public int Minutes { get; set; }

    [Required]
    [MinLength(1)]
    public List<ExtendedSittingDto> Bookings { get; set; } = [];
}

public class ExtendedSittingDto
{
    public int Id { get; set; }

    /// <summary>The end the extension answered with. A booking whose end has changed since is left alone.</summary>
    public DateTime EndTime { get; set; }
}

public class UndoExtendRestaurantResponse
{
    public int RestoredCount { get; set; }
}

public class CreateSectionRequest
{
    public string Name { get; set; } = null!;
}

public class UpdateSectionRequest
{
    public string Name { get; set; } = null!;
}

public class CreateTableRequest
{
    public string? Name { get; set; }

    [Range(BookingLimits.MinSeats, BookingLimits.MaxSeats)]
    public int Seats { get; set; }

    /// <summary>Keep the table for walk-ins: never offered or bookable online.</summary>
    public bool WalkInOnly { get; set; }
}

public class UpdateTableRequest
{
    public string? Name { get; set; }

    [Range(BookingLimits.MinSeats, BookingLimits.MaxSeats)]
    public int Seats { get; set; }

    /// <summary>Keep the table for walk-ins: never offered or bookable online.</summary>
    public bool WalkInOnly { get; set; }
}

/// <summary>
/// Best-effort preview of what a table/section delete would orphan — shown in the admin UI's two-step
/// delete confirmation so the owner sees the consequence in concrete terms before destroying the row.
/// <c>Bookings</c> counts non-cancelled <b>future</b> bookings that would lose their table/section
/// reference (the FK-null the delete itself already performs); past/cancelled bookings don't matter.
/// </summary>
public class DeleteImpactDto
{
    /// <summary>Non-cancelled future bookings that lose their table/section reference.</summary>
    public int Bookings { get; set; }
}

// ── Schedule conflicts (#359) ─────────────────────────────────────────────

/// <summary>
/// An upcoming booking that no longer fits the location's current schedule, so the admin who
/// narrowed the hours can see who they have to move or call.
/// </summary>
public class ScheduleConflictDto
{
    public int BookingId { get; set; }
    public string BookingRef { get; set; } = string.Empty;
    public string? CustomerName { get; set; }

    /// <summary>Sitting start, UTC — the client renders it in the location's timezone.</summary>
    public DateTime Date { get; set; }
    public int Seats { get; set; }

    /// <summary>"closedDay" | "outsideHours" | "closedDate" | "outsideSpecialHours" — see <c>ScheduleConflictReason</c>.</summary>
    public string Reason { get; set; } = string.Empty;
}

// ── Combinable table groups (#271) ────────────────────────────────────────

public class CreateTableGroupRequest
{
    public string? Name { get; set; }

    /// <summary>Ids of the member tables to combine. Must be &gt;= 2, all owned by the restaurant, none already grouped.</summary>
    public List<int> Members { get; set; } = new();

    /// <summary>Stored combined seating capacity; validated &gt;= sum of member seats and &lt;= <see cref="BookingLimits.MaxSeats"/>.</summary>
    [Range(BookingLimits.MinSeats, BookingLimits.MaxSeats)]
    public int CombinedSeats { get; set; }
}

public class UpdateTableGroupRequest
{
    public string? Name { get; set; }
    public List<int> Members { get; set; } = new();

    [Range(BookingLimits.MinSeats, BookingLimits.MaxSeats)]
    public int CombinedSeats { get; set; }
}

// ── Response DTOs ──────────────────────────────────────────────────────────

public class TableDto
{
    public int Id { get; set; }
    public string? Name { get; set; }
    public int Seats { get; set; }
    public int SortOrder { get; set; }

    /// <summary>Kept for walk-ins: never offered online, still seatable by staff.</summary>
    public bool WalkInOnly { get; set; }
}

public class SectionDto
{
    public int Id { get; set; }
    public string Name { get; set; } = null!;
    public int SortOrder { get; set; }
    public List<TableDto> Tables { get; set; } = new();
}

/// <summary>
/// A combinable-table group (#271): physical tables an admin flagged as combinable, bookable as one
/// unit for larger parties. <c>CombinedSeats</c> is the stored capacity; <c>Members</c> are the
/// physical tables pushed together.
/// </summary>
public class TableGroupDto
{
    public int Id { get; set; }
    public string? Name { get; set; }
    public int CombinedSeats { get; set; }
    public List<TableDto> Members { get; set; } = new();
}

public class ReorderSectionsRequest
{
    /// <summary>
    /// The restaurant's sections, in the desired display order. Must contain exactly the
    /// same set of section IDs the restaurant currently has (no additions/removals here).
    /// </summary>
    public List<int> SectionIds { get; set; } = new();
}

public class ReorderTablesRequest
{
    /// <summary>
    /// The section's tables, in the desired display order. Must contain exactly the
    /// same set of table IDs the section currently has (no additions/removals here).
    /// </summary>
    public List<int> TableIds { get; set; } = new();
}

public class DayHoursDto
{
    /// <summary>ISO 8601 day number: 1=Monday … 7=Sunday.</summary>
    public int Day { get; set; }
    public string Open { get; set; } = OpeningHourDefaults.Open;
    public string Close { get; set; } = OpeningHourDefaults.Close;

    /// <summary>
    /// Latest start (HH:mm) for a new online booking that day, inside the day's own window.
    /// Null means bookings run up to <see cref="Close"/>; guests still see the real closing time.
    /// </summary>
    public string? LastBooking { get; set; }

    /// <summary>
    /// The day's named service periods, such as lunch and dinner, for a location that closes in
    /// between. They replace <see cref="Open"/>, <see cref="Close"/> and <see cref="LastBooking"/>
    /// when sent, and those three then read back as the first opening, the last closing and the
    /// last period's cutoff. Null or empty means the day is served straight through.
    /// </summary>
    public List<ServicePeriodDto>? Periods { get; set; }
}

/// <summary>One named stretch of a day the location serves.</summary>
public class ServicePeriodDto
{
    /// <summary>What staff and guests see, up to 30 characters and unique within the day.</summary>
    public string Name { get; set; } = string.Empty;
    public string Open { get; set; } = string.Empty;

    /// <summary>Only the day's last period may close after midnight.</summary>
    public string Close { get; set; } = string.Empty;

    /// <summary>Latest start (HH:mm) for a new online booking in this period. Null means up to <see cref="Close"/>.</summary>
    public string? LastBooking { get; set; }
}

/// <summary>A party of <see cref="MinSeats"/> or more holds its table for <see cref="Minutes"/>, up to the next rule.</summary>
public class TurnTimeDto
{
    public int MinSeats { get; set; }
    public int Minutes { get; set; }
}

public class RestaurantDto
{
    public int Id { get; set; }
    public string Name { get; set; } = null!;
    public string? Address { get; set; }
    public string OpenTime { get; set; } = OpeningHourDefaults.Open;
    public string CloseTime { get; set; } = OpeningHourDefaults.Close;

    /// <summary>Resolved hours for every day of the week (always 7 entries).</summary>
    public List<DayHoursDto> OpenHours { get; set; } = new();

    /// <summary>
    /// Restaurant-wide latest start (HH:mm) for a new online booking, or null when bookings run
    /// up to closing time. Each entry of <see cref="OpenHours"/> carries the resolved per-day value.
    /// </summary>
    public string? LastBookingTime { get; set; }

    public string OpenDays { get; set; } = "1,2,3,4,5,6,7";
    public string Timezone { get; set; } = "UTC";
    public string[] Tags { get; set; } = [];
    public string? ImageUrl { get; set; }

    /// <summary>Optional blurb shown on the public location detail page (null when none).</summary>
    public string? Description { get; set; }

    /// <summary>Optional link to this location's menu (null when none).</summary>
    public string? MenuUrl { get; set; }

    /// <summary>Optional contact phone for this location (null when none — callers fall back to the brand phone).</summary>
    public string? PhoneNumber { get; set; }

    /// <summary>Optional contact email for this location (null when none — callers fall back to the brand email).</summary>
    public string? EmailAddress { get; set; }

    public bool IsArchived { get; set; }

    /// <summary>When true the whole location is walk-in only — the booking flow is disabled.</summary>
    public bool WalkInOnly { get; set; }

    /// <summary>Comma-separated ISO days (1=Monday … 7=Sunday) that are walk-in only ("" when none).</summary>
    public string WalkInDays { get; set; } = "";

    public int DefaultBookingDurationMinutes { get; set; } = 60;

    /// <summary>Sitting lengths by party size, smallest party first. Empty when every party gets the default.</summary>
    public List<TurnTimeDto> TurnTimes { get; set; } = new();

    /// <summary>Step (minutes) between selectable booking start times (default 30).</summary>
    public int BookingSlotIntervalMinutes { get; set; } = 30;

    /// <summary>Max allowed spare seats over party size, or null for unrestricted (off).</summary>
    public int? MaxTableOversizeSeats { get; set; }

    /// <summary>Most guests whose online bookings may start in one slot, or null for no cap.</summary>
    /// <summary>The card-hold or deposit policy; enforced only while the server has Stripe configured (<c>paymentsEnabled</c> on <c>GET /api/brand</c>).</summary>
    public PaymentPolicyDto PaymentPolicy { get; set; } = new();

    public int? MaxCoversPerSlot { get; set; }

    /// <summary>False when guests choose only a section and the server picks the table.</summary>
    public bool GuestsChooseTable { get; set; } = true;

    /// <summary>Format of references minted for new bookings: "AlphaNumeric" or "Numeric".</summary>
    public string BookingRefFormat { get; set; } = Domain.BookingRefFormat.AlphaNumeric.ToString();

    /// <summary>Dates that depart from the weekly schedule, earliest first. Empty when none.</summary>
    public List<DateExceptionDto> DateExceptions { get; set; } = new();

    /// <summary>How many days ahead guests may book online, or null for no limit.</summary>
    public int? MaxBookingDaysAhead { get; set; }

    /// <summary>Least notice, in minutes, an online booking must give, or null for none.</summary>
    public int? MinBookingNoticeMinutes { get; set; }

    /// <summary>Smallest party that may book online, or null for 1.</summary>
    public int? MinOnlinePartySize { get; set; }

    /// <summary>Largest party that may book online, or null for no limit.</summary>
    public int? MaxOnlinePartySize { get; set; }

    public List<SectionDto> Sections { get; set; } = new();

    /// <summary>Combinable-table groups defined for this restaurant (#271). Empty when none.</summary>
    public List<TableGroupDto> Groups { get; set; } = new();
}
