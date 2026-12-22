using OpenRestoApi.Core.Application.DTOs;
using OpenRestoApi.Core.Application.Utilities;
using OpenRestoApi.Core.Domain;

namespace OpenRestoApi.Tests.Utilities;

public class UpcomingDaysTests
{
    private static readonly DateTime _now = Utc(10, 12);

    private static DateTime Utc(int day, int hour) => new(2026, 3, day, hour, 0, 0, DateTimeKind.Utc);

    private static (Restaurant, List<Booking>) Location(string timezone, params (DateTime Date, int Seats)[] bookings) =>
        (new Restaurant { Name = timezone, Timezone = timezone },
         bookings.Select(b => new Booking { Date = b.Date, Seats = b.Seats }).ToList());

    [Fact]
    public void From_AddsUpBookingsAndGuestsAcrossLocations()
    {
        List<UpcomingDayDto> days = UpcomingDays.From(_now,
        [
            Location("UTC", (Utc(11, 18), 2), (Utc(11, 20), 4)),
            Location("UTC", (Utc(11, 19), 3), (Utc(13, 19), 6)),
        ]);

        Assert.Equal(["2026-03-11", "2026-03-12", "2026-03-13", "2026-03-14", "2026-03-15"], days.Select(d => d.Date));
        Assert.Equal([3, 0, 1, 0, 0], days.Select(d => d.Bookings));
        Assert.Equal([9, 0, 6, 0, 0], days.Select(d => d.Guests));
    }

    [Fact]
    public void From_LeavesOutTodayAndTheDayPastTheLastOne()
    {
        List<UpcomingDayDto> days = UpcomingDays.From(_now,
            [Location("UTC", (Utc(10, 23), 2), (Utc(15, 23), 5), (Utc(16, 0), 7))]);

        Assert.Equal(5, days.Sum(d => d.Guests));
    }

    [Fact]
    public void From_CountsABookingOnItsLocationsLocalDate()
    {
        List<UpcomingDayDto> days = UpcomingDays.From(_now, [Location("America/Toronto", (Utc(12, 1), 2))]);

        Assert.Equal("2026-03-11", Assert.Single(days, d => d.Bookings > 0).Date);
    }

    [Fact]
    public void From_StartsAfterTheEarliestToday_WhenLocationsAreOnDifferentDates()
    {
        List<UpcomingDayDto> days = UpcomingDays.From(Utc(10, 20), [Location("Asia/Tokyo"), Location("America/Toronto")]);

        Assert.Equal("2026-03-11", days[0].Date);
    }

    [Fact]
    public void From_IsEmpty_WithoutLocations() => Assert.Empty(UpcomingDays.From(_now, []));
}
