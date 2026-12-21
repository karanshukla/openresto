using OpenRestoApi.Core.Application.DTOs;
using OpenRestoApi.Core.Application.Exceptions;
using OpenRestoApi.Core.Application.Services;
using OpenRestoApi.Core.Application.Utilities;
using OpenRestoApi.Core.Domain;

namespace OpenRestoApi.Tests.Services;

public class OpeningHoursHelperTests
{
    private static Restaurant MakeRestaurant(string? openHoursJson = null) => new()
    {
        Id = 1,
        Name = "Test",
        OpenTime = "09:00",
        CloseTime = "22:00",
        OpenHoursJson = openHoursJson
    };

    [Fact]
    public void GetHoursForDay_FallsBackToUniformHours_WhenNoJson()
    {
        Restaurant r = MakeRestaurant();

        (string open, string close) = OpeningHours.GetHoursForDay(r, 3);

        Assert.Equal("09:00", open);
        Assert.Equal("22:00", close);
    }

    [Fact]
    public void GetHoursForDay_UsesOverride_ForConfiguredDay()
    {
        Restaurant r = MakeRestaurant("""{"6":{"open":"11:00","close":"23:30"}}""");

        (string open, string close) = OpeningHours.GetHoursForDay(r, 6);

        Assert.Equal("11:00", open);
        Assert.Equal("23:30", close);
    }

    [Fact]
    public void GetHoursForDay_FallsBack_ForDayWithoutOverride()
    {
        Restaurant r = MakeRestaurant("""{"6":{"open":"11:00","close":"23:30"}}""");

        (string open, string close) = OpeningHours.GetHoursForDay(r, 2);

        Assert.Equal("09:00", open);
        Assert.Equal("22:00", close);
    }

    [Fact]
    public void GetHoursForDay_FallsBack_WhenJsonMalformed()
    {
        Restaurant r = MakeRestaurant("not json at all");

        (string open, string close) = OpeningHours.GetHoursForDay(r, 1);

        Assert.Equal("09:00", open);
        Assert.Equal("22:00", close);
    }

    [Fact]
    public void GetHoursForDay_FallsBack_WhenOverrideTimesInvalid()
    {
        Restaurant r = MakeRestaurant("""{"1":{"open":"25:99","close":"aa:bb"}}""");

        (string open, string close) = OpeningHours.GetHoursForDay(r, 1);

        Assert.Equal("09:00", open);
        Assert.Equal("22:00", close);
    }

    [Fact]
    public void Parse_IgnoresOutOfRangeDayKeys()
    {
        var parsed = OpeningHours.Parse("""{"0":{"open":"01:00","close":"02:00"},"8":{"open":"01:00","close":"02:00"},"5":{"open":"10:00","close":"20:00"}}""");

        Assert.NotNull(parsed);
        Assert.Single(parsed);
        Assert.Equal("10:00", parsed[5].Open);
    }

    [Fact]
    public void Parse_ReturnsNull_ForEmptyOrWhitespace()
    {
        Assert.Null(OpeningHours.Parse(null));
        Assert.Null(OpeningHours.Parse(""));
        Assert.Null(OpeningHours.Parse("   "));
        Assert.Null(OpeningHours.Parse("{}"));
    }

    [Fact]
    public void Parse_ReturnsNull_WhenJsonDeserializesToNull()
    {
        Assert.Null(OpeningHours.Parse("null"));
    }

    [Fact]
    public void ResolveWeek_Returns7ResolvedEntries()
    {
        Restaurant r = MakeRestaurant("""{"7":{"open":"12:00","close":"16:00"}}""");

        List<DayHoursDto> week = OpeningHoursHelper.ResolveWeek(r);

        Assert.Equal(7, week.Count);
        Assert.Equal(new[] { 1, 2, 3, 4, 5, 6, 7 }, week.Select(d => d.Day).ToArray());
        Assert.All(week.Where(d => d.Day != 7), d =>
        {
            Assert.Equal("09:00", d.Open);
            Assert.Equal("22:00", d.Close);
        });
        Assert.Equal("12:00", week.Single(d => d.Day == 7).Open);
        Assert.Equal("16:00", week.Single(d => d.Day == 7).Close);
    }

    [Fact]
    public void ApplyOpenHours_CollapsesToUniform_WhenAllDaysMatch()
    {
        Restaurant r = MakeRestaurant("""{"6":{"open":"11:00","close":"23:30"}}""");
        var uniform = Enumerable.Range(1, 7)
            .Select(d => new DayHoursDto { Day = d, Open = "10:00", Close = "20:00" })
            .ToList();

        OpeningHoursHelper.ApplyOpenHours(r, uniform);

        Assert.Null(r.OpenHoursJson);
        Assert.Equal("10:00", r.OpenTime);
        Assert.Equal("20:00", r.CloseTime);
    }

    [Fact]
    public void ApplyOpenHours_StoresJson_WhenDaysDiffer()
    {
        Restaurant r = MakeRestaurant();
        var hours = Enumerable.Range(1, 7)
            .Select(d => new DayHoursDto { Day = d, Open = "10:00", Close = "20:00" })
            .ToList();
        hours[5] = new DayHoursDto { Day = 6, Open = "11:00", Close = "23:00" };

        OpeningHoursHelper.ApplyOpenHours(r, hours);

        Assert.NotNull(r.OpenHoursJson);
        (string satOpen, string satClose) = OpeningHours.GetHoursForDay(r, 6);
        Assert.Equal("11:00", satOpen);
        Assert.Equal("23:00", satClose);
        (string monOpen, _) = OpeningHours.GetHoursForDay(r, 1);
        Assert.Equal("10:00", monOpen);
    }

    [Fact]
    public void ApplyOpenHours_NormalizesSingleDigitTimes()
    {
        Restaurant r = MakeRestaurant();
        var hours = new List<DayHoursDto>
        {
            new() { Day = 1, Open = "9:5", Close = "22:0" }
        };

        OpeningHoursHelper.ApplyOpenHours(r, hours);

        (string open, string close) = OpeningHours.GetHoursForDay(r, 1);
        Assert.Equal("09:05", open);
        Assert.Equal("22:00", close);
    }

    [Fact]
    public void ApplyOpenHours_PartialUpdate_KeepsExistingHoursForOtherDays()
    {
        Restaurant r = MakeRestaurant("""{"2":{"open":"08:00","close":"14:00"}}""");
        var hours = new List<DayHoursDto>
        {
            new() { Day = 6, Open = "11:00", Close = "23:00" }
        };

        OpeningHoursHelper.ApplyOpenHours(r, hours);

        (string tueOpen, string tueClose) = OpeningHours.GetHoursForDay(r, 2);
        Assert.Equal("08:00", tueOpen);
        Assert.Equal("14:00", tueClose);
        (string satOpen, _) = OpeningHours.GetHoursForDay(r, 6);
        Assert.Equal("11:00", satOpen);
        (string monOpen, _) = OpeningHours.GetHoursForDay(r, 1);
        Assert.Equal("09:00", monOpen);
    }

    [Fact]
    public void ApplyOpenHours_EmptyList_ClearsOverrides()
    {
        Restaurant r = MakeRestaurant("""{"6":{"open":"11:00","close":"23:30"}}""");

        OpeningHoursHelper.ApplyOpenHours(r, new List<DayHoursDto>());

        Assert.Null(r.OpenHoursJson);
        Assert.Equal("09:00", r.OpenTime);
        Assert.Equal("22:00", r.CloseTime);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(8)]
    [InlineData(-1)]
    public void ApplyOpenHours_Throws_ForInvalidDay(int day)
    {
        Restaurant r = MakeRestaurant();
        var hours = new List<DayHoursDto> { new() { Day = day, Open = "09:00", Close = "22:00" } };

        Assert.Throws<ValidationException>(() => OpeningHoursHelper.ApplyOpenHours(r, hours));
    }

    [Fact]
    public void ApplyOpenHours_Throws_ForDuplicateDay()
    {
        Restaurant r = MakeRestaurant();
        var hours = new List<DayHoursDto>
        {
            new() { Day = 1, Open = "09:00", Close = "22:00" },
            new() { Day = 1, Open = "10:00", Close = "20:00" }
        };

        Assert.Throws<ValidationException>(() => OpeningHoursHelper.ApplyOpenHours(r, hours));
    }

    [Theory]
    [InlineData("24:00", "22:00")]
    [InlineData("09:60", "22:00")]
    [InlineData("nope", "22:00")]
    [InlineData("09:00", "")]
    [InlineData("09:00", "9")]
    public void ApplyOpenHours_Throws_ForInvalidTimes(string open, string close)
    {
        Restaurant r = MakeRestaurant();
        var hours = new List<DayHoursDto> { new() { Day = 1, Open = open, Close = close } };

        Assert.Throws<ValidationException>(() => OpeningHoursHelper.ApplyOpenHours(r, hours));
    }

    [Theory]
    [InlineData("09:00", true, 9, 0)]
    [InlineData("23:59", true, 23, 59)]
    [InlineData("00:00", true, 0, 0)]
    [InlineData("24:00", false, 0, 0)]
    [InlineData("12:60", false, 0, 0)]
    [InlineData("", false, 0, 0)]
    [InlineData("12", false, 0, 0)]
    public void TryParseTime_ValidatesRange(string input, bool expected, int h, int m)
    {
        bool ok = OpeningHours.TryParseTime(input, out int hour, out int minute);

        Assert.Equal(expected, ok);
        if (expected)
        {
            Assert.Equal(h, hour);
            Assert.Equal(m, minute);
        }
    }


    // ── Last booking time ─────────────────────────────────────────────────────

    [Fact]
    public void GetLastBookingForDay_UsesTheDaysOverride()
    {
        Restaurant r = MakeRestaurant("""{"6":{"open":"11:00","close":"23:30","lastBooking":"21:00"}}""");
        r.LastBookingTime = "20:00";

        Assert.Equal("21:00", OpeningHours.GetLastBookingForDay(r, 6));
    }

    [Fact]
    public void GetLastBookingForDay_FallsBackToTheRestaurantWideValue()
    {
        Restaurant r = MakeRestaurant("""{"6":{"open":"11:00","close":"23:30"}}""");
        r.LastBookingTime = "20:00";

        Assert.Equal("20:00", OpeningHours.GetLastBookingForDay(r, 6));
        Assert.Equal("20:00", OpeningHours.GetLastBookingForDay(r, 2));
    }

    [Fact]
    public void GetLastBookingForDay_IsNullWhenNothingIsSet()
    {
        Restaurant r = MakeRestaurant("""{"6":{"open":"11:00","close":"23:30"}}""");

        Assert.Null(OpeningHours.GetLastBookingForDay(r, 6));
        Assert.Null(OpeningHours.GetLastBookingForDay(r, 1));
    }

    [Fact]
    public void GetLastBookingForDay_IgnoresAnUnparseableValue()
    {
        Restaurant r = MakeRestaurant("""{"6":{"open":"11:00","close":"23:30","lastBooking":"soon"}}""");
        r.LastBookingTime = "nope";

        Assert.Null(OpeningHours.GetLastBookingForDay(r, 6));
    }

    [Fact]
    public void ResolveWeek_CarriesEachDaysLastBooking()
    {
        Restaurant r = MakeRestaurant("""{"6":{"open":"11:00","close":"23:30","lastBooking":"21:00"}}""");
        r.LastBookingTime = "20:00";

        List<DayHoursDto> week = OpeningHoursHelper.ResolveWeek(r);

        Assert.Equal("21:00", week.Single(d => d.Day == 6).LastBooking);
        Assert.All(week.Where(d => d.Day != 6), d => Assert.Equal("20:00", d.LastBooking));
    }

    [Fact]
    public void ApplyOpenHours_CollapsesLastBookingIntoTheRestaurantWideValue_WhenUniform()
    {
        Restaurant r = MakeRestaurant("""{"6":{"open":"11:00","close":"23:30","lastBooking":"21:00"}}""");
        var uniform = Enumerable.Range(1, 7)
            .Select(d => new DayHoursDto { Day = d, Open = "10:00", Close = "22:00", LastBooking = "20:15" })
            .ToList();

        OpeningHoursHelper.ApplyOpenHours(r, uniform);

        Assert.Null(r.OpenHoursJson);
        Assert.Equal("20:15", r.LastBookingTime);
    }

    [Fact]
    public void ApplyOpenHours_KeepsTheWeekCustom_WhenOnlyTheLastBookingDiffers()
    {
        Restaurant r = MakeRestaurant();
        r.LastBookingTime = "19:00";
        var hours = Enumerable.Range(1, 7)
            .Select(d => new DayHoursDto { Day = d, Open = "10:00", Close = "22:00", LastBooking = "20:15" })
            .ToList();
        hours[5] = new DayHoursDto { Day = 6, Open = "10:00", Close = "22:00", LastBooking = "21:00" };

        OpeningHoursHelper.ApplyOpenHours(r, hours);

        Assert.NotNull(r.OpenHoursJson);
        // The JSON holds the whole week, so the restaurant-wide value is cleared rather than left
        // as a second, stale answer for days the JSON already covers.
        Assert.Null(r.LastBookingTime);
        Assert.Equal("21:00", OpeningHours.GetLastBookingForDay(r, 6));
        Assert.Equal("20:15", OpeningHours.GetLastBookingForDay(r, 1));
    }

    [Fact]
    public void ApplyOpenHours_RoundTripsADayWithNoLastBooking()
    {
        Restaurant r = MakeRestaurant();
        var hours = Enumerable.Range(1, 7)
            .Select(d => new DayHoursDto { Day = d, Open = "10:00", Close = "22:00", LastBooking = "20:15" })
            .ToList();
        hours[6] = new DayHoursDto { Day = 7, Open = "10:00", Close = "22:00", LastBooking = null };

        OpeningHoursHelper.ApplyOpenHours(r, hours);

        Assert.Null(OpeningHours.GetLastBookingForDay(r, 7));
        Assert.Equal("20:15", OpeningHours.GetLastBookingForDay(r, 1));
    }

    [Fact]
    public void ApplyOpenHours_PartialUpdate_KeepsTheLastBookingOfUntouchedDays()
    {
        Restaurant r = MakeRestaurant("""{"2":{"open":"08:00","close":"14:00","lastBooking":"12:00"}}""");
        var hours = new List<DayHoursDto> { new() { Day = 6, Open = "11:00", Close = "23:00", LastBooking = "21:00" } };

        OpeningHoursHelper.ApplyOpenHours(r, hours);

        Assert.Equal("12:00", OpeningHours.GetLastBookingForDay(r, 2));
        Assert.Equal("21:00", OpeningHours.GetLastBookingForDay(r, 6));
        Assert.Null(OpeningHours.GetLastBookingForDay(r, 1));
    }

    [Fact]
    public void ApplyOpenHours_NormalizesTheLastBookingTime()
    {
        Restaurant r = MakeRestaurant();
        var hours = new List<DayHoursDto> { new() { Day = 1, Open = "9:00", Close = "22:00", LastBooking = "20:5" } };

        OpeningHoursHelper.ApplyOpenHours(r, hours);

        Assert.Equal("20:05", OpeningHours.GetLastBookingForDay(r, 1));
    }

    [Fact]
    public void ApplyOpenHours_AcceptsALastBookingAtTheOpeningTime()
    {
        Restaurant r = MakeRestaurant();
        var hours = new List<DayHoursDto> { new() { Day = 1, Open = "09:00", Close = "22:00", LastBooking = "09:00" } };

        OpeningHoursHelper.ApplyOpenHours(r, hours);

        Assert.Equal("09:00", OpeningHours.GetLastBookingForDay(r, 1));
    }

    [Fact]
    public void ApplyOpenHours_RejectsALastBookingAtTheClosingTime()
    {
        Restaurant r = MakeRestaurant();
        var hours = new List<DayHoursDto> { new() { Day = 1, Open = "09:00", Close = "22:00", LastBooking = "22:00" } };

        var ex = Assert.Throws<ValidationException>(() => OpeningHoursHelper.ApplyOpenHours(r, hours));
        Assert.Equal(ErrorCodes.RestaurantLastBookingOutsideHours, ex.Code);
    }

    [Fact]
    public void ApplyOpenHours_AcceptsAnAfterMidnightLastBooking_InsideAnOvernightWindow()
    {
        Restaurant r = MakeRestaurant();
        var hours = new List<DayHoursDto> { new() { Day = 6, Open = "18:00", Close = "02:00", LastBooking = "00:30" } };

        OpeningHoursHelper.ApplyOpenHours(r, hours);

        Assert.Equal("00:30", OpeningHours.GetLastBookingForDay(r, 6));
    }

    [Fact]
    public void ApplyOpenHours_RejectsALastBookingInTheGapOfAnOvernightWindow()
    {
        Restaurant r = MakeRestaurant();
        var hours = new List<DayHoursDto> { new() { Day = 6, Open = "18:00", Close = "02:00", LastBooking = "12:00" } };

        Assert.Throws<ValidationException>(() => OpeningHoursHelper.ApplyOpenHours(r, hours));
    }

    [Fact]
    public void ApplyOpenHours_RejectsAnUnparseableLastBooking()
    {
        Restaurant r = MakeRestaurant();
        var hours = new List<DayHoursDto> { new() { Day = 1, Open = "09:00", Close = "22:00", LastBooking = "late" } };

        var ex = Assert.Throws<ValidationException>(() => OpeningHoursHelper.ApplyOpenHours(r, hours));
        Assert.Equal(ErrorCodes.RestaurantOpenHoursTimeInvalid, ex.Code);
    }

    [Fact]
    public void ApplyLastBookingTime_StoresAValueInsideTheUniformWindow()
    {
        Restaurant r = MakeRestaurant();

        OpeningHoursHelper.ApplyLastBookingTime(r, "20:15");

        Assert.Equal("20:15", r.LastBookingTime);
    }

    [Fact]
    public void ApplyLastBookingTime_ClearsOnBlank()
    {
        Restaurant r = MakeRestaurant();
        r.LastBookingTime = "20:15";

        OpeningHoursHelper.ApplyLastBookingTime(r, "");

        Assert.Null(r.LastBookingTime);
    }

    [Fact]
    public void ApplyLastBookingTime_RejectsAValueOutsideTheUniformWindow()
    {
        Restaurant r = MakeRestaurant();

        var ex = Assert.Throws<ValidationException>(() => OpeningHoursHelper.ApplyLastBookingTime(r, "23:00"));
        Assert.Equal(ErrorCodes.RestaurantLastBookingOutsideHours, ex.Code);
        Assert.Null(r.LastBookingTime);
    }

    private static ServicePeriodDto Period(string name, string open, string close, string? lastBooking = null)
        => new() { Name = name, Open = open, Close = close, LastBooking = lastBooking };

    private static void SplitMonday(Restaurant r, params ServicePeriodDto[] periods)
        => OpeningHoursHelper.ApplyOpenHours(r, [new DayHoursDto { Day = 1, Periods = [.. periods] }]);

    [Fact]
    public void ApplyOpenHours_StoresPeriodsInOrder_AndSpansThemWithTheDaysHours()
    {
        Restaurant r = MakeRestaurant();

        SplitMonday(r, Period(" Dinner ", "17:30", "22:30", "22:00"), Period("Lunch", "12:00", "14:30"));

        DayHoursDto monday = OpeningHoursHelper.ResolveWeek(r)[0];
        Assert.Equal(["Lunch", "Dinner"], monday.Periods!.Select(p => p.Name));
        Assert.Equal(("12:00", "22:30", "22:00"), (monday.Open, monday.Close, monday.LastBooking));
    }

    [Fact]
    public void ApplyOpenHours_KeepsPeriods_WhenEveryDayHasTheSameOnes()
    {
        Restaurant r = MakeRestaurant();
        List<DayHoursDto> week = Enumerable.Range(1, 7)
            .Select(day => new DayHoursDto { Day = day, Periods = [Period("Lunch", "12:00", "14:30"), Period("Dinner", "17:30", "22:30")] })
            .ToList();

        OpeningHoursHelper.ApplyOpenHours(r, week);

        Assert.All(OpeningHoursHelper.ResolveWeek(r), day => Assert.Equal(2, day.Periods!.Count));
    }

    [Fact]
    public void ApplyOpenHours_KeepsThePeriodsOfADayTheRequestLeavesOut()
    {
        Restaurant r = MakeRestaurant();
        SplitMonday(r, Period("Lunch", "12:00", "14:30"));

        OpeningHoursHelper.ApplyOpenHours(r, [new DayHoursDto { Day = 2, Open = "10:00", Close = "20:00" }]);

        Assert.Equal("Lunch", Assert.Single(OpeningHoursHelper.ResolveWeek(r)[0].Periods!).Name);
    }

    [Fact]
    public void ApplyOpenHours_JoinsADayBackTogether_WhenSentWithoutPeriods()
    {
        Restaurant r = MakeRestaurant();
        SplitMonday(r, Period("Lunch", "12:00", "14:30"));

        OpeningHoursHelper.ApplyOpenHours(r, [new DayHoursDto { Day = 1, Open = "09:00", Close = "22:00" }]);

        Assert.Null(OpeningHoursHelper.ResolveWeek(r)[0].Periods);
        Assert.Null(r.OpenHoursJson);
    }

    [Fact]
    public void ApplyOpenHours_AcceptsPeriodsThatTouch()
    {
        Restaurant r = MakeRestaurant();

        SplitMonday(r, Period("Lunch", "12:00", "17:00"), Period("Dinner", "17:00", "00:30"));

        Assert.Equal(2, OpeningHoursHelper.ResolveWeek(r)[0].Periods!.Count);
    }

    [Theory]
    [InlineData("12:00", "17:15", "17:00", "22:00")]
    [InlineData("12:00", "02:00", "17:00", "22:00")]
    [InlineData("12:00", "12:00", "17:00", "22:00")]
    [InlineData("12:00", "14:00", "17:00", "12:00")]
    public void ApplyOpenHours_RejectsPeriodsThatOverlap(string lunchOpen, string lunchClose, string dinnerOpen, string dinnerClose)
    {
        var ex = Assert.Throws<ValidationException>(
            () => SplitMonday(MakeRestaurant(), Period("Lunch", lunchOpen, lunchClose), Period("Dinner", dinnerOpen, dinnerClose)));
        Assert.Equal(ErrorCodes.RestaurantPeriodsOverlap, ex.Code);
    }

    [Theory]
    [InlineData("", ErrorCodes.RestaurantPeriodNameInvalid)]
    [InlineData("  ", ErrorCodes.RestaurantPeriodNameInvalid)]
    [InlineData("A name that is one over thirty.", ErrorCodes.RestaurantPeriodNameInvalid)]
    [InlineData("dinner", ErrorCodes.RestaurantPeriodNameDuplicate)]
    public void ApplyOpenHours_RejectsAPeriodNameThatIsBlankTooLongOrRepeated(string name, string code)
    {
        var ex = Assert.Throws<ValidationException>(
            () => SplitMonday(MakeRestaurant(), Period(name, "12:00", "14:00"), Period("Dinner", "17:00", "22:00")));
        Assert.Equal(code, ex.Code);
    }

    [Fact]
    public void ApplyOpenHours_RejectsAPeriodWithAnInvalidTime()
    {
        var ex = Assert.Throws<ValidationException>(() => SplitMonday(MakeRestaurant(), Period("Lunch", "noon", "14:00")));
        Assert.Equal(ErrorCodes.RestaurantOpenHoursTimeInvalid, ex.Code);
    }

    [Fact]
    public void ApplyOpenHours_RejectsALastBookingInTheGapAfterItsPeriod()
    {
        var ex = Assert.Throws<ValidationException>(
            () => SplitMonday(MakeRestaurant(), Period("Lunch", "12:00", "14:00", "15:00"), Period("Dinner", "17:00", "22:00")));
        Assert.Equal(ErrorCodes.RestaurantLastBookingOutsideHours, ex.Code);
    }

    [Theory]
    [InlineData(OpeningHoursHelper.MaxPeriodsPerDay, false)]
    [InlineData(OpeningHoursHelper.MaxPeriodsPerDay + 1, true)]
    public void ApplyOpenHours_LimitsHowManyPeriodsADayHas(int count, bool refused)
    {
        ServicePeriodDto[] periods = Enumerable.Range(1, count)
            .Select(i => Period($"P{i}", $"{i + 8:D2}:00", $"{i + 8:D2}:30"))
            .ToArray();

        Exception? ex = Record.Exception(() => SplitMonday(MakeRestaurant(), periods));

        Assert.Equal(refused ? ErrorCodes.RestaurantTooManyPeriods : null, (ex as ValidationException)?.Code);
    }

    [Fact]
    public void GetPeriodsForDay_DropsAPeriodWithAMalformedTime()
    {
        Restaurant r = MakeRestaurant("""{"1":{"open":"12:00","close":"22:00","periods":[{"name":"Lunch","open":"nope","close":"14:00"},{"name":"Dinner","open":"17:00","close":"22:00"}]}}""");

        Assert.Equal("Dinner", Assert.Single(OpeningHours.GetPeriodsForDay(r, 1)).Name);
    }
}
