namespace OpenRestoApi.Core.Domain;

/// <summary>
/// One stretch of a day the location serves. <see cref="Name"/> is null for a day served
/// straight through. A close at or before the open runs past midnight.
/// </summary>
public readonly record struct ServicePeriod(string? Name, TimeSpan Open, TimeSpan Close, string? LastBooking);

/// <summary>
/// The hours a location runs on one calendar date, once the weekly schedule and any
/// <see cref="DateException"/> on that date have been reconciled. <see cref="Periods"/> is never
/// empty; <see cref="Open"/> and <see cref="Close"/> span all of them, gaps included, so ask the
/// periods whether a moment is served.
/// </summary>
public readonly record struct DaySchedule(
    bool IsOpen,
    IReadOnlyList<ServicePeriod> Periods,
    DateExceptionType? Exception)
{
    public TimeSpan Open => Periods[0].Open;

    public TimeSpan Close => Periods[^1].Close;

    public string? LastBooking => Periods[^1].LastBooking;
}

/// <summary>A <see cref="ServicePeriod"/> on a particular date, as ordered local instants.</summary>
public readonly record struct LocalPeriod(string? Name, DateTime Start, DateTime End, DateTime? LastBooking);

/// <summary>
/// The service a location runs on a given date, and whether an instant falls inside one.
/// <para>
/// A window whose close is earlier than its open runs past midnight, and all of it belongs to
/// the day it <em>opened</em>: a 00:30 sitting sold as part of Saturday's 18:00–02:00 service
/// is Saturday's, not Sunday's. Judging that instant against Sunday instead is what let
/// <c>AvailabilityService</c> offer a slot <c>HoldPolicyService</c> then refused, so every
/// caller answers the question here rather than re-deriving it.
/// </para>
/// <para>
/// Every question is asked of a <em>date</em>, never of a weekday: a date exception can close
/// a Monday the week is open on, or open a Sunday with hours of its own, and the weekday alone
/// cannot tell.
/// </para>
/// </summary>
/// <seealso>ServiceWindowHelperTests.IsServingAt_AllowsAfterMidnightTailOfThePreviousDaysService</seealso>
/// <seealso>ServiceWindowHelperTests.IsServingAt_RejectsAfterMidnightTailWhenTheOpeningDayIsClosed</seealso>
/// <seealso>ServiceWindowHelperTests.IsServingAt_RejectsAfterMidnightTailAttributedToItsOwnDay</seealso>
public static class ServiceWindowHelper
{
    /// <summary>
    /// Whether the weekday <paramref name="isoDay"/> is one the weekly schedule opens on. An
    /// empty <see cref="Restaurant.OpenDays"/> means every day. Date exceptions are not
    /// consulted: ask <see cref="IsOpenOn(Restaurant, DateTime)"/> about a date.
    /// </summary>
    public static bool IsOpenOnWeekday(Restaurant restaurant, int isoDay)
    {
        HashSet<int> openDays = IsoDay.ParseList(restaurant.OpenDays);
        return openDays.Count == 0 || openDays.Contains(isoDay);
    }

    /// <summary>Whether the location runs a service opening on <paramref name="localDate"/>.</summary>
    public static bool IsOpenOn(Restaurant restaurant, DateTime localDate)
        => ScheduleFor(restaurant, localDate).IsOpen;

    /// <summary>
    /// The schedule for <paramref name="localDate"/>: the weekly hours for its weekday, unless a
    /// date exception closes the date, replaces the hours or keeps the date for walk-ins. A
    /// special-hours date is open whatever the weekly open days say, and carries only the
    /// exception's own last booking time, since the weekly one was set for different hours.
    /// </summary>
    /// <seealso>ServiceWindowHelperTests.ScheduleFor_ClosesAnOpenWeekdayOnAClosedDate</seealso>
    /// <seealso>ServiceWindowHelperTests.ScheduleFor_OpensAClosedWeekdayWithSpecialHours</seealso>
    /// <seealso>ServiceWindowHelperTests.ScheduleFor_KeepsTheWeeklyHoursOnAWalkInOnlyDate</seealso>
    /// <seealso>ServiceWindowHelperTests.ScheduleFor_DropsTheWeeklyLastBookingOnASpecialHoursDate</seealso>
    public static DaySchedule ScheduleFor(Restaurant restaurant, DateTime localDate)
    {
        int isoDay = IsoDay.Of(localDate);
        IReadOnlyList<ServicePeriod> weekly = WeeklyPeriodsOn(restaurant, isoDay);
        DateException? exception = DateExceptions.For(restaurant, localDate);

        return exception?.Kind switch
        {
            DateExceptionType.Closed => new DaySchedule(false, weekly, DateExceptionType.Closed),
            DateExceptionType.SpecialHours => new DaySchedule(true, SpecialHours(exception, weekly), DateExceptionType.SpecialHours),
            _ => new DaySchedule(IsOpenOnWeekday(restaurant, isoDay), weekly, exception?.Kind),
        };
    }

    private static ServicePeriod[] SpecialHours(DateException exception, IReadOnlyList<ServicePeriod> weekly)
    {
        if (!TryParseTimes(exception.Open, exception.Close, out TimeSpan open, out TimeSpan close))
        {
            open = weekly[0].Open;
            close = weekly[^1].Close;
        }

        string? lastBooking = OpeningHours.IsValidTime(exception.LastBooking) ? exception.LastBooking : null;
        return [new ServicePeriod(null, open, close, lastBooking)];
    }

    /// <summary>
    /// The periods of the service day opening on <paramref name="localDate"/>, in order: one for a
    /// day served straight through. Like <see cref="LocalWindowFor"/>, it answers for a closed
    /// date with the hours the date would run.
    /// </summary>
    /// <seealso>ServiceWindowHelperTests.LocalPeriodsFor_GivesEachPeriodItsOwnCutoff</seealso>
    /// <seealso>ServiceWindowHelperTests.LocalPeriodsFor_RunsTheLastPeriodPastMidnight</seealso>
    public static List<LocalPeriod> LocalPeriodsFor(Restaurant restaurant, DateTime localDate)
        => ScheduleFor(restaurant, localDate).Periods
            .Select(p => ToLocal(p, localDate))
            .ToList();

    private static LocalPeriod ToLocal(ServicePeriod period, DateTime localDate)
    {
        DateTime start = localDate.Date + period.Open;
        DateTime end = localDate.Date + period.Close;
        if (end <= start)
        {
            end = end.AddDays(1);
        }

        return new LocalPeriod(period.Name, start, end, CutoffWithin(period.LastBooking, localDate, start, end));
    }

    /// <summary>
    /// A cutoff that reads earlier than the opening belongs to the next morning. Null when there
    /// is none, and when the stored value falls outside the period, since validation keeps it
    /// inside and a value outside has no reading that is not a guess.
    /// </summary>
    private static DateTime? CutoffWithin(string? lastBooking, DateTime localDate, DateTime start, DateTime end)
    {
        if (!OpeningHours.TryParseTime(lastBooking, out int hour, out int minute))
        {
            return null;
        }

        DateTime cutoff = localDate.Date + new TimeSpan(hour, minute, 0);
        if (cutoff < start)
        {
            cutoff = cutoff.AddDays(1);
        }

        return cutoff < end ? cutoff : null;
    }

    /// <summary>
    /// Whether any service the location currently runs covers <paramref name="utc"/>. Two
    /// services can reach it: the one opening on its own local date, and the previous date's,
    /// if that one runs past midnight.
    /// </summary>
    public static bool IsServingAt(Restaurant restaurant, DateTime utc)
    {
        DateTime local = TimeZoneHelper.ConvertUtcToLocal(utc, restaurant.Timezone);

        return PeriodsCovering(restaurant, local).Any();
    }

    /// <summary>
    /// The periods serving at <paramref name="local"/>: today's, and the previous day's last one
    /// while it runs past midnight.
    /// </summary>
    private static IEnumerable<LocalPeriod> PeriodsCovering(Restaurant restaurant, DateTime local)
    {
        DateTime today = local.Date;
        DateTime yesterday = today.AddDays(-1);

        IEnumerable<LocalPeriod> opening = OpenPeriodsOn(restaurant, today)
            .Where(p => OpensOntoTimeOfDay(p, local.TimeOfDay))
            .Select(p => ToLocal(p, today));
        IEnumerable<LocalPeriod> spilling = OpenPeriodsOn(restaurant, yesterday)
            .Where(p => SpillsPastMidnightOnto(p, local.TimeOfDay))
            .Select(p => ToLocal(p, yesterday));

        return opening.Concat(spilling);
    }

    private static IReadOnlyList<ServicePeriod> OpenPeriodsOn(Restaurant restaurant, DateTime localDate)
    {
        DaySchedule schedule = ScheduleFor(restaurant, localDate);
        return schedule.IsOpen ? schedule.Periods : [];
    }

    /// <summary>
    /// The last booking time <paramref name="local"/> ran past, or null when no period serving
    /// then has one behind it.
    /// </summary>
    /// <seealso>LastBookingHelperTests.RejectionFor_NamesTheCutoffOfThePeriodTheSittingFallsIn</seealso>
    public static DateTime? PassedCutoffAt(Restaurant restaurant, DateTime local)
        => PeriodsCovering(restaurant, local)
            .Select(p => p.LastBooking)
            .FirstOrDefault(cutoff => local > cutoff);

    /// <summary>
    /// The opening the booking grid is measured from at <paramref name="local"/>: the latest
    /// period of its service day to have opened. A sitting recorded in a gap is measured from the
    /// period before it, and one after midnight from the previous day.
    /// </summary>
    /// <seealso>CoverPacingTests.SlotStartUtc_MeasuresFromTheOpeningOfThePeriod</seealso>
    public static DateTime GridStartFor(Restaurant restaurant, DateTime local)
    {
        DateTime? opened = LocalPeriodsFor(restaurant, local.Date)
            .Where(p => p.Start <= local)
            .Select(p => (DateTime?)p.Start)
            .LastOrDefault();
        return opened ?? LocalPeriodsFor(restaurant, local.Date.AddDays(-1))[^1].Start;
    }

    /// <summary>
    /// Local start and end of the service day opening on <paramref name="localDate"/>, from the
    /// first period's opening to the last one's close. An end at or before the start runs into
    /// the next day and is rolled forward, so the pair is always ordered. Asked of a closed date
    /// it still answers with the hours the date would run.
    /// </summary>
    public static (DateTime Start, DateTime End) LocalWindowFor(Restaurant restaurant, DateTime localDate)
    {
        DaySchedule schedule = ScheduleFor(restaurant, localDate);

        DateTime start = localDate.Date + schedule.Open;
        DateTime end = localDate.Date + schedule.Close;
        return (start, end <= start ? end.AddDays(1) : end);
    }

    /// <summary>
    /// UTC range <c>[Start, End)</c> belonging to the service day <paramref name="referenceDate"/>.
    /// When the previous day ran an overnight service, this day starts where that overnight tail
    /// closed (instead of midnight) so yesterday's after-midnight sittings stay on yesterday's
    /// timetable; when this day itself runs past midnight, the range extends to its closing time
    /// on the following morning. Daytime, 24-hour, and closed days fall back to midnight
    /// boundaries, matching <see cref="TimeZoneHelper.GetUtcRangeForLocalDay"/>.
    /// </summary>
    /// <seealso>ServiceWindowHelperTests.UtcRangeForServiceDay_IncludesAfterMidnightTailAndExcludesPreviousDaysTail</seealso>
    /// <seealso>ServiceWindowHelperTests.UtcRangeForServiceDay_MatchesCalendarDayForDaytimeSchedule</seealso>
    public static (DateTime Start, DateTime End) UtcRangeForServiceDay(Restaurant restaurant, DateTime referenceDate)
    {
        TimeZoneInfo tz = TimeZoneHelper.Resolve(restaurant.Timezone);
        DateTime localDay = referenceDate.Kind == DateTimeKind.Utc
            ? TimeZoneInfo.ConvertTimeFromUtc(referenceDate, tz).Date
            : referenceDate.Date;

        DateTime localStart = DateTime.SpecifyKind(ServiceDayBoundaryLocal(restaurant, localDay), DateTimeKind.Unspecified);
        DateTime localEnd = DateTime.SpecifyKind(ServiceDayBoundaryLocal(restaurant, localDay.AddDays(1)), DateTimeKind.Unspecified);

        return (ToValidUtc(localStart, tz), ToValidUtc(localEnd, tz));
    }

    private static DateTime ServiceDayBoundaryLocal(Restaurant restaurant, DateTime localDate)
    {
        DaySchedule prev = ScheduleFor(restaurant, localDate.AddDays(-1));
        if (!prev.IsOpen || prev.Close >= prev.Open)
        {
            return localDate.Date;
        }

        DaySchedule curr = ScheduleFor(restaurant, localDate);
        if (curr.IsOpen)
        {
            if (curr.Open == curr.Close)
            {
                return localDate.Date;
            }

            if (curr.Open < prev.Close)
            {
                return localDate.Date + curr.Open;
            }
        }

        return localDate.Date + prev.Close;
    }

    private static DateTime ToValidUtc(DateTime local, TimeZoneInfo tz)
    {
        while (tz.IsInvalidTime(local))
        {
            local = local.AddMinutes(30);
        }

        return TimeZoneInfo.ConvertTimeToUtc(local, tz);
    }

    /// <summary>
    /// Whether a new online booking may start at <paramref name="utc"/>: the instant has to be
    /// inside a service, as <see cref="IsServingAt"/> judges it, and at or before that service's
    /// last booking time when it has one. A service's cutoff belongs to the day the service
    /// opened, so an after-midnight cutoff is measured against the previous day's service and
    /// a sitting in the tail is judged against the tail's own cutoff, never the landing day's.
    /// </summary>
    /// <seealso>ServiceWindowHelperTests.IsAcceptingBookingsAt_AllowsTheLastBookingTimeItself</seealso>
    /// <seealso>ServiceWindowHelperTests.IsAcceptingBookingsAt_RefusesOneSlotAfterTheLastBookingTime</seealso>
    /// <seealso>ServiceWindowHelperTests.IsAcceptingBookingsAt_MeasuresAnAfterMidnightCutoffFromTheOpeningDay</seealso>
    public static bool IsAcceptingBookingsAt(Restaurant restaurant, DateTime utc)
    {
        DateTime local = TimeZoneHelper.ConvertUtcToLocal(utc, restaurant.Timezone);
        return PeriodsCovering(restaurant, local).Any(p => p.LastBooking is not DateTime cutoff || local <= cutoff);
    }

    /// <summary>
    /// Whether <paramref name="utc"/> lands on a start time the availability grid offers — an
    /// exact multiple of <see cref="Restaurant.EffectiveSlotIntervalMinutes"/> from the opening
    /// of the period covering it, with no sub-minute remainder. Checks both the periods opening
    /// on <paramref name="utc"/>'s local date and the previous day's overnight tail.
    /// </summary>
    /// <seealso>ServiceWindowHelperTests.IsOnBookingSlotInterval_AcceptsSlotsOnTheConfiguredInterval</seealso>
    /// <seealso>ServiceWindowHelperTests.IsOnBookingSlotInterval_RejectsOffIntervalAndSubMinuteTimes</seealso>
    /// <seealso>ServiceWindowHelperTests.IsOnBookingSlotInterval_MeasuresAnAfterMidnightSittingFromTheOpeningDay</seealso>
    public static bool IsOnBookingSlotInterval(Restaurant restaurant, DateTime utc)
    {
        DateTime local = TimeZoneHelper.ConvertUtcToLocal(utc, restaurant.Timezone);
        long intervalTicks = TimeSpan.FromMinutes(restaurant.EffectiveSlotIntervalMinutes()).Ticks;

        return PeriodsCovering(restaurant, local).Any(p => local >= p.Start && (local - p.Start).Ticks % intervalTicks == 0);
    }

    /// <summary>
    /// When the service running or still to come today ends, as a UTC instant, or null when
    /// nothing is left of today: the date is closed, or its service has already ended. The
    /// tail of yesterday's overnight service counts as today's current service while it runs,
    /// and the end is the closing time rather than the last booking time, because the pause
    /// gate (<see cref="Restaurant.IsPausedFor"/>) leaves its end instant bookable, which would
    /// leave the cutoff slot itself open.
    /// </summary>
    /// <seealso>ServiceWindowHelperTests.EndOfServiceToday_IsTodaysClose_BetweenOpeningAndClose</seealso>
    /// <seealso>ServiceWindowHelperTests.EndOfServiceToday_IsTodaysClose_BeforeTodaysService</seealso>
    /// <seealso>ServiceWindowHelperTests.EndOfServiceToday_IsNull_AfterTodaysService</seealso>
    /// <seealso>ServiceWindowHelperTests.EndOfServiceToday_IsNull_OnAClosedDate</seealso>
    /// <seealso>ServiceWindowHelperTests.EndOfServiceToday_FollowsYesterdaysServicePastMidnight</seealso>
    public static DateTime? EndOfServiceToday(Restaurant restaurant, DateTime nowUtc)
    {
        DateTime local = TimeZoneHelper.ConvertUtcToLocal(nowUtc, restaurant.Timezone);
        DateTime today = local.Date;
        DateTime yesterday = today.AddDays(-1);

        if (IsOpenOn(restaurant, yesterday))
        {
            (_, DateTime end) = LocalWindowFor(restaurant, yesterday);
            if (end > today && local < end)
            {
                return TimeZoneHelper.ConvertLocalToUtc(end, restaurant.Timezone);
            }
        }

        if (IsOpenOn(restaurant, today))
        {
            (_, DateTime end) = LocalWindowFor(restaurant, today);
            if (local < end)
            {
                return TimeZoneHelper.ConvertLocalToUtc(end, restaurant.Timezone);
            }
        }

        return null;
    }

    /// <summary>
    /// Whether <paramref name="time"/> is a moment a service running <paramref name="open"/> to
    /// <paramref name="close"/> is serving: opening inclusive, closing exclusive, the two equal
    /// meaning all day, and a close before the open wrapping past midnight.
    /// </summary>
    /// <seealso>ServiceWindowHelperTests.CoversTimeOfDay_WrapsPastMidnight</seealso>
    public static bool CoversTimeOfDay(TimeSpan open, TimeSpan close, TimeSpan time)
    {
        if (open == close)
        {
            return true;
        }

        return close < open ? time >= open || time < close : time >= open && time < close;
    }

    /// <summary>
    /// The part of <paramref name="period"/> that falls on the date it opens. A window that wraps
    /// has no upper bound here: its far side is the next day's, and crediting it to this day is
    /// what made the two callers disagree.
    /// </summary>
    private static bool OpensOntoTimeOfDay(ServicePeriod period, TimeSpan timeOfDay)
        => period.Close < period.Open
            ? timeOfDay >= period.Open
            : CoversTimeOfDay(period.Open, period.Close, timeOfDay);

    /// <summary>
    /// The part of <paramref name="period"/> that runs past midnight, measured as a time of day
    /// on the day after it opened.
    /// </summary>
    private static bool SpillsPastMidnightOnto(ServicePeriod period, TimeSpan timeOfDay)
        => period.Close < period.Open && timeOfDay < period.Close;

    private static IReadOnlyList<ServicePeriod> WeeklyPeriodsOn(Restaurant restaurant, int isoDay)
    {
        List<OpeningHours.Period> named = OpeningHours.GetPeriodsForDay(restaurant, isoDay);
        if (named.Count > 0)
        {
            return named.Select(ToServicePeriod).ToList();
        }

        (string openTime, string closeTime) = OpeningHours.GetHoursForDay(restaurant, isoDay);
        TryParseTimes(openTime, closeTime, out TimeSpan open, out TimeSpan close);
        return [new ServicePeriod(null, open, close, OpeningHours.GetLastBookingForDay(restaurant, isoDay))];
    }

    private static ServicePeriod ToServicePeriod(OpeningHours.Period period)
    {
        TryParseTimes(period.Open, period.Close, out TimeSpan open, out TimeSpan close);
        return new ServicePeriod(period.Name, open, close, period.LastBooking);
    }

    /// <summary>
    /// Both times as spans, falling back to the defaults for a value that does not parse so a
    /// stale row still yields a window. False when either fell back.
    /// </summary>
    private static bool TryParseTimes(string? openTime, string? closeTime, out TimeSpan open, out TimeSpan close)
    {
        bool openValid = OpeningHours.TryParseTime(openTime, out int openHour, out int openMin);
        if (!openValid)
        {
            (openHour, openMin) = OpeningHourDefaults.OpenAt;
        }

        bool closeValid = OpeningHours.TryParseTime(closeTime, out int closeHour, out int closeMin);
        if (!closeValid)
        {
            (closeHour, closeMin) = OpeningHourDefaults.CloseAt;
        }

        open = new TimeSpan(openHour, openMin, 0);
        close = new TimeSpan(closeHour, closeMin, 0);
        return openValid && closeValid;
    }
}
