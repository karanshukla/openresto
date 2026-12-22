using Moq;
using OpenRestoApi.Core.Application.Interfaces;
using OpenRestoApi.Core.Application.Services;
using OpenRestoApi.Core.Application.Utilities;
using OpenRestoApi.Core.Domain;
using OpenRestoApi.Infrastructure.Persistence;
using OpenRestoApi.Infrastructure.Persistence.Repositories;

namespace OpenRestoApi.Tests.Services;

public class HoldPolicyServiceTests
{
    private static void SeedRestaurant(AppDbContext db)
    {
        // Uniform 00:00–23:59 UTC so opening-hours never rejects unless overridden.
        db.Restaurants.Add(new Restaurant
        {
            Id = 1, Name = "T", OpenTime = "00:00", CloseTime = "23:59", Timezone = "UTC"
        });
        db.SaveChanges();
    }

    private static HoldPolicyService NewService(AppDbContext db)
        => new(new RestaurantRepository(db), new BookingRepository(db));

    [Fact]
    public async Task ValidateAsync_ReturnsNotFound_WhenRestaurantMissing()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(ValidateAsync_ReturnsNotFound_WhenRestaurantMissing));
        HoldPolicyService svc = NewService(db);

        HoldPolicyResult result = await svc.ValidateAsync(999, 1, DateTime.UtcNow.AddDays(1), seats: 2);

        Assert.Equal(HoldPolicyStatus.NotFound, result.Status);
        Assert.Null(result.Restaurant);
    }

    [Fact]
    public async Task ValidateAsync_ReturnsRejected_ForPastDate()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(ValidateAsync_ReturnsRejected_ForPastDate));
        SeedRestaurant(db);
        HoldPolicyService svc = NewService(db);

        HoldPolicyResult result = await svc.ValidateAsync(1, 1, DateTime.UtcNow.AddDays(-1), seats: 2);

        Assert.Equal(HoldPolicyStatus.Rejected, result.Status);
        Assert.Equal("Cannot hold a table for a past time.", result.FailureMessage);
    }

    [Fact]
    public async Task ValidateAsync_ReturnsRejected_WhenBookingsPaused()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(ValidateAsync_ReturnsRejected_WhenBookingsPaused));
        db.Restaurants.Add(new Restaurant
        {
            Id = 1, Name = "T", OpenTime = "00:00", CloseTime = "23:59", Timezone = "UTC",
            BookingsPausedUntil = DateTime.UtcNow.AddDays(7)
        });
        db.SaveChanges();
        HoldPolicyService svc = NewService(db);

        DateTime testDate = DateTime.UtcNow.Date.AddDays(1).AddHours(12);
        HoldPolicyResult result = await svc.ValidateAsync(1, 1, testDate, seats: 2);

        Assert.Equal(HoldPolicyStatus.Rejected, result.Status);
        Assert.Contains("paused until", result.FailureMessage);
    }

    [Fact]
    public async Task ValidateAsync_ReturnsEligible_WhenRequestedTimeIsAfterThePauseWindow()
    {
        // A pause closes the sittings inside its window only, so a table beyond the window
        // is still holdable while the pause is running.
        using AppDbContext db = TestDbFactory.Create(nameof(ValidateAsync_ReturnsEligible_WhenRequestedTimeIsAfterThePauseWindow));
        SeedRestaurant(db);
        Restaurant restaurant = db.Restaurants.First();
        restaurant.BookingsPausedUntil = DateTime.UtcNow.AddHours(1);
        db.SaveChanges();
        HoldPolicyService svc = NewService(db);

        HoldPolicyResult result = await svc.ValidateAsync(1, 1, DateTime.UtcNow.Date.AddDays(1).AddHours(12), seats: 2);

        Assert.Equal(HoldPolicyStatus.Eligible, result.Status);
    }

    [Fact]
    public async Task ValidateAsync_ReturnsRejected_WhenLocationIsWalkInOnly()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(ValidateAsync_ReturnsRejected_WhenLocationIsWalkInOnly));
        db.Restaurants.Add(new Restaurant
        {
            Id = 1, Name = "T", OpenTime = "00:00", CloseTime = "23:59", Timezone = "UTC",
            WalkInOnly = true
        });
        db.SaveChanges();
        HoldPolicyService svc = NewService(db);

        DateTime testDate = DateTime.UtcNow.Date.AddDays(1).AddHours(12);
        HoldPolicyResult result = await svc.ValidateAsync(1, 1, testDate, seats: 2);

        Assert.Equal(HoldPolicyStatus.Rejected, result.Status);
        Assert.Contains("walk-ins only", result.FailureMessage);
    }

    [Fact]
    public async Task ValidateAsync_ReturnsRejected_WhenDateFallsOnWalkInDay()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(ValidateAsync_ReturnsRejected_WhenDateFallsOnWalkInDay));
        DateTime testDate = DateTime.UtcNow.Date.AddDays(1).AddHours(12);
        int isoDay = (int)testDate.DayOfWeek == 0 ? 7 : (int)testDate.DayOfWeek;

        db.Restaurants.Add(new Restaurant
        {
            Id = 1, Name = "T", OpenTime = "00:00", CloseTime = "23:59", Timezone = "UTC",
            WalkInDays = isoDay.ToString()
        });
        db.SaveChanges();
        HoldPolicyService svc = NewService(db);

        HoldPolicyResult result = await svc.ValidateAsync(1, 1, testDate, seats: 2);

        Assert.Equal(HoldPolicyStatus.Rejected, result.Status);
        Assert.Contains("walk-ins only on the selected day", result.FailureMessage);
    }

    [Fact]
    public async Task ValidateAsync_ReturnsRejected_WhenOutsidePerDayHours()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(ValidateAsync_ReturnsRejected_WhenOutsidePerDayHours));
        db.Restaurants.Add(new Restaurant
        {
            Id = 1, Name = "T", Timezone = "UTC", OpenTime = "09:00", CloseTime = "17:00",
            OpenHoursJson = """{"1":{"open":"12:00","close":"14:00"},"2":{"open":"12:00","close":"14:00"},"3":{"open":"12:00","close":"14:00"},"4":{"open":"12:00","close":"14:00"},"5":{"open":"12:00","close":"14:00"},"6":{"open":"12:00","close":"14:00"},"7":{"open":"12:00","close":"14:00"}}"""
        });
        db.SaveChanges();
        HoldPolicyService svc = NewService(db);

        // 10:00 is inside the uniform 09:00–17:00 but outside the per-day 12:00–14:00
        DateTime testDate = DateTime.UtcNow.Date.AddDays(1).AddHours(10);
        HoldPolicyResult result = await svc.ValidateAsync(1, 1, testDate, seats: 2);

        Assert.Equal(HoldPolicyStatus.Rejected, result.Status);
        Assert.Equal("The restaurant is closed at the requested time.", result.FailureMessage);
    }

    [Fact]
    public async Task ValidateAsync_ReturnsEligible_WithinPerDayHours()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(ValidateAsync_ReturnsEligible_WithinPerDayHours));
        db.Restaurants.Add(new Restaurant
        {
            Id = 1, Name = "T", Timezone = "UTC", OpenTime = "09:00", CloseTime = "17:00",
            OpenHoursJson = """{"1":{"open":"12:00","close":"14:00"},"2":{"open":"12:00","close":"14:00"},"3":{"open":"12:00","close":"14:00"},"4":{"open":"12:00","close":"14:00"},"5":{"open":"12:00","close":"14:00"},"6":{"open":"12:00","close":"14:00"},"7":{"open":"12:00","close":"14:00"}}"""
        });
        db.SaveChanges();
        HoldPolicyService svc = NewService(db);

        DateTime testDate = DateTime.UtcNow.Date.AddDays(1).AddHours(12).AddMinutes(30);
        HoldPolicyResult result = await svc.ValidateAsync(1, 1, testDate, seats: 2);

        Assert.Equal(HoldPolicyStatus.Eligible, result.Status);
        Assert.NotNull(result.Restaurant);
    }

    [Fact]
    public async Task ValidateAsync_ReturnsRejected_WhenDayNotInOpenDays()
    {
        DateTime testDate = DateTime.UtcNow.Date.AddDays(1).AddHours(12);
        int isoDay = (int)testDate.DayOfWeek == 0 ? 7 : (int)testDate.DayOfWeek;
        string otherDay = isoDay == 1 ? "2" : "1";

        using AppDbContext db = TestDbFactory.Create(nameof(ValidateAsync_ReturnsRejected_WhenDayNotInOpenDays));
        db.Restaurants.Add(new Restaurant
        {
            Id = 1, Name = "T", Timezone = "UTC", OpenTime = "00:00", CloseTime = "23:59",
            OpenDays = otherDay
        });
        db.SaveChanges();
        HoldPolicyService svc = NewService(db);

        HoldPolicyResult result = await svc.ValidateAsync(1, 1, testDate, seats: 2);

        Assert.Equal(HoldPolicyStatus.Rejected, result.Status);
    }

    [Fact]
    public async Task ValidateAsync_UsesDefaultHours_WhenStoredTimesAreUnparseable()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(ValidateAsync_UsesDefaultHours_WhenStoredTimesAreUnparseable));
        db.Restaurants.Add(new Restaurant
        {
            Id = 1, Name = "T", Timezone = "UTC", OpenTime = "", CloseTime = ""
        });
        db.SaveChanges();
        HoldPolicyService svc = NewService(db);

        // Falls back to the default 09:00-22:00 window, so noon is within hours.
        DateTime testDate = DateTime.UtcNow.Date.AddDays(1).AddHours(12);
        HoldPolicyResult result = await svc.ValidateAsync(1, 1, testDate, seats: 2);

        Assert.Equal(HoldPolicyStatus.Eligible, result.Status);
    }

    [Fact]
    public async Task ValidateAsync_HandlesOvernightHours_WhenRequestedTimeIsBeforeMidnightClose()
    {
        // Open 18:00, close 02:00 (after midnight) — 23:00 should be within hours.
        using AppDbContext db = TestDbFactory.Create(nameof(ValidateAsync_HandlesOvernightHours_WhenRequestedTimeIsBeforeMidnightClose));
        db.Restaurants.Add(new Restaurant
        {
            Id = 1, Name = "T", Timezone = "UTC", OpenTime = "18:00", CloseTime = "02:00"
        });
        db.SaveChanges();
        HoldPolicyService svc = NewService(db);

        DateTime testDate = DateTime.UtcNow.Date.AddDays(1).AddHours(23);
        HoldPolicyResult result = await svc.ValidateAsync(1, 1, testDate, seats: 2);

        Assert.Equal(HoldPolicyStatus.Eligible, result.Status);
    }

    [Fact]
    public async Task ValidateAsync_ReturnsRejected_OutsideOvernightHoursWindow()
    {
        // Open 18:00, close 02:00 — noon falls outside both segments of the window.
        using AppDbContext db = TestDbFactory.Create(nameof(ValidateAsync_ReturnsRejected_OutsideOvernightHoursWindow));
        db.Restaurants.Add(new Restaurant
        {
            Id = 1, Name = "T", Timezone = "UTC", OpenTime = "18:00", CloseTime = "02:00"
        });
        db.SaveChanges();
        HoldPolicyService svc = NewService(db);

        DateTime testDate = DateTime.UtcNow.Date.AddDays(1).AddHours(12);
        HoldPolicyResult result = await svc.ValidateAsync(1, 1, testDate, seats: 2);

        Assert.Equal(HoldPolicyStatus.Rejected, result.Status);
    }

    [Fact]
    public async Task ValidateAsync_TreatsEqualOpenAndCloseTimes_AsAlwaysOpen()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(ValidateAsync_TreatsEqualOpenAndCloseTimes_AsAlwaysOpen));
        db.Restaurants.Add(new Restaurant
        {
            Id = 1, Name = "T", Timezone = "UTC", OpenTime = "00:00", CloseTime = "00:00"
        });
        db.SaveChanges();
        HoldPolicyService svc = NewService(db);

        DateTime testDate = DateTime.UtcNow.Date.AddDays(1).AddHours(3);
        HoldPolicyResult result = await svc.ValidateAsync(1, 1, testDate, seats: 2);

        Assert.Equal(HoldPolicyStatus.Eligible, result.Status);
    }

    [Fact]
    public async Task ValidateAsync_FallsBackToUtc_WhenTimezoneIsInvalid()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(ValidateAsync_FallsBackToUtc_WhenTimezoneIsInvalid));
        db.Restaurants.Add(new Restaurant
        {
            Id = 1, Name = "T", Timezone = "Not/A/Real/Timezone", OpenTime = "00:00", CloseTime = "23:59"
        });
        db.SaveChanges();
        HoldPolicyService svc = NewService(db);

        // Unspecified-kind date forces the timezone-conversion branch.
        var testDate = DateTime.SpecifyKind(DateTime.UtcNow.Date.AddDays(1).AddHours(12), DateTimeKind.Unspecified);
        HoldPolicyResult result = await svc.ValidateAsync(1, 1, testDate, seats: 2);

        Assert.Equal(HoldPolicyStatus.Eligible, result.Status);
    }

    [Fact]
    public async Task ValidateAsync_ReturnsBooked_WhenTableHasConfirmedBooking()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(ValidateAsync_ReturnsBooked_WhenTableHasConfirmedBooking));
        SeedRestaurant(db);
        var date = DateTime.UtcNow.Date.AddDays(1).AddHours(12);
        db.Bookings.Add(new Booking
        {
            Id = 1, RestaurantId = 1, TableId = 1, SectionId = 1, Date = date, BookingRef = "B1"
        });
        db.SaveChanges();
        HoldPolicyService svc = NewService(db);

        HoldPolicyResult result = await svc.ValidateAsync(1, 1, date, seats: 2);

        Assert.Equal(HoldPolicyStatus.Booked, result.Status);
        Assert.Equal("This table is already booked for that time.", result.FailureMessage);
    }

    [Fact]
    public async Task ValidateAsync_ReturnsBooked_ForAWalkInOnlyTable()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(ValidateAsync_ReturnsBooked_ForAWalkInOnlyTable));
        SeedRestaurant(db);
        db.Sections.Add(new Section { Id = 1, Name = "Main", RestaurantId = 1 });
        db.Tables.Add(new Table { Id = 1, Name = "Door", Seats = 2, SectionId = 1, WalkInOnly = true });
        db.SaveChanges();
        HoldPolicyService svc = NewService(db);

        HoldPolicyResult result = await svc.ValidateAsync(1, 1, DateTime.UtcNow.Date.AddDays(1).AddHours(12), seats: 2);

        Assert.Equal(HoldPolicyStatus.Booked, result.Status);
        Assert.Equal(ErrorCodes.TableWalkInOnly, result.Code);
    }

    [Fact]
    public async Task ValidateAsync_ReturnsRejected_WhenGuestsMayNotChooseTables()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(ValidateAsync_ReturnsRejected_WhenGuestsMayNotChooseTables));
        SeedRestaurant(db);
        db.Restaurants.Find(1)!.GuestsChooseTable = false;
        db.Sections.Add(new Section { Id = 1, Name = "Main", RestaurantId = 1 });
        db.Tables.Add(new Table { Id = 1, Name = "T1", Seats = 2, SectionId = 1 });
        db.SaveChanges();
        HoldPolicyService svc = NewService(db);

        HoldPolicyResult result = await svc.ValidateAsync(1, 1, DateTime.UtcNow.Date.AddDays(1).AddHours(12), seats: 2);

        Assert.Equal(HoldPolicyStatus.Rejected, result.Status);
        Assert.Equal(ErrorCodes.BookingTableChoiceDisabled, result.Code);
    }

    [Fact]
    public async Task ValidateAnyTableAsync_ReturnsEligible_WhenGuestsMayNotChooseTables()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(ValidateAnyTableAsync_ReturnsEligible_WhenGuestsMayNotChooseTables));
        SeedRestaurant(db);
        db.Restaurants.Find(1)!.GuestsChooseTable = false;
        db.SaveChanges();
        HoldPolicyService svc = NewService(db);

        HoldPolicyResult result = await svc.ValidateAnyTableAsync(1, DateTime.UtcNow.Date.AddDays(1).AddHours(12), seats: 2);

        Assert.Equal(HoldPolicyStatus.Eligible, result.Status);
    }

    [Fact]
    public async Task ValidateAsync_PassesRestaurantConfiguredDuration_ToBookingConflictCheck()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(ValidateAsync_PassesRestaurantConfiguredDuration_ToBookingConflictCheck));
        db.Restaurants.Add(new Restaurant
        {
            Id = 1, Name = "T", Timezone = "UTC", OpenTime = "00:00", CloseTime = "23:59",
            DefaultBookingDurationMinutes = 90
        });
        db.SaveChanges();

        var mockBookingRepo = new Mock<IBookingRepository>();
        mockBookingRepo
            .Setup(b => b.IsTableBookedOnDateAsync(It.IsAny<int>(), It.IsAny<DateTime>(), It.IsAny<int>()))
            .ReturnsAsync(false);
        var svc = new HoldPolicyService(new RestaurantRepository(db), mockBookingRepo.Object);

        var testDate = DateTime.UtcNow.Date.AddDays(1).AddHours(12);
        await svc.ValidateAsync(1, 1, testDate, seats: 2);

        mockBookingRepo.Verify(
            b => b.IsTableBookedOnDateAsync(It.IsAny<int>(), It.IsAny<DateTime>(), 90), Times.Once);
    }

    // ── ValidateAnyTableAsync ────────────────────────────────────────────────
    //
    // Mirrors ValidateAsync's restaurant-level policy gates but skips the per-table booking
    // check (the candidate builder handles that). The tests below confirm the restaurant-level
    // gates still fire and that a confirmed booking does NOT block auto-assign upfront.

    [Fact]
    public async Task ValidateAnyTableAsync_ReturnsNotFound_WhenRestaurantMissing()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(ValidateAnyTableAsync_ReturnsNotFound_WhenRestaurantMissing));
        HoldPolicyService svc = NewService(db);

        HoldPolicyResult result = await svc.ValidateAnyTableAsync(999, DateTime.UtcNow.AddDays(1), seats: 2);

        Assert.Equal(HoldPolicyStatus.NotFound, result.Status);
    }

    [Fact]
    public async Task ValidateAnyTableAsync_ReturnsRejected_WhenPastDate()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(ValidateAnyTableAsync_ReturnsRejected_WhenPastDate));
        SeedRestaurant(db);
        HoldPolicyService svc = NewService(db);

        HoldPolicyResult result = await svc.ValidateAnyTableAsync(1, DateTime.UtcNow.AddHours(-1), seats: 2);

        Assert.Equal(HoldPolicyStatus.Rejected, result.Status);
        Assert.Contains("past", result.FailureMessage);
    }

    [Fact]
    public async Task ValidateAnyTableAsync_ReturnsRejected_WhenPaused()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(ValidateAnyTableAsync_ReturnsRejected_WhenPaused));
        db.Restaurants.Add(new Restaurant
        {
            Id = 1, Name = "T", OpenTime = "00:00", CloseTime = "23:59", Timezone = "UTC",
            BookingsPausedUntil = DateTime.UtcNow.AddDays(1)
        });
        db.SaveChanges();
        HoldPolicyService svc = NewService(db);

        HoldPolicyResult result = await svc.ValidateAnyTableAsync(1, DateTime.UtcNow.AddHours(2), seats: 2);

        Assert.Equal(HoldPolicyStatus.Rejected, result.Status);
        Assert.Contains("paused", result.FailureMessage);
    }

    [Fact]
    public async Task ValidateAnyTableAsync_ReturnsEligible_BeyondThePauseWindow()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(ValidateAnyTableAsync_ReturnsEligible_BeyondThePauseWindow));
        db.Restaurants.Add(new Restaurant
        {
            Id = 1, Name = "T", OpenTime = "00:00", CloseTime = "23:59", Timezone = "UTC",
            BookingsPausedUntil = DateTime.UtcNow.AddDays(1)
        });
        db.SaveChanges();
        HoldPolicyService svc = NewService(db);

        HoldPolicyResult result = await svc.ValidateAnyTableAsync(1, DateTime.UtcNow.Date.AddDays(2).AddHours(12), seats: 2);

        Assert.Equal(HoldPolicyStatus.Eligible, result.Status);
    }

    [Fact]
    public async Task ValidateAnyTableAsync_ReturnsEligible_AndSkipsPerTableBookingCheck()
    {
        // Key difference vs ValidateAsync: a confirmed booking on a specific table does NOT
        // block the auto-assign policy gate. The candidate builder will simply exclude that
        // table from the pool; another free table can still win.
        using AppDbContext db = TestDbFactory.Create(nameof(ValidateAnyTableAsync_ReturnsEligible_AndSkipsPerTableBookingCheck));
        SeedRestaurant(db);
        var date = DateTime.UtcNow.Date.AddDays(1).AddHours(12);
        db.Bookings.Add(new Booking
        {
            Id = 1, RestaurantId = 1, TableId = 1, SectionId = 1, Date = date, BookingRef = "B1"
        });
        db.SaveChanges();

        // Use a mock booking repo to assert the per-table check is NOT called for auto-assign.
        var mockBookingRepo = new Mock<IBookingRepository>();
        mockBookingRepo
            .Setup(b => b.IsTableBookedOnDateAsync(It.IsAny<int>(), It.IsAny<DateTime>(), It.IsAny<int>()))
            .ReturnsAsync(true); // would block if called
        var svc = new HoldPolicyService(new RestaurantRepository(db), mockBookingRepo.Object);

        HoldPolicyResult result = await svc.ValidateAnyTableAsync(1, date, seats: 2);

        Assert.Equal(HoldPolicyStatus.Eligible, result.Status);
        Assert.NotNull(result.Restaurant);
        mockBookingRepo.Verify(
            b => b.IsTableBookedOnDateAsync(It.IsAny<int>(), It.IsAny<DateTime>(), It.IsAny<int>()),
            Times.Never);
    }

    [Fact]
    public async Task ValidateAnyTableAsync_ReturnsRejected_WhenClosed()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(ValidateAnyTableAsync_ReturnsRejected_WhenClosed));
        db.Restaurants.Add(new Restaurant
        {
            Id = 1, Name = "T", OpenTime = "17:00", CloseTime = "22:00", Timezone = "UTC"
        });
        db.SaveChanges();
        HoldPolicyService svc = NewService(db);

        // 10:00 UTC is before opening — should be rejected.
        var closedTime = DateTime.UtcNow.Date.AddDays(1).AddHours(10);
        HoldPolicyResult result = await svc.ValidateAnyTableAsync(1, closedTime, seats: 2);

        Assert.Equal(HoldPolicyStatus.Rejected, result.Status);
        Assert.Contains("closed", result.FailureMessage);
    }


    // ── Last booking time ─────────────────────────────────────────────────────

    [Fact]
    public async Task ValidateAsync_ReturnsEligible_AtTheLastBookingTime()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(ValidateAsync_ReturnsEligible_AtTheLastBookingTime));
        db.Restaurants.Add(new Restaurant
        {
            Id = 1, Name = "T", OpenTime = "00:00", CloseTime = "23:59", Timezone = "UTC",
            LastBookingTime = "20:15", BookingSlotIntervalMinutes = 15
        });
        db.SaveChanges();
        HoldPolicyService svc = NewService(db);

        DateTime atCutoff = DateTime.UtcNow.Date.AddDays(1).AddHours(20).AddMinutes(15);
        HoldPolicyResult result = await svc.ValidateAsync(1, 1, atCutoff, seats: 2);

        Assert.Equal(HoldPolicyStatus.Eligible, result.Status);
    }

    [Fact]
    public async Task ValidateAsync_ReturnsRejected_AfterTheLastBookingTime()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(ValidateAsync_ReturnsRejected_AfterTheLastBookingTime));
        db.Restaurants.Add(new Restaurant
        {
            Id = 1, Name = "T", OpenTime = "00:00", CloseTime = "23:59", Timezone = "UTC", LastBookingTime = "20:15"
        });
        db.SaveChanges();
        HoldPolicyService svc = NewService(db);

        DateTime afterCutoff = DateTime.UtcNow.Date.AddDays(1).AddHours(20).AddMinutes(30);
        HoldPolicyResult result = await svc.ValidateAsync(1, 1, afterCutoff, seats: 2);

        Assert.Equal(HoldPolicyStatus.Rejected, result.Status);
        Assert.Equal(ErrorCodes.RestaurantPastLastBooking, result.Code);
        Assert.Equal("The last booking for that service is at 20:15. Please choose an earlier time.", result.FailureMessage);
    }


    // ── Date exceptions (#521) and online booking limits (#522) ───────────────

    private static HoldPolicyService SeedAllDay(AppDbContext db, Action<Restaurant> configure)
    {
        var restaurant = new Restaurant { Id = 1, Name = "T", OpenTime = "00:00", CloseTime = "23:59", Timezone = "UTC" };
        configure(restaurant);
        db.Restaurants.Add(restaurant);
        db.Sections.Add(new Section { Id = 1, Name = "Main", RestaurantId = 1 });
        db.Tables.Add(new Table { Id = 1, Name = "T1", Seats = 4, SectionId = 1 });
        db.SaveChanges();
        return NewService(db);
    }

    [Fact]
    public async Task ValidateAsync_ReturnsRejected_PastTheBookingHorizon()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(ValidateAsync_ReturnsRejected_PastTheBookingHorizon));
        HoldPolicyService svc = SeedAllDay(db, r => r.MaxBookingDaysAhead = 7);

        HoldPolicyResult result = await svc.ValidateAsync(1, 1, DateTime.UtcNow.Date.AddDays(8).AddHours(12), seats: 2);

        Assert.Equal(HoldPolicyStatus.Rejected, result.Status);
        Assert.Equal(ErrorCodes.BookingBeyondHorizon, result.Code);
        Assert.Equal(7, result.Args!["days"]);
    }

    [Fact]
    public async Task ValidateAsync_ReturnsEligible_OnTheLastDayOfTheBookingHorizon()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(ValidateAsync_ReturnsEligible_OnTheLastDayOfTheBookingHorizon));
        HoldPolicyService svc = SeedAllDay(db, r => r.MaxBookingDaysAhead = 7);

        HoldPolicyResult result = await svc.ValidateAsync(1, 1, DateTime.UtcNow.Date.AddDays(7).AddHours(12), seats: 2);

        Assert.Equal(HoldPolicyStatus.Eligible, result.Status);
    }

    [Fact]
    public async Task ValidateAsync_ReturnsRejected_InsideTheMinimumNotice()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(ValidateAsync_ReturnsRejected_InsideTheMinimumNotice));
        HoldPolicyService svc = SeedAllDay(db, r => r.MinBookingNoticeMinutes = 120);

        DateTime nowHour = new DateTime(DateTime.UtcNow.Year, DateTime.UtcNow.Month, DateTime.UtcNow.Day, DateTime.UtcNow.Hour, 0, 0, DateTimeKind.Utc);
        HoldPolicyResult tooSoon = await svc.ValidateAsync(1, 1, DateTime.UtcNow.AddMinutes(30), seats: 2);
        HoldPolicyResult inTime = await svc.ValidateAnyTableAsync(1, nowHour.AddHours(4), seats: 2);

        Assert.Equal(HoldPolicyStatus.Rejected, tooSoon.Status);
        Assert.Equal(ErrorCodes.BookingTooSoon, tooSoon.Code);
        Assert.Equal(HoldPolicyStatus.Eligible, inTime.Status);
    }

    [Fact]
    public async Task ValidateAsync_ReturnsRejected_ForAPartyOverTheOnlineMaximum()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(ValidateAsync_ReturnsRejected_ForAPartyOverTheOnlineMaximum));
        HoldPolicyService svc = SeedAllDay(db, r => r.MaxOnlinePartySize = 3);

        DateTime tomorrowNoon = DateTime.UtcNow.Date.AddDays(1).AddHours(12);
        HoldPolicyResult over = await svc.ValidateAnyTableAsync(1, tomorrowNoon, seats: 4);
        HoldPolicyResult atMax = await svc.ValidateAnyTableAsync(1, tomorrowNoon, seats: 3);

        Assert.Equal(HoldPolicyStatus.Rejected, over.Status);
        Assert.Equal(ErrorCodes.BookingPartyAboveOnlineMax, over.Code);
        Assert.Equal(HoldPolicyStatus.Eligible, atMax.Status);
    }

    [Fact]
    public async Task ValidateAsync_ReturnsRejected_OnAClosedDate()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(ValidateAsync_ReturnsRejected_OnAClosedDate));
        DateTime sitting = DateTime.UtcNow.Date.AddDays(2).AddHours(12);
        HoldPolicyService svc = SeedAllDay(db, r => r.DateExceptionsJson = $$"""[{"date":"{{sitting:yyyy-MM-dd}}","type":"closed"}]""");

        HoldPolicyResult closed = await svc.ValidateAsync(1, 1, sitting, seats: 2);
        HoldPolicyResult dayAfter = await svc.ValidateAsync(1, 1, sitting.AddDays(1), seats: 2);

        Assert.Equal(HoldPolicyStatus.Rejected, closed.Status);
        Assert.Equal(ErrorCodes.RestaurantClosedAtTime, closed.Code);
        Assert.Equal(HoldPolicyStatus.Eligible, dayAfter.Status);
    }

    [Fact]
    public async Task ValidateAsync_ReturnsRejected_OnAWalkInOnlyDate()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(ValidateAsync_ReturnsRejected_OnAWalkInOnlyDate));
        DateTime sitting = DateTime.UtcNow.Date.AddDays(2).AddHours(12);
        HoldPolicyService svc = SeedAllDay(db, r => r.DateExceptionsJson = $$"""[{"date":"{{sitting:yyyy-MM-dd}}","type":"walkInOnly"}]""");

        HoldPolicyResult result = await svc.ValidateAsync(1, 1, sitting, seats: 2);

        Assert.Equal(HoldPolicyStatus.Rejected, result.Status);
        Assert.Equal(ErrorCodes.BookingWalkInOnlyToday, result.Code);
    }

    [Fact]
    public async Task ValidateAsync_ReturnsRejected_OffTheBookingSlotInterval()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(ValidateAsync_ReturnsRejected_OffTheBookingSlotInterval));
        HoldPolicyService svc = SeedAllDay(db, r =>
        {
            r.OpenTime = "11:00";
            r.CloseTime = "22:00";
            r.BookingSlotIntervalMinutes = 60;
        });

        DateTime offInterval = DateTime.UtcNow.Date.AddDays(2).AddHours(12).AddMinutes(30);
        HoldPolicyResult result = await svc.ValidateAsync(1, 1, offInterval, seats: 2);

        Assert.Equal(HoldPolicyStatus.Rejected, result.Status);
        Assert.Equal(ErrorCodes.BookingOffSlotInterval, result.Code);
        Assert.Equal(60, result.Args!["minutes"]);
    }

    [Fact]
    public async Task ValidateAsync_ReturnsEligible_OnTheBookingSlotInterval()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(ValidateAsync_ReturnsEligible_OnTheBookingSlotInterval));
        HoldPolicyService svc = SeedAllDay(db, r =>
        {
            r.OpenTime = "11:00";
            r.CloseTime = "22:00";
            r.BookingSlotIntervalMinutes = 60;
        });

        DateTime onInterval = DateTime.UtcNow.Date.AddDays(2).AddHours(12);
        HoldPolicyResult result = await svc.ValidateAsync(1, 1, onInterval, seats: 2);

        Assert.Equal(HoldPolicyStatus.Eligible, result.Status);
    }
}
