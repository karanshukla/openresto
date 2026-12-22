using System.Globalization;
using OpenRestoApi.Core.Application.DTOs;
using OpenRestoApi.Core.Domain;

namespace OpenRestoApi.Core.Application.Utilities;

/// <summary>Bookings and guests per calendar date for the days after today, across locations.</summary>
/// <seealso>UpcomingDaysTests.From_StartsAfterTheEarliestToday_WhenLocationsAreOnDifferentDates</seealso>
public static class UpcomingDays
{
    public const int DaysShown = 5;

    /// <summary>
    /// A booking counts on its own location's local date. "Today" is the earliest local date among
    /// the locations, so locations either side of midnight never skip a day between them.
    /// </summary>
    public static List<UpcomingDayDto> From(
        DateTime nowUtc, IReadOnlyList<(Restaurant Restaurant, List<Booking> Bookings)> locations)
    {
        if (locations.Count == 0)
        {
            return [];
        }

        DateTime today = locations.Min(l => LocalDate(nowUtc, l.Restaurant));
        ILookup<DateTime, Booking> byDate = locations
            .SelectMany(l => l.Bookings.Select(b => (Date: LocalDate(b.Date, l.Restaurant), Booking: b)))
            .ToLookup(x => x.Date, x => x.Booking);

        return Enumerable.Range(1, DaysShown)
            .Select(offset => today.AddDays(offset))
            .Select(date => new UpcomingDayDto
            {
                Date = date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
                Bookings = byDate[date].Count(),
                Guests = byDate[date].Sum(b => b.Seats),
            })
            .ToList();
    }

    private static DateTime LocalDate(DateTime utc, Restaurant restaurant) =>
        TimeZoneHelper.ConvertUtcToLocal(utc, restaurant.Timezone).Date;
}
