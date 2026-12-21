using System.Text.Json;
using OpenRestoApi.Core.Application.DTOs;
using OpenRestoApi.Core.Application.Exceptions;
using OpenRestoApi.Core.Application.Utilities;
using OpenRestoApi.Core.Domain;

namespace OpenRestoApi.Core.Application.Services;

/// <summary>
/// The API side of <see cref="OpeningHours"/>: the resolved week handed to clients, and the
/// validated write of per-day hours from an update request.
/// </summary>
public static class OpeningHoursHelper
{
    public const int MaxPeriodsPerDay = 6;
    public const int MaxPeriodNameLength = 30;

    /// <summary>
    /// Full week of resolved hours (always 7 entries, day 1..7) for API responses.
    /// </summary>
    public static List<DayHoursDto> ResolveWeek(Restaurant restaurant)
    {
        var week = new List<DayHoursDto>(7);
        for (int day = 1; day <= 7; day++)
        {
            OpeningHours.DayHours hours = EffectiveHours(restaurant, day);
            week.Add(new DayHoursDto
            {
                Day = day,
                Open = hours.Open,
                Close = hours.Close,
                LastBooking = hours.LastBooking,
                Periods = hours.Periods?.ConvertAll(p => new ServicePeriodDto
                {
                    Name = p.Name,
                    Open = p.Open,
                    Close = p.Close,
                    LastBooking = p.LastBooking,
                }),
            });
        }

        return week;
    }

    private static OpeningHours.DayHours EffectiveHours(Restaurant restaurant, int day)
    {
        List<OpeningHours.Period> periods = OpeningHours.GetPeriodsForDay(restaurant, day);
        if (periods.Count > 0)
        {
            return SpanOf(periods);
        }

        (string open, string close) = OpeningHours.GetHoursForDay(restaurant, day);
        return new OpeningHours.DayHours
        {
            Open = open,
            Close = close,
            LastBooking = OpeningHours.GetLastBookingForDay(restaurant, day),
        };
    }

    private static OpeningHours.DayHours SpanOf(List<OpeningHours.Period> periods) => new()
    {
        Open = periods[0].Open,
        Close = periods[^1].Close,
        LastBooking = periods[^1].LastBooking,
        Periods = periods,
    };

    /// <summary>
    /// Validates and applies per-day hours from an update request. When every day
    /// of the week ends up with the same hours and none is split into periods, they collapse back into the uniform
    /// OpenTime/CloseTime pair (and <see cref="Restaurant.LastBookingTime"/>) and the JSON
    /// override column is cleared. Otherwise every day, last booking time included, lives in
    /// the JSON and the restaurant-wide last booking time is cleared, so one of the two
    /// representations holds the whole week rather than each holding part of it.
    /// </summary>
    /// <seealso>OpeningHoursHelperTests.ApplyOpenHours_CollapsesLastBookingIntoTheRestaurantWideValue_WhenUniform</seealso>
    /// <seealso>OpeningHoursHelperTests.ApplyOpenHours_KeepsTheWeekCustom_WhenOnlyTheLastBookingDiffers</seealso>
    public static void ApplyOpenHours(Restaurant restaurant, List<DayHoursDto> openHours)
    {
        if (openHours.Count == 0)
        {
            restaurant.OpenHoursJson = null;
            return;
        }

        var byDay = new Dictionary<int, OpeningHours.DayHours>();
        foreach (DayHoursDto entry in openHours)
        {
            if (entry.Day < 1 || entry.Day > 7)
            {
                throw new ValidationException("OpenHours entries must use ISO day numbers 1 (Monday) through 7 (Sunday).") { Code = ErrorCodes.RestaurantOpenHoursDayInvalid };
            }

            if (byDay.ContainsKey(entry.Day))
            {
                throw new ValidationException($"OpenHours contains more than one entry for day {entry.Day}.") { Code = ErrorCodes.RestaurantOpenHoursDuplicateDay, Args = new Dictionary<string, object> { ["day"] = entry.Day } };
            }

            if (entry.Periods is { Count: > 0 })
            {
                byDay[entry.Day] = SpanOf(NormalizePeriods(entry.Periods));
                continue;
            }

            if (!OpeningHours.TryParseTime(entry.Open, out int openH, out int openM)
                || !OpeningHours.TryParseTime(entry.Close, out int closeH, out int closeM))
            {
                throw new ValidationException("OpenHours times must be valid HH:mm values (00:00–23:59).") { Code = ErrorCodes.RestaurantOpenHoursTimeInvalid };
            }

            string open = FormatTime(openH, openM);
            string close = FormatTime(closeH, closeM);
            byDay[entry.Day] = new OpeningHours.DayHours
            {
                Open = open,
                Close = close,
                LastBooking = NormalizeLastBooking(open, close, entry.LastBooking),
            };
        }

        // Fill any missing days with the currently-effective hours so a partial
        // update never silently changes the untouched days.
        for (int day = 1; day <= 7; day++)
        {
            if (!byDay.ContainsKey(day))
            {
                byDay[day] = EffectiveHours(restaurant, day);
            }
        }

        OpeningHours.DayHours first = byDay[1];
        bool uniform = byDay.Values.All(h => h.Periods == null && h.Open == first.Open && h.Close == first.Close && h.LastBooking == first.LastBooking);
        if (uniform)
        {
            restaurant.OpenTime = first.Open;
            restaurant.CloseTime = first.Close;
            restaurant.LastBookingTime = first.LastBooking;
            restaurant.OpenHoursJson = null;
        }
        else
        {
            restaurant.LastBookingTime = null;
            restaurant.OpenHoursJson = JsonSerializer.Serialize(
                byDay.OrderBy(kv => kv.Key)
                    .ToDictionary(kv => kv.Key.ToString(System.Globalization.CultureInfo.InvariantCulture), kv => kv.Value));
        }
    }

    /// <summary>
    /// The stored form of a day's periods, in opening order. They may touch but not overlap, and
    /// only the last may run past midnight, stopping before the day's first opening.
    /// </summary>
    /// <seealso>OpeningHoursHelperTests.ApplyOpenHours_AcceptsPeriodsThatTouch</seealso>
    /// <seealso>OpeningHoursHelperTests.ApplyOpenHours_RejectsPeriodsThatOverlap</seealso>
    private static List<OpeningHours.Period> NormalizePeriods(List<ServicePeriodDto> requested)
    {
        if (requested.Count > MaxPeriodsPerDay)
        {
            throw new ValidationException($"A day can have at most {MaxPeriodsPerDay} service periods.")
            {
                Code = ErrorCodes.RestaurantTooManyPeriods,
                Args = new Dictionary<string, object> { ["max"] = MaxPeriodsPerDay }
            };
        }

        // Times are zero-padded by now, so ordinal order is clock order.
        List<OpeningHours.Period> periods = requested
            .Select(NormalizePeriod)
            .OrderBy(p => p.Open, StringComparer.Ordinal)
            .ToList();
        RejectDuplicateNames(periods);
        RejectOverlaps(periods);
        return periods;
    }

    private static OpeningHours.Period NormalizePeriod(ServicePeriodDto requested)
    {
        string name = (requested.Name ?? string.Empty).Trim();
        if (name.Length is 0 or > MaxPeriodNameLength)
        {
            throw new ValidationException($"Each service period needs a name of up to {MaxPeriodNameLength} characters.")
            {
                Code = ErrorCodes.RestaurantPeriodNameInvalid,
                Args = new Dictionary<string, object> { ["max"] = MaxPeriodNameLength }
            };
        }

        if (!OpeningHours.TryParseTime(requested.Open, out int openH, out int openM)
            || !OpeningHours.TryParseTime(requested.Close, out int closeH, out int closeM))
        {
            throw new ValidationException("OpenHours times must be valid HH:mm values (00:00–23:59).") { Code = ErrorCodes.RestaurantOpenHoursTimeInvalid };
        }

        string open = FormatTime(openH, openM);
        string close = FormatTime(closeH, closeM);
        return new OpeningHours.Period
        {
            Name = name,
            Open = open,
            Close = close,
            LastBooking = NormalizeLastBooking(open, close, requested.LastBooking),
        };
    }

    private static void RejectDuplicateNames(List<OpeningHours.Period> periods)
    {
        string? repeated = periods
            .GroupBy(p => p.Name, StringComparer.OrdinalIgnoreCase)
            .FirstOrDefault(g => g.Count() > 1)?.Key;
        if (repeated != null)
        {
            throw new ValidationException($"Two service periods on the same day are both called {repeated}.")
            {
                Code = ErrorCodes.RestaurantPeriodNameDuplicate,
                Args = new Dictionary<string, object> { ["name"] = repeated }
            };
        }
    }

    private static void RejectOverlaps(List<OpeningHours.Period> periods)
    {
        for (int i = 0; i < periods.Count - 1; i++)
        {
            bool closesBeforeNext = string.CompareOrdinal(periods[i].Close, periods[i].Open) > 0
                && string.CompareOrdinal(periods[i].Close, periods[i + 1].Open) <= 0;
            if (!closesBeforeNext)
            {
                throw Overlap(periods[i], periods[i + 1]);
            }
        }

        OpeningHours.Period first = periods[0];
        OpeningHours.Period last = periods[^1];
        bool lastRunsPastMidnight = string.CompareOrdinal(last.Close, last.Open) <= 0;
        if (periods.Count > 1 && lastRunsPastMidnight && string.CompareOrdinal(last.Close, first.Open) >= 0)
        {
            throw Overlap(last, first);
        }
    }

    private static ValidationException Overlap(OpeningHours.Period one, OpeningHours.Period other)
        => new($"The service periods {one.Name} and {other.Name} overlap.")
        {
            Code = ErrorCodes.RestaurantPeriodsOverlap,
            Args = new Dictionary<string, object> { ["first"] = one.Name, ["second"] = other.Name }
        };

    /// <summary>
    /// Applies the restaurant-wide last booking time from a PATCH-style request: an empty value
    /// clears it, anything else must be a valid HH:mm inside the uniform OpenTime/CloseTime
    /// window. Days with their own override keep their own value; see
    /// <see cref="OpeningHours.GetLastBookingForDay"/>.
    /// </summary>
    public static void ApplyLastBookingTime(Restaurant restaurant, string lastBookingTime)
        => restaurant.LastBookingTime = NormalizeLastBooking(restaurant.OpenTime, restaurant.CloseTime, lastBookingTime);

    /// <summary>
    /// The stored form of a last booking time, or null for blank. A value outside the window has
    /// no reading that is not a guess, so it is refused rather than clamped; the cutoff itself
    /// may be the opening time but never the closing time, since no sitting starts at close.
    /// </summary>
    /// <seealso>OpeningHoursHelperTests.ApplyOpenHours_AcceptsALastBookingAtTheOpeningTime</seealso>
    /// <seealso>OpeningHoursHelperTests.ApplyOpenHours_RejectsALastBookingAtTheClosingTime</seealso>
    /// <seealso>OpeningHoursHelperTests.ApplyOpenHours_AcceptsAnAfterMidnightLastBooking_InsideAnOvernightWindow</seealso>
    /// <seealso>OpeningHoursHelperTests.ApplyOpenHours_RejectsALastBookingInTheGapOfAnOvernightWindow</seealso>
    public static string? NormalizeLastBooking(string open, string close, string? lastBooking)
    {
        if (string.IsNullOrWhiteSpace(lastBooking))
        {
            return null;
        }

        if (!OpeningHours.TryParseTime(lastBooking, out int hour, out int minute))
        {
            throw new ValidationException("Last booking time must be a valid HH:mm value (00:00–23:59).") { Code = ErrorCodes.RestaurantOpenHoursTimeInvalid };
        }

        OpeningHours.TryParseTime(open, out int openH, out int openM);
        OpeningHours.TryParseTime(close, out int closeH, out int closeM);
        if (!ServiceWindowHelper.CoversTimeOfDay(new TimeSpan(openH, openM, 0), new TimeSpan(closeH, closeM, 0), new TimeSpan(hour, minute, 0)))
        {
            throw new ValidationException($"Last booking time must fall within that day's opening hours ({open}–{close}).")
            {
                Code = ErrorCodes.RestaurantLastBookingOutsideHours,
                Args = new Dictionary<string, object> { ["open"] = open, ["close"] = close }
            };
        }

        return FormatTime(hour, minute);
    }

    public static string FormatTime(int hour, int minute) =>
        $"{hour:D2}:{minute:D2}";
}
