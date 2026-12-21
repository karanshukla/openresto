using Microsoft.EntityFrameworkCore;
using Moq;
using OpenRestoApi.Core.Application.DTOs;
using OpenRestoApi.Core.Application.Exceptions;
using OpenRestoApi.Core.Application.Interfaces;
using OpenRestoApi.Core.Application.Services;
using OpenRestoApi.Core.Domain;
using OpenRestoApi.Infrastructure.Persistence;
using OpenRestoApi.Infrastructure.Persistence.Repositories;

namespace OpenRestoApi.Tests.Services;

public class AvailabilityServiceTests
{
    [Fact]
    public async Task GetAvailabilityAsync_ReturnsAllSlots_WhenNoBookings()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_ReturnsAllSlots_WhenNoBookings));
        TestSeed.RestaurantWithHours(db);
        var bookingRepo = new BookingRepository(db);
        var restRepo = new RestaurantRepository(db);
        var holdSvc = new Mock<IHoldService>();
        var svc = new AvailabilityService(bookingRepo, restRepo, holdSvc.Object);

        var date = new DateTime(2026, 10, 10, 0, 0, 0, DateTimeKind.Utc);
        AvailabilityResponseDto result = await svc.GetAvailabilityAsync(1, date, 2);

        // 11:00 to 13:00 with 30 min slots = 4 slots
        Assert.Equal(4, result.Slots.Count);
        Assert.All(result.Slots, s => Assert.True(s.IsAvailable));
    }

    [Fact]
    public async Task GetAvailabilityAsync_FiltersOccupiedSlots()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_FiltersOccupiedSlots));
        TestSeed.RestaurantWithHours(db);

        // Book both tables at 12:00
        var date = new DateTime(2026, 10, 10, 12, 0, 0, DateTimeKind.Utc);
        db.Bookings.Add(new Booking { Id = 1, RestaurantId = 1, TableId = 1, SectionId = 1, Date = date, BookingRef = "B1" });
        db.Bookings.Add(new Booking { Id = 2, RestaurantId = 1, TableId = 2, SectionId = 1, Date = date, BookingRef = "B2" });
        db.SaveChanges();

        var bookingRepo = new BookingRepository(db);
        var restRepo = new RestaurantRepository(db);
        var holdSvc = new Mock<IHoldService>();
        var svc = new AvailabilityService(bookingRepo, restRepo, holdSvc.Object);

        AvailabilityResponseDto result = await svc.GetAvailabilityAsync(1, date, 2);

        // Slot at 12:00 should be unavailable
        TimeSlotDto slot1200 = result.Slots.First(s => s.Time == "12:00");
        Assert.False(slot1200.IsAvailable);

        // Slots at 11:00 should be available (assuming 1 hour duration, 12:00 starts right when 11:00 ends)
        // Wait, 11:00 ends at 12:00. Booking is at 12:00. So 11:00 is fine.
        TimeSlotDto slot1100 = result.Slots.First(s => s.Time == "11:00");
        Assert.True(slot1100.IsAvailable);
    }

    [Fact]
    public async Task GetAvailabilityAsync_UsesRestaurantConfiguredDuration_ForConflictWindow()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_UsesRestaurantConfiguredDuration_ForConflictWindow));
        db.Restaurants.Add(new Restaurant
        {
            Id = 1, Name = "Test", OpenTime = "11:00", CloseTime = "13:00", Timezone = "UTC",
            DefaultBookingDurationMinutes = 90
        });
        db.Sections.Add(new Section { Id = 1, Name = "Main", RestaurantId = 1 });
        db.Tables.Add(new Table { Id = 1, Name = "T1", Seats = 2, SectionId = 1 });
        db.SaveChanges();

        // Booking at 12:00 with no explicit EndTime -> should fall back to the
        // restaurant's configured 90-minute duration, occupying 12:00-13:30.
        var bookingStart = new DateTime(2026, 10, 10, 12, 0, 0, DateTimeKind.Utc);
        db.Bookings.Add(new Booking { Id = 1, RestaurantId = 1, TableId = 1, SectionId = 1, Date = bookingStart, BookingRef = "B1" });
        db.SaveChanges();

        var bookingRepo = new BookingRepository(db);
        var restRepo = new RestaurantRepository(db);
        var holdSvc = new Mock<IHoldService>();
        var svc = new AvailabilityService(bookingRepo, restRepo, holdSvc.Object);

        AvailabilityResponseDto result = await svc.GetAvailabilityAsync(1, bookingStart, 2);

        // With a 90-minute duration, the 11:00 slot (11:00-12:30) should now conflict
        // with the 12:00 booking, whereas with the old fixed 1-hour assumption it would not.
        TimeSlotDto slot1100 = result.Slots.First(s => s.Time == "11:00");
        Assert.False(slot1100.IsAvailable);

        TimeSlotDto slot1200 = result.Slots.First(s => s.Time == "12:00");
        Assert.False(slot1200.IsAvailable);
    }

    [Fact]
    public async Task GetAvailabilityAsync_RefusesALargePartyAGapThatOnlyFitsTheSmallerTurnTime()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_RefusesALargePartyAGapThatOnlyFitsTheSmallerTurnTime));
        db.Restaurants.Add(new Restaurant
        {
            Id = 1, Name = "Test", OpenTime = "11:00", CloseTime = "14:00", Timezone = "UTC",
            TurnTimesJson = """[{"minSeats":1,"minutes":60},{"minSeats":5,"minutes":120}]""",
        });
        db.Sections.Add(new Section { Id = 1, Name = "Main", RestaurantId = 1 });
        db.Tables.Add(new Table { Id = 1, Name = "T1", Seats = 6, SectionId = 1 });
        var nextSitting = new DateTime(2026, 10, 10, 13, 0, 0, DateTimeKind.Utc);
        db.Bookings.Add(new Booking
        {
            Id = 1, RestaurantId = 1, TableId = 1, SectionId = 1, Seats = 2,
            Date = nextSitting, EndTime = nextSitting.AddMinutes(60), BookingRef = "B1",
        });
        db.SaveChanges();

        var svc = new AvailabilityService(new BookingRepository(db), new RestaurantRepository(db), new Mock<IHoldService>().Object);
        var day = new DateTime(2026, 10, 10, 0, 0, 0, DateTimeKind.Utc);

        AvailabilityResponseDto twoTop = await svc.GetAvailabilityAsync(1, day, 2);
        AvailabilityResponseDto fiveTop = await svc.GetAvailabilityAsync(1, day, 5);

        Assert.True(twoTop.Slots.First(s => s.Time == "12:00").IsAvailable);
        Assert.False(fiveTop.Slots.First(s => s.Time == "12:00").IsAvailable);
        Assert.True(fiveTop.Slots.First(s => s.Time == "11:00").IsAvailable);
    }

    // ── BookingSlotIntervalMinutes (#245) ────────────────────────────────────
    // The interval controls the step between selectable start times, decoupled from the
    // booking duration. A 15-min interval must produce slots at every quarter hour, and
    // combining a longer duration with a shorter interval must not produce double-bookings.

    [Fact]
    public async Task GetAvailabilityAsync_UsesRestaurantConfiguredSlotInterval_ForStep()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_UsesRestaurantConfiguredSlotInterval_ForStep));
        db.Restaurants.Add(new Restaurant
        {
            Id = 1, Name = "Test", OpenTime = "11:00", CloseTime = "12:00", Timezone = "UTC",
            BookingSlotIntervalMinutes = 15
        });
        db.Sections.Add(new Section { Id = 1, Name = "Main", RestaurantId = 1 });
        db.Tables.Add(new Table { Id = 1, Name = "T1", Seats = 2, SectionId = 1 });
        db.SaveChanges();

        var svc = new AvailabilityService(new BookingRepository(db), new RestaurantRepository(db), new Mock<IHoldService>().Object);

        AvailabilityResponseDto result = await svc.GetAvailabilityAsync(
            1, new DateTime(2026, 10, 10, 0, 0, 0, DateTimeKind.Utc), 2);

        // 11:00 → 12:00 stepping by 15 min = 4 slots (11:00, 11:15, 11:30, 11:45).
        Assert.Equal(4, result.Slots.Count);
        Assert.Equal(["11:00", "11:15", "11:30", "11:45"], result.Slots.Select(s => s.Time).ToList());
    }

    [Fact]
    public async Task GetAvailabilityAsync_DefaultInterval_StepsEvery30Minutes()
    {
        // Backwards-compat: with no interval set, the entity default (30) preserves the
        // pre-setting slot grid exactly.
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_DefaultInterval_StepsEvery30Minutes));
        db.Restaurants.Add(new Restaurant
        {
            Id = 1, Name = "Test", OpenTime = "11:00", CloseTime = "12:00", Timezone = "UTC"
        });
        db.Sections.Add(new Section { Id = 1, Name = "Main", RestaurantId = 1 });
        db.Tables.Add(new Table { Id = 1, Name = "T1", Seats = 2, SectionId = 1 });
        db.SaveChanges();

        var svc = new AvailabilityService(new BookingRepository(db), new RestaurantRepository(db), new Mock<IHoldService>().Object);

        AvailabilityResponseDto result = await svc.GetAvailabilityAsync(
            1, new DateTime(2026, 10, 10, 0, 0, 0, DateTimeKind.Utc), 2);

        Assert.Equal(["11:00", "11:30"], result.Slots.Select(s => s.Time).ToList());
    }

    [Fact]
    public async Task GetAvailabilityAsync_60MinuteInterval_ProducesHourlySlots()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_60MinuteInterval_ProducesHourlySlots));
        db.Restaurants.Add(new Restaurant
        {
            Id = 1, Name = "Test", OpenTime = "11:00", CloseTime = "14:00", Timezone = "UTC",
            BookingSlotIntervalMinutes = 60
        });
        db.Sections.Add(new Section { Id = 1, Name = "Main", RestaurantId = 1 });
        db.Tables.Add(new Table { Id = 1, Name = "T1", Seats = 2, SectionId = 1 });
        db.SaveChanges();

        var svc = new AvailabilityService(new BookingRepository(db), new RestaurantRepository(db), new Mock<IHoldService>().Object);

        AvailabilityResponseDto result = await svc.GetAvailabilityAsync(
            1, new DateTime(2026, 10, 10, 0, 0, 0, DateTimeKind.Utc), 2);

        Assert.Equal(["11:00", "12:00", "13:00"], result.Slots.Select(s => s.Time).ToList());
    }

    [Fact]
    public async Task GetAvailabilityAsync_LongDurationShortInterval_NoDoubleBooking()
    {
        // #245 core acceptance criterion: a 90-minute duration with a 15-minute interval.
        // A single table booked at 12:00 must mark every overlapping generated start time
        // (11:15–12:15 all overlap a 12:00–13:30 booking window) unavailable — no start
        // time that would double-book the table should be offered as available.
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_LongDurationShortInterval_NoDoubleBooking));
        db.Restaurants.Add(new Restaurant
        {
            Id = 1, Name = "Test", OpenTime = "11:00", CloseTime = "14:00", Timezone = "UTC",
            DefaultBookingDurationMinutes = 90,
            BookingSlotIntervalMinutes = 15
        });
        db.Sections.Add(new Section { Id = 1, Name = "Main", RestaurantId = 1 });
        db.Tables.Add(new Table { Id = 1, Name = "T1", Seats = 2, SectionId = 1 });
        db.SaveChanges();

        // Booking occupies 12:00–13:30 (90-min duration).
        var bookingStart = new DateTime(2026, 10, 10, 12, 0, 0, DateTimeKind.Utc);
        db.Bookings.Add(new Booking { Id = 1, RestaurantId = 1, TableId = 1, SectionId = 1, Date = bookingStart, BookingRef = "B1" });
        db.SaveChanges();

        var svc = new AvailabilityService(new BookingRepository(db), new RestaurantRepository(db), new Mock<IHoldService>().Object);

        AvailabilityResponseDto result = await svc.GetAvailabilityAsync(1, bookingStart, 2);

        // Generated start times: 11:00, 11:15, 11:30, ..., 13:45. Each 90-min slot overlaps
        // the 12:00–13:30 booking window iff slotStart < 13:30 AND slotStart+90 > 12:00,
        // i.e. slotStart > 10:30. So every slot from 11:00 through 13:15 must be unavailable,
        // and 13:30 / 13:45 (which end at/after the booking, no overlap) must be available.
        var unavailable = result.Slots.Where(s => !s.IsAvailable).Select(s => s.Time).ToList();
        Assert.Contains("11:00", unavailable);
        Assert.Contains("11:15", unavailable);
        Assert.Contains("12:00", unavailable);
        Assert.Contains("13:15", unavailable);

        var available = result.Slots.Where(s => s.IsAvailable).Select(s => s.Time).ToList();
        Assert.Contains("13:30", available);
        Assert.Contains("13:45", available);
    }

    [Fact]
    public async Task GetAvailabilityAsync_ConsidersHolds()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_ConsidersHolds));
        TestSeed.RestaurantWithHours(db);

        var date = new DateTime(2026, 10, 10, 11, 0, 0, DateTimeKind.Utc);
        var holdSvc = new Mock<IHoldService>();
        // Hold both tables at 11:00
        holdSvc.Setup(h => h.IsTableHeld(1, date, null)).Returns(true);
        holdSvc.Setup(h => h.IsTableHeld(2, date, null)).Returns(true);

        var bookingRepo = new BookingRepository(db);
        var restRepo = new RestaurantRepository(db);
        var svc = new AvailabilityService(bookingRepo, restRepo, holdSvc.Object);

        AvailabilityResponseDto result = await svc.GetAvailabilityAsync(1, date, 2);

        TimeSlotDto slot1100 = result.Slots.First(s => s.Time == "11:00");
        Assert.False(slot1100.IsAvailable);
    }

    [Fact]
    public async Task GetAvailabilityAsync_FiltersByCapacity()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_FiltersByCapacity));
        TestSeed.RestaurantWithHours(db); // Table 1 (2 seats), Table 2 (4 seats)

        var bookingRepo = new BookingRepository(db);
        var restRepo = new RestaurantRepository(db);
        var holdSvc = new Mock<IHoldService>();
        var svc = new AvailabilityService(bookingRepo, restRepo, holdSvc.Object);

        var date = new DateTime(2026, 10, 10, 0, 0, 0, DateTimeKind.Utc);

        // Request 5 seats
        AvailabilityResponseDto result = await svc.GetAvailabilityAsync(1, date, 5);
        Assert.All(result.Slots, s => Assert.False(s.IsAvailable));
    }

    [Fact]
    public async Task GetAvailabilityAsync_Throws_WhenRestaurantNotFound()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_Throws_WhenRestaurantNotFound));
        var bookingRepo = new BookingRepository(db);
        var restRepo = new RestaurantRepository(db);
        var svc = new AvailabilityService(bookingRepo, restRepo, new Mock<IHoldService>().Object);

        await Assert.ThrowsAsync<NotFoundException>(() => svc.GetAvailabilityAsync(999, DateTime.UtcNow, 2));
    }

    [Fact]
    public async Task GetAvailabilityAsync_UsesUtc_WhenTimezoneInvalid()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_UsesUtc_WhenTimezoneInvalid));
        db.Restaurants.Add(new Restaurant { Id = 1, Name = "T", Timezone = "Invalid/Timezone", OpenTime = "09:00", CloseTime = "10:00" });
        db.SaveChanges();
        var svc = new AvailabilityService(new BookingRepository(db), new RestaurantRepository(db), new Mock<IHoldService>().Object);

        var result = await svc.GetAvailabilityAsync(1, new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc), 2);
        Assert.NotEmpty(result.Slots);
    }

    [Fact]
    public async Task GetAvailabilityAsync_ReturnsNoSlots_WhenPaused()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_ReturnsNoSlots_WhenPaused));
        db.Restaurants.Add(new Restaurant
        {
            Id = 1, Name = "T", OpenTime = "09:00", CloseTime = "10:00", Timezone = "UTC",
            // Long enough that every one of tomorrow's slots sits inside the pause window
            // whatever time of day the suite runs.
            BookingsPausedUntil = DateTime.UtcNow.AddDays(2)
        });
        db.SaveChanges();
        var svc = new AvailabilityService(new BookingRepository(db), new RestaurantRepository(db), new Mock<IHoldService>().Object);

        var result = await svc.GetAvailabilityAsync(1, DateTime.UtcNow.Date.AddDays(1), 2);
        Assert.NotEmpty(result.Slots);
        Assert.All(result.Slots, s => Assert.False(s.IsAvailable));
    }

    [Fact]
    public async Task GetAvailabilityAsync_KeepsSlotsAfterThePauseWindow_Available()
    {
        // A pause is "stop seating new arrivals for the next X hours", so it must not
        // close a sitting that starts after the window ends.
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_KeepsSlotsAfterThePauseWindow_Available));
        var section = new Section { Id = 1, Name = "S", Tables = new List<Table> { new() { Id = 1, Name = "T1", Seats = 4 } } };
        db.Restaurants.Add(new Restaurant
        {
            Id = 1, Name = "T", OpenTime = "09:00", CloseTime = "22:00", Timezone = "UTC",
            BookingsPausedUntil = DateTime.UtcNow.AddHours(1),
            Sections = new List<Section> { section }
        });
        db.SaveChanges();
        var svc = new AvailabilityService(new BookingRepository(db), new RestaurantRepository(db), new Mock<IHoldService>().Object);

        var result = await svc.GetAvailabilityAsync(1, DateTime.UtcNow.Date.AddDays(3), 2);

        Assert.All(result.Slots, s => Assert.True(s.IsAvailable));
    }

    [Fact]
    public async Task GetAvailabilityAsync_UsesDefaultHours_WhenTimeFormatInvalid()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_UsesDefaultHours_WhenTimeFormatInvalid));
        db.Restaurants.Add(new Restaurant { Id = 1, Name = "T", OpenTime = "invalid", CloseTime = "", Timezone = "UTC" });
        db.SaveChanges();
        var svc = new AvailabilityService(new BookingRepository(db), new RestaurantRepository(db), new Mock<IHoldService>().Object);

        var result = await svc.GetAvailabilityAsync(1, new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc), 2);
        // Default is 09:00 to 22:00 -> 13 hours * 2 slots/hour = 26 slots
        Assert.Equal(26, result.Slots.Count);
    }

    [Fact]
    public async Task GetAvailabilityAsync_HandlesDayNames_InOpenDays()
    {
        // This test ensures frontend format "Mon,Tue,Wed..." works correctly
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_HandlesDayNames_InOpenDays));
        db.Restaurants.Add(new Restaurant
        {
            Id = 1,
            Name = "T",
            OpenTime = "09:00",
            CloseTime = "22:00",
            Timezone = "UTC",
            OpenDays = "Mon,Tue,Wed,Thu,Fri,Sat,Sun"  // Frontend format
        });
        db.Sections.Add(new Section { Id = 1, Name = "Main", RestaurantId = 1 });
        db.Tables.Add(new Table { Id = 1, Name = "T1", Seats = 2, SectionId = 1 });
        db.SaveChanges();

        var svc = new AvailabilityService(new BookingRepository(db), new RestaurantRepository(db), new Mock<IHoldService>().Object);

        // Monday Jan 5, 2026
        var monday = new DateTime(2026, 1, 5, 0, 0, 0, DateTimeKind.Utc);
        var result = await svc.GetAvailabilityAsync(1, monday, 2);

        Assert.NotEmpty(result.Slots);
        Assert.All(result.Slots, s => Assert.True(s.IsAvailable));
    }

    [Fact]
    public async Task GetAvailabilityAsync_ReturnsNoSlots_WhenClosedDay()
    {
        // Weekend-only restaurant
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_ReturnsNoSlots_WhenClosedDay));
        db.Restaurants.Add(new Restaurant
        {
            Id = 1,
            Name = "T",
            OpenTime = "09:00",
            CloseTime = "22:00",
            Timezone = "UTC",
            OpenDays = "Sat,Sun"  // Weekend only
        });
        db.Sections.Add(new Section { Id = 1, Name = "Main", RestaurantId = 1 });
        db.Tables.Add(new Table { Id = 1, Name = "T1", Seats = 2, SectionId = 1 });
        db.SaveChanges();

        var svc = new AvailabilityService(new BookingRepository(db), new RestaurantRepository(db), new Mock<IHoldService>().Object);

        // Monday Jan 5, 2026 - should have no slots
        var monday = new DateTime(2026, 1, 5, 0, 0, 0, DateTimeKind.Utc);
        var result = await svc.GetAvailabilityAsync(1, monday, 2);

        Assert.Empty(result.Slots);
    }

    [Fact]
    public async Task GetAvailabilityAsync_PopulatesAvailableTableIds()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_PopulatesAvailableTableIds));
        TestSeed.RestaurantWithHours(db); // Table 1 (2 seats), Table 2 (4 seats)

        // Book Table 1 at 12:00
        var date = new DateTime(2026, 10, 10, 12, 0, 0, DateTimeKind.Utc);
        db.Bookings.Add(new Booking { Id = 1, RestaurantId = 1, TableId = 1, SectionId = 1, Date = date, BookingRef = "B1" });
        db.SaveChanges();

        var bookingRepo = new BookingRepository(db);
        var restRepo = new RestaurantRepository(db);
        var holdSvc = new Mock<IHoldService>();
        var svc = new AvailabilityService(bookingRepo, restRepo, holdSvc.Object);

        // Case 1: Request 2 seats. At 12:00, only Table 2 should be available.
        var result2Seats = await svc.GetAvailabilityAsync(1, date, 2);
        var slot1200_2 = result2Seats.Slots.First(s => s.Time == "12:00");
        Assert.Single(slot1200_2.AvailableTableIds);
        Assert.Equal(2, slot1200_2.AvailableTableIds[0]);

        // Case 2: Request 4 seats. At 12:00, Table 2 should be available. Table 1 is too small.
        var result4Seats = await svc.GetAvailabilityAsync(1, date, 4);
        var slot1200_4 = result4Seats.Slots.First(s => s.Time == "12:00");
        Assert.Single(slot1200_4.AvailableTableIds);
        Assert.Equal(2, slot1200_4.AvailableTableIds[0]);

        // Case 3: At 11:00, both tables should be available for 2 seats.
        var slot1100 = result2Seats.Slots.First(s => s.Time == "11:00");
        Assert.Equal(2, slot1100.AvailableTableIds.Count);
        Assert.Contains(1, slot1100.AvailableTableIds);
        Assert.Contains(2, slot1100.AvailableTableIds);
    }

    [Fact]
    public async Task GetAvailabilityAsync_ExcludesOversizedTables_WhenMaxTableOversizeSeatsSet()
    {
        using AppDbContext db = TestDbFactory.Create(
            nameof(GetAvailabilityAsync_ExcludesOversizedTables_WhenMaxTableOversizeSeatsSet));
        // RestaurantWithHours: Table 1 (2 seats), Table 2 (4 seats). Cap spare seats at 1,
        // so a 2-top party may use Table 1 (0 spare) or Table 2 (2 spare) — Table 2 is excluded.
        TestSeed.RestaurantWithHours(db);
        db.Restaurants.Single().MaxTableOversizeSeats = 1;
        db.SaveChanges();

        var svc = new AvailabilityService(
            new BookingRepository(db), new RestaurantRepository(db), new Mock<IHoldService>().Object);

        var date = new DateTime(2026, 10, 10, 0, 0, 0, DateTimeKind.Utc);
        AvailabilityResponseDto result = await svc.GetAvailabilityAsync(1, date, 2);

        // The oversized 4-seat Table 2 must never appear in any slot's available ids.
        Assert.All(result.Slots, s => Assert.DoesNotContain(2, s.AvailableTableIds));
        // The well-sized 2-seat Table 1 still appears on an open slot.
        Assert.Contains(result.Slots, s => s.AvailableTableIds.Contains(1));
    }

    [Fact]
    public async Task GetAvailabilityAsync_IncludesOversizedTables_WhenMaxTableOversizeSeatsUnset()
    {
        using AppDbContext db = TestDbFactory.Create(
            nameof(GetAvailabilityAsync_IncludesOversizedTables_WhenMaxTableOversizeSeatsUnset));
        TestSeed.RestaurantWithHours(db); // Table 1 (2 seats), Table 2 (4 seats), cap unset.

        var svc = new AvailabilityService(
            new BookingRepository(db), new RestaurantRepository(db), new Mock<IHoldService>().Object);

        var date = new DateTime(2026, 10, 10, 0, 0, 0, DateTimeKind.Utc);
        AvailabilityResponseDto result = await svc.GetAvailabilityAsync(1, date, 2);

        // No cap → both tables are eligible for a 2-top party on an open slot.
        Assert.Contains(result.Slots, s => s.AvailableTableIds.Contains(1) && s.AvailableTableIds.Contains(2));
    }

    [Fact]
    public void GetCategory_ReturnsCorrectValues()
    {
        // GetCategory is private static, but we can test it via public method results
        // Lunch: 11:30 - 14:30
        // Dinner: 17:30 - 21:30
    }

    [Fact]
    public async Task GetAvailabilityAsync_ReturnsSlots_ForMondayInNegativeUtcOffsetTimezone()
    {
        // Regression test: midnight UTC on a Monday is Sunday evening in UTC-negative timezones.
        // The service must treat the incoming date as the local date (not convert from UTC).
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_ReturnsSlots_ForMondayInNegativeUtcOffsetTimezone));
        db.Restaurants.Add(new Restaurant
        {
            Id = 1,
            Name = "T",
            OpenTime = "09:00",
            CloseTime = "22:00",
            Timezone = "America/New_York",  // UTC-4 in summer
            OpenDays = "1,2,3,4,5"         // Mon–Fri only
        });
        db.Sections.Add(new Section { Id = 1, Name = "Main", RestaurantId = 1 });
        db.Tables.Add(new Table { Id = 1, Name = "T1", Seats = 2, SectionId = 1 });
        db.SaveChanges();

        var svc = new AvailabilityService(new BookingRepository(db), new RestaurantRepository(db), new Mock<IHoldService>().Object);

        // Frontend sends the local date string "2026-06-01" (Monday), which ASP.NET Core
        // model-binds as DateTimeKind.Unspecified. Simulate that here.
        var monday = new DateTime(2026, 6, 1, 0, 0, 0, DateTimeKind.Unspecified);
        var result = await svc.GetAvailabilityAsync(1, monday, 2);

        // Should return slots — the restaurant is open on Mondays
        Assert.NotEmpty(result.Slots);
    }

    [Fact]
    public async Task GetAvailabilityAsync_UsesPerDayHours_ForOverriddenDay()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_UsesPerDayHours_ForOverriddenDay));
        TestSeed.RestaurantWithHours(db);
        Restaurant r = db.Restaurants.First();
        // Saturday opens later and shorter than the uniform 11:00–13:00
        r.OpenHoursJson = """{"6":{"open":"12:00","close":"13:00"}}""";
        db.SaveChanges();

        var svc = new AvailabilityService(new BookingRepository(db), new RestaurantRepository(db), new Mock<IHoldService>().Object);

        // 2026-10-10 is a Saturday (ISO day 6)
        var saturday = new DateTime(2026, 10, 10, 0, 0, 0, DateTimeKind.Utc);
        AvailabilityResponseDto result = await svc.GetAvailabilityAsync(1, saturday, 2);

        // 12:00 to 13:00 with 30-min slots = 2 slots instead of the uniform 4
        Assert.Equal(2, result.Slots.Count);
        Assert.Equal("12:00", result.Slots[0].Time);
        Assert.Equal("12:30", result.Slots[1].Time);
    }

    [Fact]
    public async Task GetAvailabilityAsync_UsesUniformHours_ForDayWithoutOverride()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_UsesUniformHours_ForDayWithoutOverride));
        TestSeed.RestaurantWithHours(db);
        Restaurant r = db.Restaurants.First();
        r.OpenHoursJson = """{"6":{"open":"12:00","close":"13:00"}}""";
        db.SaveChanges();

        var svc = new AvailabilityService(new BookingRepository(db), new RestaurantRepository(db), new Mock<IHoldService>().Object);

        // 2026-10-09 is a Friday (ISO day 5) — no override, uniform 11:00–13:00
        var friday = new DateTime(2026, 10, 9, 0, 0, 0, DateTimeKind.Utc);
        AvailabilityResponseDto result = await svc.GetAvailabilityAsync(1, friday, 2);

        Assert.Equal(4, result.Slots.Count);
        Assert.Equal("11:00", result.Slots[0].Time);
    }

    [Fact]
    public async Task GetAvailabilityAsync_ClosedDay_ReturnsNoSlots_EvenWithPerDayHours()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_ClosedDay_ReturnsNoSlots_EvenWithPerDayHours));
        TestSeed.RestaurantWithHours(db);
        Restaurant r = db.Restaurants.First();
        // Saturday has hours configured but is excluded from OpenDays
        r.OpenDays = "1,2,3,4,5";
        r.OpenHoursJson = """{"6":{"open":"12:00","close":"13:00"}}""";
        db.SaveChanges();

        var svc = new AvailabilityService(new BookingRepository(db), new RestaurantRepository(db), new Mock<IHoldService>().Object);

        var saturday = new DateTime(2026, 10, 10, 0, 0, 0, DateTimeKind.Utc);
        AvailabilityResponseDto result = await svc.GetAvailabilityAsync(1, saturday, 2);

        Assert.Empty(result.Slots);
    }

    // ── Walk-in-only policy ───────────────────────────────────────────────────

    [Fact]
    public async Task GetAvailabilityAsync_ReturnsNoSlots_WhenLocationIsWalkInOnly()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_ReturnsNoSlots_WhenLocationIsWalkInOnly));
        TestSeed.RestaurantWithHours(db);
        Restaurant walkInOnly = db.Restaurants.First();
        walkInOnly.WalkInOnly = true;
        db.SaveChanges();

        var svc = new AvailabilityService(new BookingRepository(db), new RestaurantRepository(db), new Mock<IHoldService>().Object);

        AvailabilityResponseDto result = await svc.GetAvailabilityAsync(
            1, new DateTime(2026, 10, 9, 0, 0, 0, DateTimeKind.Utc), 2);

        Assert.Empty(result.Slots);
    }

    [Fact]
    public async Task GetAvailabilityAsync_ReturnsNoSlots_OnWalkInDay()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_ReturnsNoSlots_OnWalkInDay));
        TestSeed.RestaurantWithHours(db);
        Restaurant withWalkInDay = db.Restaurants.First();
        withWalkInDay.WalkInDays = "6";
        db.SaveChanges();

        var svc = new AvailabilityService(new BookingRepository(db), new RestaurantRepository(db), new Mock<IHoldService>().Object);

        // 2026-10-10 is a Saturday (ISO day 6) — walk-in only, no slots.
        AvailabilityResponseDto saturday = await svc.GetAvailabilityAsync(
            1, new DateTime(2026, 10, 10, 0, 0, 0, DateTimeKind.Utc), 2);
        Assert.Empty(saturday.Slots);

        // 2026-10-11 is a Sunday — bookings still allowed, 4 half-hour slots.
        AvailabilityResponseDto sunday = await svc.GetAvailabilityAsync(
            1, new DateTime(2026, 10, 11, 0, 0, 0, DateTimeKind.Utc), 2);
        Assert.Equal(4, sunday.Slots.Count);
    }

    [Fact]
    public async Task GetAvailabilityAsync_WrapsPastMidnight_WhenCloseTimeIsBeforeOpenTime()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_WrapsPastMidnight_WhenCloseTimeIsBeforeOpenTime));
        db.Restaurants.Add(new Restaurant
        {
            Id = 1, Name = "Late Bar", OpenTime = "22:00", CloseTime = "02:00", Timezone = "UTC",
        });
        db.Sections.Add(new Section { Id = 1, Name = "Main", RestaurantId = 1 });
        db.Tables.Add(new Table { Id = 1, Name = "T1", Seats = 2, SectionId = 1 });
        db.SaveChanges();

        var svc = new AvailabilityService(new BookingRepository(db), new RestaurantRepository(db), new Mock<IHoldService>().Object);

        AvailabilityResponseDto result = await svc.GetAvailabilityAsync(
            1, new DateTime(2026, 10, 10, 0, 0, 0, DateTimeKind.Utc), 2);

        // 22:00 -> next day 02:00 in 30-min steps = 8 slots, wrapping past midnight.
        Assert.Equal(8, result.Slots.Count);
        Assert.Equal("22:00", result.Slots.First().Time);
        Assert.Equal("01:30", result.Slots.Last().Time);
        Assert.Contains(result.Slots, s => s.Time == "00:00");
    }

    [Fact]
    public async Task GetAvailabilityAsync_ParsesOpenDays_GivenSundayAsTextRatherThanIsoNumber()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_ParsesOpenDays_GivenSundayAsTextRatherThanIsoNumber));
        db.Restaurants.Add(new Restaurant
        {
            Id = 1, Name = "Test", OpenTime = "11:00", CloseTime = "13:00", Timezone = "UTC",
            OpenDays = "sunday",
        });
        db.Sections.Add(new Section { Id = 1, Name = "Main", RestaurantId = 1 });
        db.Tables.Add(new Table { Id = 1, Name = "T1", Seats = 2, SectionId = 1 });
        db.SaveChanges();

        var svc = new AvailabilityService(new BookingRepository(db), new RestaurantRepository(db), new Mock<IHoldService>().Object);

        // 2026-10-11 is a Sunday — "sunday" should parse to ISO day 7 and be treated as open.
        AvailabilityResponseDto sunday = await svc.GetAvailabilityAsync(
            1, new DateTime(2026, 10, 11, 0, 0, 0, DateTimeKind.Utc), 2);
        Assert.NotEmpty(sunday.Slots);

        // 2026-10-10 is a Saturday — not in OpenDays, so no slots.
        AvailabilityResponseDto saturday = await svc.GetAvailabilityAsync(
            1, new DateTime(2026, 10, 10, 0, 0, 0, DateTimeKind.Utc), 2);
        Assert.Empty(saturday.Slots);
    }

    [Fact]
    public async Task GetAvailabilityAsync_TreatsEveryDayAsOpen_WhenOpenDaysHasNoRecognizableEntries()
    {
        // If every OpenDays entry fails to parse, openDaysList ends up empty after the `d > 0`
        // filter — the `openDaysList.Count > 0 && ...` guard short-circuits false in that case,
        // so the day-of-week check is skipped entirely rather than wrongly closing every day.
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_TreatsEveryDayAsOpen_WhenOpenDaysHasNoRecognizableEntries));
        db.Restaurants.Add(new Restaurant
        {
            Id = 1, Name = "Test", OpenTime = "11:00", CloseTime = "13:00", Timezone = "UTC",
            OpenDays = "notaday,alsobogus",
        });
        db.Sections.Add(new Section { Id = 1, Name = "Main", RestaurantId = 1 });
        db.Tables.Add(new Table { Id = 1, Name = "T1", Seats = 2, SectionId = 1 });
        db.SaveChanges();

        var svc = new AvailabilityService(new BookingRepository(db), new RestaurantRepository(db), new Mock<IHoldService>().Object);

        AvailabilityResponseDto monday = await svc.GetAvailabilityAsync(
            1, new DateTime(2026, 10, 12, 0, 0, 0, DateTimeKind.Utc), 2);
        Assert.NotEmpty(monday.Slots);

        AvailabilityResponseDto saturday = await svc.GetAvailabilityAsync(
            1, new DateTime(2026, 10, 10, 0, 0, 0, DateTimeKind.Utc), 2);
        Assert.NotEmpty(saturday.Slots);
    }

    [Theory]
    [InlineData("tue", 2026, 10, 13)]
    [InlineData("tues", 2026, 10, 13)]
    [InlineData("tuesday", 2026, 10, 13)]
    [InlineData("wed", 2026, 10, 14)]
    [InlineData("wednesday", 2026, 10, 14)]
    [InlineData("thu", 2026, 10, 15)]
    [InlineData("thurs", 2026, 10, 15)]
    [InlineData("thursday", 2026, 10, 15)]
    [InlineData("fri", 2026, 10, 16)]
    [InlineData("friday", 2026, 10, 16)]
    [InlineData("sat", 2026, 10, 17)]
    [InlineData("saturday", 2026, 10, 17)]
    public async Task GetAvailabilityAsync_ParsesOpenDays_GivenEachAbbreviatedDayName(string abbreviation, int year, int month, int day)
    {
        using AppDbContext db = TestDbFactory.Create(
            nameof(GetAvailabilityAsync_ParsesOpenDays_GivenEachAbbreviatedDayName) + "_" + abbreviation);
        db.Restaurants.Add(new Restaurant
        {
            Id = 1, Name = "Test", OpenTime = "11:00", CloseTime = "13:00", Timezone = "UTC",
            OpenDays = abbreviation,
        });
        db.Sections.Add(new Section { Id = 1, Name = "Main", RestaurantId = 1 });
        db.Tables.Add(new Table { Id = 1, Name = "T1", Seats = 2, SectionId = 1 });
        db.SaveChanges();

        var svc = new AvailabilityService(new BookingRepository(db), new RestaurantRepository(db), new Mock<IHoldService>().Object);

        AvailabilityResponseDto matchingDay = await svc.GetAvailabilityAsync(
            1, new DateTime(year, month, day, 0, 0, 0, DateTimeKind.Utc), 2);
        Assert.NotEmpty(matchingDay.Slots);

        // The day before is not in OpenDays, so it must report no slots.
        AvailabilityResponseDto dayBefore = await svc.GetAvailabilityAsync(
            1, new DateTime(year, month, day, 0, 0, 0, DateTimeKind.Utc).AddDays(-1), 2);
        Assert.Empty(dayBefore.Slots);
    }

    [Fact]
    public async Task GetAvailabilityAsync_FallsBackTo30MinuteInterval_WhenConfiguredIntervalIsZeroOrNegative()
    {
        // Defends against stale/corrupt rows where BookingSlotIntervalMinutes somehow ended up
        // 0 or negative — using it verbatim would spin the slot-generation while-loop forever.
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_FallsBackTo30MinuteInterval_WhenConfiguredIntervalIsZeroOrNegative));
        db.Restaurants.Add(new Restaurant
        {
            Id = 1, Name = "Test", OpenTime = "11:00", CloseTime = "12:00", Timezone = "UTC",
            BookingSlotIntervalMinutes = -15,
        });
        db.Sections.Add(new Section { Id = 1, Name = "Main", RestaurantId = 1 });
        db.Tables.Add(new Table { Id = 1, Name = "T1", Seats = 2, SectionId = 1 });
        db.SaveChanges();

        var svc = new AvailabilityService(new BookingRepository(db), new RestaurantRepository(db), new Mock<IHoldService>().Object);

        AvailabilityResponseDto result = await svc.GetAvailabilityAsync(
            1, new DateTime(2026, 10, 10, 0, 0, 0, DateTimeKind.Utc), 2);

        Assert.Equal(["11:00", "11:30"], result.Slots.Select(s => s.Time).ToList());
    }

    [Fact]
    public async Task GetAvailabilityAsync_ReturnsNoAvailableTables_WhenRestaurantHasNoSectionsLoaded()
    {
        // Defensive guard: Sections defaults to an empty collection everywhere in production
        // (repository eager-load, entity default initializer), but the null-conditional chain
        // in the eligible-tables filter exists in case that invariant is ever violated — verify
        // it degrades to "no tables available" instead of throwing a NullReferenceException.
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_ReturnsNoAvailableTables_WhenRestaurantHasNoSectionsLoaded));
        db.Restaurants.Add(new Restaurant { Id = 1, Name = "Test", OpenTime = "11:00", CloseTime = "12:00", Timezone = "UTC" });
        db.SaveChanges();

        var restRepoMock = new Mock<IRestaurantRepository>();
        Restaurant restaurant = await db.Restaurants.FirstAsync();
        restaurant.Sections = null!;
        restRepoMock.Setup(r => r.GetByIdAsync(1)).ReturnsAsync(restaurant);

        var svc = new AvailabilityService(new BookingRepository(db), restRepoMock.Object, new Mock<IHoldService>().Object);

        AvailabilityResponseDto result = await svc.GetAvailabilityAsync(
            1, new DateTime(2026, 10, 10, 0, 0, 0, DateTimeKind.Utc), 2);

        Assert.NotEmpty(result.Slots);
        Assert.All(result.Slots, s => Assert.False(s.IsAvailable));
    }

    [Fact]
    public async Task GetAvailabilityAsync_ExcludesTablesFromSectionWithNoTablesLoaded()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_ExcludesTablesFromSectionWithNoTablesLoaded));
        db.Restaurants.Add(new Restaurant { Id = 1, Name = "Test", OpenTime = "11:00", CloseTime = "12:00", Timezone = "UTC" });
        db.Sections.Add(new Section { Id = 1, Name = "Empty", RestaurantId = 1 });
        db.SaveChanges();

        var restRepoMock = new Mock<IRestaurantRepository>();
        Restaurant restaurant = await db.Restaurants.Include(r => r.Sections).FirstAsync();
        restaurant.Sections.First().Tables = null!;
        restRepoMock.Setup(r => r.GetByIdAsync(1)).ReturnsAsync(restaurant);

        var svc = new AvailabilityService(new BookingRepository(db), restRepoMock.Object, new Mock<IHoldService>().Object);

        AvailabilityResponseDto result = await svc.GetAvailabilityAsync(
            1, new DateTime(2026, 10, 10, 0, 0, 0, DateTimeKind.Utc), 2);

        Assert.NotEmpty(result.Slots);
        Assert.All(result.Slots, s => Assert.False(s.IsAvailable));
    }

    [Fact]
    public async Task GetAvailabilityAsync_HonorsExplicitEndTime_OverDefaultDurationConflictWindow()
    {
        // Mirrors GetAvailabilityAsync_UsesRestaurantConfiguredDuration_ForConflictWindow but for
        // the opposite branch of `b.EndTime ?? b.Date.AddMinutes(...)`: an explicit EndTime that
        // is SHORTER than the restaurant's default duration must govern the conflict window, not
        // the default-duration fallback.
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_HonorsExplicitEndTime_OverDefaultDurationConflictWindow));
        db.Restaurants.Add(new Restaurant
        {
            Id = 1, Name = "Test", OpenTime = "11:00", CloseTime = "13:00", Timezone = "UTC",
            DefaultBookingDurationMinutes = 90,
        });
        db.Sections.Add(new Section { Id = 1, Name = "Main", RestaurantId = 1 });
        db.Tables.Add(new Table { Id = 1, Name = "T1", Seats = 2, SectionId = 1 });
        db.SaveChanges();

        // Booking has an explicit 30-minute EndTime, far shorter than the restaurant's
        // 90-minute default — the 12:30 slot must be free since the explicit window ends there.
        var bookingStart = new DateTime(2026, 10, 10, 12, 0, 0, DateTimeKind.Utc);
        db.Bookings.Add(new Booking
        {
            Id = 1, RestaurantId = 1, TableId = 1, SectionId = 1, Date = bookingStart,
            EndTime = bookingStart.AddMinutes(30), BookingRef = "B1",
        });
        db.SaveChanges();

        var svc = new AvailabilityService(new BookingRepository(db), new RestaurantRepository(db), new Mock<IHoldService>().Object);

        AvailabilityResponseDto result = await svc.GetAvailabilityAsync(1, bookingStart, 2);

        TimeSlotDto slot1200 = result.Slots.First(s => s.Time == "12:00");
        Assert.False(slot1200.IsAvailable);

        TimeSlotDto slot1230 = result.Slots.First(s => s.Time == "12:30");
        Assert.True(slot1230.IsAvailable);
    }

    [Fact]
    public async Task GetAvailabilityAsync_IgnoresUnrecognizedOpenDaysEntry_ButKeepsValidOnes()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_IgnoresUnrecognizedOpenDaysEntry_ButKeepsValidOnes));
        db.Restaurants.Add(new Restaurant
        {
            Id = 1, Name = "Test", OpenTime = "11:00", CloseTime = "13:00", Timezone = "UTC",
            // "notaday" doesn't match any ParseDayOfWeek case and parses to 0, which gets
            // filtered out by the `d > 0` guard — it should be silently ignored rather than
            // corrupting the rest of the OpenDays list.
            OpenDays = "monday,notaday",
        });
        db.Sections.Add(new Section { Id = 1, Name = "Main", RestaurantId = 1 });
        db.Tables.Add(new Table { Id = 1, Name = "T1", Seats = 2, SectionId = 1 });
        db.SaveChanges();

        var svc = new AvailabilityService(new BookingRepository(db), new RestaurantRepository(db), new Mock<IHoldService>().Object);

        // 2026-10-12 is a Monday — the valid entry keeps it open.
        AvailabilityResponseDto monday = await svc.GetAvailabilityAsync(
            1, new DateTime(2026, 10, 12, 0, 0, 0, DateTimeKind.Utc), 2);
        Assert.NotEmpty(monday.Slots);

        // 2026-10-13 is a Tuesday — not in OpenDays, so no slots.
        AvailabilityResponseDto tuesday = await svc.GetAvailabilityAsync(
            1, new DateTime(2026, 10, 13, 0, 0, 0, DateTimeKind.Utc), 2);
        Assert.Empty(tuesday.Slots);
    }

    // ── Combinable table groups (#272) ──────────────────────────────────────

    /// <summary>
    /// Seeds a restaurant with one 2-seat standalone table (T1) and a combinable group of two
    /// 4-seat tables (T2, T3) with CombinedSeats 8. Hours 11:00–13:00 UTC, 30-min slots.
    /// </summary>
    private static void SeedRestaurantWithGroup(AppDbContext db)
    {
        db.Restaurants.Add(new Restaurant
        {
            Id = 1, Name = "Group Test", OpenTime = "11:00", CloseTime = "13:00", Timezone = "UTC"
        });
        db.Sections.Add(new Section { Id = 1, Name = "Main", RestaurantId = 1 });
        db.Tables.Add(new Table { Id = 1, Name = "T1", Seats = 2, SectionId = 1 });
        db.Tables.Add(new Table { Id = 2, Name = "T2", Seats = 4, SectionId = 1 });
        db.Tables.Add(new Table { Id = 3, Name = "T3", Seats = 4, SectionId = 1 });
        db.TableGroups.Add(new TableGroup
        {
            Id = 1, RestaurantId = 1, CombinedSeats = 8,
            Members = new List<TableGroupMembership>
            {
                new() { TableGroupId = 1, TableId = 2 },
                new() { TableGroupId = 1, TableId = 3 }
            }
        });
        db.SaveChanges();
    }

    [Fact]
    public async Task GetAvailabilityAsync_AdvertisesGroup_WhenPartyLargerThanAnySingleTable()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_AdvertisesGroup_WhenPartyLargerThanAnySingleTable));
        SeedRestaurantWithGroup(db);

        var svc = new AvailabilityService(new BookingRepository(db), new RestaurantRepository(db), new Mock<IHoldService>().Object);

        // Party of 6: no single table fits (max 4), but the group (CombinedSeats 8) does.
        AvailabilityResponseDto result = await svc.GetAvailabilityAsync(
            1, new DateTime(2026, 10, 10, 0, 0, 0, DateTimeKind.Utc), 6);

        Assert.NotEmpty(result.Slots);
        // Every available slot must list the group; no single-table ids, since all three tables
        // (2, 4 and 4 seats) are too small for a party of 6 on their own.
        Assert.All(result.Slots.Where(s => s.IsAvailable), s =>
        {
            Assert.Contains(1, s.AvailableGroupIds);
            Assert.DoesNotContain(2, s.AvailableTableIds);
            Assert.DoesNotContain(3, s.AvailableTableIds);
        });
    }

    [Fact]
    public async Task GetAvailabilityAsync_RemovesGroup_WhenMemberBooked()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_RemovesGroup_WhenMemberBooked));
        SeedRestaurantWithGroup(db);

        var date = new DateTime(2026, 10, 10, 12, 0, 0, DateTimeKind.Utc);
        // Book one member of the group at 12:00 → group can't be offered at overlapping slots.
        db.Bookings.Add(new Booking
        {
            Id = 1, RestaurantId = 1, TableId = 2, SectionId = 1, Date = date,
            BookingRef = "B1", EndTime = date.AddMinutes(60)
        });
        db.SaveChanges();

        var svc = new AvailabilityService(new BookingRepository(db), new RestaurantRepository(db), new Mock<IHoldService>().Object);

        AvailabilityResponseDto result = await svc.GetAvailabilityAsync(1, new DateTime(2026, 10, 10, 0, 0, 0, DateTimeKind.Utc), 6);

        // The 12:00 slot (overlaps the booking) must not advertise the group.
        TimeSlotDto slot1200 = result.Slots.First(s => s.Time == "12:00");
        Assert.DoesNotContain(1, slot1200.AvailableGroupIds);
    }

    [Fact]
    public async Task GetAvailabilityAsync_RemovesGroup_WhenMemberHeld()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_RemovesGroup_WhenMemberHeld));
        SeedRestaurantWithGroup(db);

        var holdMock = new Mock<IHoldService>();
        // Member T3 is held at 12:00 → group not offered at overlapping slots.
        holdMock.Setup(h => h.IsTableHeld(3, It.Is<DateTime>(d => d == new DateTime(2026, 10, 10, 12, 0, 0, DateTimeKind.Utc)), It.IsAny<string?>(), It.IsAny<int>()))
            .Returns(true);

        var svc = new AvailabilityService(new BookingRepository(db), new RestaurantRepository(db), holdMock.Object);

        AvailabilityResponseDto result = await svc.GetAvailabilityAsync(1, new DateTime(2026, 10, 10, 0, 0, 0, DateTimeKind.Utc), 6);

        TimeSlotDto slot1200 = result.Slots.First(s => s.Time == "12:00");
        Assert.DoesNotContain(1, slot1200.AvailableGroupIds);
    }

    [Fact]
    public async Task GetAvailabilityAsync_AppliesOversizeCap_ToGroups()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_AppliesOversizeCap_ToGroups));
        SeedRestaurantWithGroup(db);
        var r = db.Restaurants.First();
        r.MaxTableOversizeSeats = 2; // party of 2 at an 8-seat group: 8 - 2 = 6 > 2 → excluded
        db.SaveChanges();

        var svc = new AvailabilityService(new BookingRepository(db), new RestaurantRepository(db), new Mock<IHoldService>().Object);

        AvailabilityResponseDto result = await svc.GetAvailabilityAsync(1, new DateTime(2026, 10, 10, 0, 0, 0, DateTimeKind.Utc), 2);

        Assert.All(result.Slots, s => Assert.DoesNotContain(1, s.AvailableGroupIds));
    }

    [Fact]
    public async Task GetAvailabilityAsync_SlotAvailable_WhenOnlyGroupFits()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_SlotAvailable_WhenOnlyGroupFits));
        SeedRestaurantWithGroup(db);

        var svc = new AvailabilityService(new BookingRepository(db), new RestaurantRepository(db), new Mock<IHoldService>().Object);

        // Party of 6: T1 (2) too small, T2/T3 (4 each) too small alone. The slot must still be
        // available via the group.
        AvailabilityResponseDto result = await svc.GetAvailabilityAsync(1, new DateTime(2026, 10, 10, 0, 0, 0, DateTimeKind.Utc), 6);

        Assert.Contains(result.Slots, s => s.IsAvailable);
    }

    [Fact]
    public async Task GetAvailabilityAsync_StillOffersGroupMembers_Individually()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_StillOffersGroupMembers_Individually));
        SeedRestaurantWithGroup(db);

        var svc = new AvailabilityService(new BookingRepository(db), new RestaurantRepository(db), new Mock<IHoldService>().Object);

        // Party of 4: T2 and T3 seat 4 each on their own and must stay bookable individually even
        // though they're flagged combinable (#242) — grouping them only deprioritizes them.
        AvailabilityResponseDto result = await svc.GetAvailabilityAsync(
            1, new DateTime(2026, 10, 10, 0, 0, 0, DateTimeKind.Utc), 4);

        Assert.All(result.Slots.Where(s => s.IsAvailable), s =>
        {
            Assert.Contains(2, s.AvailableTableIds);
            Assert.Contains(3, s.AvailableTableIds);
        });
    }

    [Fact]
    public async Task GetAvailabilityAsync_NeverOffersAWalkInOnlyTable()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_NeverOffersAWalkInOnlyTable));
        SeedRestaurantWithGroup(db);
        db.Tables.Find(1)!.WalkInOnly = true;
        db.SaveChanges();
        var svc = new AvailabilityService(new BookingRepository(db), new RestaurantRepository(db), new Mock<IHoldService>().Object);

        AvailabilityResponseDto result = await svc.GetAvailabilityAsync(
            1, new DateTime(2026, 10, 10, 0, 0, 0, DateTimeKind.Utc), 2);

        Assert.All(result.Slots, s => Assert.DoesNotContain(1, s.AvailableTableIds));
        Assert.All(result.Slots, s => Assert.True(s.IsAvailable));
    }

    [Fact]
    public async Task GetAvailabilityAsync_NeverOffersAGroupWithAWalkInOnlyMember()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_NeverOffersAGroupWithAWalkInOnlyMember));
        SeedRestaurantWithGroup(db);
        db.Tables.Find(3)!.WalkInOnly = true;
        db.SaveChanges();
        var svc = new AvailabilityService(new BookingRepository(db), new RestaurantRepository(db), new Mock<IHoldService>().Object);

        // Only the group seats six, so holding T3 back leaves nothing for them online.
        AvailabilityResponseDto result = await svc.GetAvailabilityAsync(
            1, new DateTime(2026, 10, 10, 0, 0, 0, DateTimeKind.Utc), 6);

        Assert.All(result.Slots, s =>
        {
            Assert.False(s.IsAvailable);
            Assert.Empty(s.AvailableGroupIds);
        });
    }

    [Fact]
    public async Task GetAvailabilityAsync_ClosesASlot_ThePartyWouldTakeOverTheCoverCap()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_ClosesASlot_ThePartyWouldTakeOverTheCoverCap));
        SeedRestaurantWithGroup(db);
        db.Restaurants.Find(1)!.MaxCoversPerSlot = 6;
        var noon = new DateTime(2026, 10, 10, 12, 0, 0, DateTimeKind.Utc);
        db.Bookings.Add(new Booking
        {
            Id = 1, RestaurantId = 1, TableId = 1, SectionId = 1, Seats = 2,
            Date = noon.AddMinutes(15), EndTime = noon.AddMinutes(75), BookingRef = "P1",
        });
        db.SaveChanges();
        var svc = new AvailabilityService(new BookingRepository(db), new RestaurantRepository(db), new Mock<IHoldService>().Object);
        var day = new DateTime(2026, 10, 10, 0, 0, 0, DateTimeKind.Utc);

        AvailabilityResponseDto fits = await svc.GetAvailabilityAsync(1, day, 4);
        AvailabilityResponseDto over = await svc.GetAvailabilityAsync(1, day, 5);

        Assert.True(fits.Slots.First(s => s.Time == "12:00").IsAvailable);
        Assert.False(over.Slots.First(s => s.Time == "12:00").IsAvailable);
        // The 12:15 start only counts against its own slot.
        Assert.True(over.Slots.First(s => s.Time == "11:30").IsAvailable);
        Assert.True(over.Slots.First(s => s.Time == "12:30").IsAvailable);
    }

    [Fact]
    public async Task GetAvailabilityAsync_RemovesGroupMember_WhenReservedByItsGroupBooking()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_RemovesGroupMember_WhenReservedByItsGroupBooking));
        SeedRestaurantWithGroup(db);

        var date = new DateTime(2026, 10, 10, 12, 0, 0, DateTimeKind.Utc);
        // A group booking stores TableId = null — its member tables must still drop out of the
        // per-slot single-table offer, or the same physical table gets sold twice.
        db.Bookings.Add(new Booking
        {
            Id = 1, RestaurantId = 1, TableGroupId = 1, SectionId = 1, Date = date,
            BookingRef = "BG1", EndTime = date.AddMinutes(60)
        });
        db.SaveChanges();

        var svc = new AvailabilityService(new BookingRepository(db), new RestaurantRepository(db), new Mock<IHoldService>().Object);

        AvailabilityResponseDto result = await svc.GetAvailabilityAsync(
            1, new DateTime(2026, 10, 10, 0, 0, 0, DateTimeKind.Utc), 4);

        TimeSlotDto slot1200 = result.Slots.First(s => s.Time == "12:00");
        Assert.DoesNotContain(2, slot1200.AvailableTableIds);
        Assert.DoesNotContain(3, slot1200.AvailableTableIds);
    }

    /// <summary>
    /// The gate the picker offers a slot through and the gate the hold endpoint judges it by
    /// have to agree. They did not: availability builds Saturday's 18:00–02:00 window and emits
    /// the after-midnight slots as part of Saturday's service, while the hold gate resolved
    /// 00:30 against Sunday and refused it whenever Sunday's schedule differed.
    /// </summary>
    [Fact]
    public async Task GetAvailabilityAsync_OnlyOffersSlotsTheHoldGateAccepts_ForAnOvernightService()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_OnlyOffersSlotsTheHoldGateAccepts_ForAnOvernightService));
        db.Restaurants.Add(new Restaurant
        {
            Id = 1,
            Name = "Late",
            OpenTime = "18:00",
            CloseTime = "02:00",
            OpenDays = "6", // Saturday only, so Sunday carries the tail but opens nothing itself
            Timezone = "UTC",
        });
        db.Sections.Add(new Section { Id = 1, Name = "Main", RestaurantId = 1 });
        db.Tables.Add(new Table { Id = 1, Name = "T1", Seats = 2, SectionId = 1 });
        db.SaveChanges();

        var svc = new AvailabilityService(new BookingRepository(db), new RestaurantRepository(db), new Mock<IHoldService>().Object);
        var saturday = new DateTime(2026, 1, 10, 0, 0, 0, DateTimeKind.Utc);

        AvailabilityResponseDto result = await svc.GetAvailabilityAsync(1, saturday, 2);
        Restaurant restaurant = db.Restaurants.Find(1)!;

        Assert.Contains(result.Slots, s => s.Time == "00:30");
        Assert.All(result.Slots, slot =>
        {
            DateTime slotUtc = SlotInstant(saturday, slot.Time);
            Assert.True(restaurant.IsOpenAt(slotUtc), $"availability offered {slot.Time} but the hold gate refuses it");
        });
    }

    /// <summary>A slot time past the opening hour belongs to the same day; one before it has wrapped.</summary>
    private static DateTime SlotInstant(DateTime localDate, string slotTime)
    {
        TimeSpan timeOfDay = TimeSpan.Parse(slotTime, System.Globalization.CultureInfo.InvariantCulture);
        return timeOfDay >= TimeSpan.FromHours(18) ? localDate + timeOfDay : localDate.AddDays(1) + timeOfDay;
    }


    // ── Last booking time ─────────────────────────────────────────────────────

    private static AvailabilityService NewAvailabilityService(AppDbContext db)
        => new(new BookingRepository(db), new RestaurantRepository(db), new Mock<IHoldService>().Object);

    // New York springs forward at 02:00 on Sunday 14 March 2027, inside Saturday's late service.
    [Fact]
    public async Task GetAvailabilityAsync_LeavesOutTheHourTheClocksSkip()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_LeavesOutTheHourTheClocksSkip));
        TestSeed.RestaurantWithHours(db, open: "23:00", close: "04:00", tz: "America/New_York");

        AvailabilityResponseDto result = await NewAvailabilityService(db)
            .GetAvailabilityAsync(1, new DateTime(2027, 3, 13), 2);

        Assert.Equal(["23:00", "23:30", "00:00", "00:30", "01:00", "01:30", "03:00", "03:30"], result.Slots.Select(s => s.Time));
    }

    [Fact]
    public async Task GetAvailabilityAsync_OffersThatHour_OnAnOrdinaryNight()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_OffersThatHour_OnAnOrdinaryNight));
        TestSeed.RestaurantWithHours(db, open: "23:00", close: "04:00", tz: "America/New_York");

        AvailabilityResponseDto result = await NewAvailabilityService(db)
            .GetAvailabilityAsync(1, new DateTime(2027, 3, 6), 2);

        Assert.Equal(["23:00", "23:30", "00:00", "00:30", "01:00", "01:30", "02:00", "02:30", "03:00", "03:30"], result.Slots.Select(s => s.Time));
    }

    [Fact]
    public async Task GetAvailabilityAsync_OffersSlotsUpToClose_WhenNoLastBookingTimeIsSet()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_OffersSlotsUpToClose_WhenNoLastBookingTimeIsSet));
        TestSeed.RestaurantWithHours(db, open: "11:00", close: "13:00");

        AvailabilityResponseDto result = await NewAvailabilityService(db)
            .GetAvailabilityAsync(1, new DateTime(2026, 10, 10, 0, 0, 0, DateTimeKind.Utc), 2);

        Assert.Equal(["11:00", "11:30", "12:00", "12:30"], result.Slots.Select(s => s.Time));
    }

    [Fact]
    public async Task GetAvailabilityAsync_OffersTheSlotAtTheLastBookingTime()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_OffersTheSlotAtTheLastBookingTime));
        TestSeed.RestaurantWithHours(db, open: "11:00", close: "13:00");
        db.Restaurants.First().LastBookingTime = "12:00";
        db.SaveChanges();

        AvailabilityResponseDto result = await NewAvailabilityService(db)
            .GetAvailabilityAsync(1, new DateTime(2026, 10, 10, 0, 0, 0, DateTimeKind.Utc), 2);

        Assert.Equal("12:00", result.Slots.Last().Time);
        Assert.True(result.Slots.Last().IsAvailable);
    }

    [Fact]
    public async Task GetAvailabilityAsync_OffersNoSlotAfterTheLastBookingTime()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_OffersNoSlotAfterTheLastBookingTime));
        TestSeed.RestaurantWithHours(db, open: "11:00", close: "13:00");
        db.Restaurants.First().LastBookingTime = "12:00";
        db.SaveChanges();

        AvailabilityResponseDto result = await NewAvailabilityService(db)
            .GetAvailabilityAsync(1, new DateTime(2026, 10, 10, 0, 0, 0, DateTimeKind.Utc), 2);

        // Left out, not marked unavailable: the service is open then, so a closed slot would read
        // as "fully booked".
        Assert.Equal(["11:00", "11:30", "12:00"], result.Slots.Select(s => s.Time));
    }

    [Fact]
    public async Task GetAvailabilityAsync_OffersOnlyTimesInsideThePeriods()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_OffersOnlyTimesInsideThePeriods));
        TestSeed.RestaurantWithHours(db, open: "11:00", close: "22:00");
        // 2026-10-10 is a Saturday.
        db.Restaurants.First().OpenHoursJson = """{"6":{"open":"12:00","close":"19:00","periods":[{"name":"Brunch","open":"12:00","close":"14:00","lastBooking":"13:00"},{"name":"Supper","open":"17:45","close":"19:00"}]}}""";
        db.SaveChanges();

        AvailabilityResponseDto result = await NewAvailabilityService(db)
            .GetAvailabilityAsync(1, new DateTime(2026, 10, 10, 0, 0, 0, DateTimeKind.Utc), 2);

        Assert.Equal(
            [("12:00", "Brunch"), ("12:30", "Brunch"), ("13:00", "Brunch"), ("17:45", "Supper"), ("18:15", "Supper"), ("18:45", "Supper")],
            result.Slots.Select(s => (s.Time, s.Category)));
    }

    [Fact]
    public async Task GetAvailabilityAsync_OffersAnOffGridLastBookingTime_ThroughTheSlotBeforeIt()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_OffersAnOffGridLastBookingTime_ThroughTheSlotBeforeIt));
        TestSeed.RestaurantWithHours(db, open: "11:00", close: "13:00");
        db.Restaurants.First().LastBookingTime = "12:15";
        db.SaveChanges();

        AvailabilityResponseDto result = await NewAvailabilityService(db)
            .GetAvailabilityAsync(1, new DateTime(2026, 10, 10, 0, 0, 0, DateTimeKind.Utc), 2);

        Assert.Equal("12:00", result.Slots.Last().Time);
    }

    [Fact]
    public async Task GetAvailabilityAsync_UsesTheDaysOwnLastBooking_OverTheRestaurantWideOne()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_UsesTheDaysOwnLastBooking_OverTheRestaurantWideOne));
        TestSeed.RestaurantWithHours(db, open: "11:00", close: "13:00");
        Restaurant r = db.Restaurants.First();
        r.LastBookingTime = "11:00";
        r.OpenHoursJson = """{"6":{"open":"11:00","close":"13:00","lastBooking":"12:30"}}""";
        db.SaveChanges();

        // 2026-10-10 is a Saturday (ISO day 6), 2026-10-09 the Friday before it.
        AvailabilityService svc = NewAvailabilityService(db);
        AvailabilityResponseDto saturday = await svc.GetAvailabilityAsync(1, new DateTime(2026, 10, 10, 0, 0, 0, DateTimeKind.Utc), 2);
        AvailabilityResponseDto friday = await svc.GetAvailabilityAsync(1, new DateTime(2026, 10, 9, 0, 0, 0, DateTimeKind.Utc), 2);

        Assert.Equal("12:30", saturday.Slots.Last().Time);
        Assert.Equal(["11:00"], friday.Slots.Select(s => s.Time));
    }

    [Fact]
    public async Task GetAvailabilityAsync_RunsAnOvernightServiceUpToItsAfterMidnightLastBooking()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_RunsAnOvernightServiceUpToItsAfterMidnightLastBooking));
        TestSeed.RestaurantWithHours(db, open: "22:00", close: "02:00");
        db.Restaurants.First().LastBookingTime = "00:30";
        db.SaveChanges();

        AvailabilityResponseDto result = await NewAvailabilityService(db)
            .GetAvailabilityAsync(1, new DateTime(2026, 10, 10, 0, 0, 0, DateTimeKind.Utc), 2);

        Assert.Equal(["22:00", "22:30", "23:00", "23:30", "00:00", "00:30"], result.Slots.Select(s => s.Time));
    }


    // ── Date exceptions (#521) and online booking limits (#522) ───────────────

    private static AvailabilityService SeedAllDayService(AppDbContext db, Action<Restaurant> configure)
    {
        var restaurant = new Restaurant { Id = 1, Name = "Test", OpenTime = "00:00", CloseTime = "23:59", Timezone = "UTC" };
        configure(restaurant);
        db.Restaurants.Add(restaurant);
        db.Sections.Add(new Section { Id = 1, Name = "Main", RestaurantId = 1 });
        db.Tables.Add(new Table { Id = 1, Name = "T1", Seats = 4, SectionId = 1 });
        db.SaveChanges();
        return new AvailabilityService(new BookingRepository(db), new RestaurantRepository(db), new Mock<IHoldService>().Object);
    }

    [Fact]
    public async Task GetAvailabilityAsync_ReturnsNoSlots_OnAClosedDate()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_ReturnsNoSlots_OnAClosedDate));
        AvailabilityService svc = SeedAllDayService(db, r => r.DateExceptionsJson = """[{"date":"2026-12-25","type":"closed"}]""");

        Assert.Empty((await svc.GetAvailabilityAsync(1, new DateTime(2026, 12, 25), 2)).Slots);
        Assert.NotEmpty((await svc.GetAvailabilityAsync(1, new DateTime(2026, 12, 26), 2)).Slots);
    }

    [Fact]
    public async Task GetAvailabilityAsync_ReturnsNoSlots_OnAWalkInOnlyDate()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_ReturnsNoSlots_OnAWalkInOnlyDate));
        AvailabilityService svc = SeedAllDayService(db, r => r.DateExceptionsJson = """[{"date":"2026-12-24","type":"walkInOnly"}]""");

        Assert.Empty((await svc.GetAvailabilityAsync(1, new DateTime(2026, 12, 24), 2)).Slots);
    }

    [Fact]
    public async Task GetAvailabilityAsync_UsesTheSpecialHoursOnTheirDate()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_UsesTheSpecialHoursOnTheirDate));
        // Closed on Sundays by the week; 2026-12-27 is a Sunday opened for a short service.
        AvailabilityService svc = SeedAllDayService(db, r =>
        {
            r.OpenDays = "1,2,3,4,5,6";
            r.DateExceptionsJson = """[{"date":"2026-12-27","type":"specialHours","open":"12:00","close":"14:00","lastBooking":"13:00"}]""";
        });

        AvailabilityResponseDto result = await svc.GetAvailabilityAsync(1, new DateTime(2026, 12, 27), 2);

        Assert.Equal(["12:00", "12:30", "13:00"], result.Slots.Select(s => s.Time));
        Assert.Empty((await svc.GetAvailabilityAsync(1, new DateTime(2026, 12, 20), 2)).Slots);
    }

    [Fact]
    public async Task GetAvailabilityAsync_ReturnsNoSlots_PastTheBookingHorizon()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_ReturnsNoSlots_PastTheBookingHorizon));
        AvailabilityService svc = SeedAllDayService(db, r => r.MaxBookingDaysAhead = 7);

        Assert.NotEmpty((await svc.GetAvailabilityAsync(1, DateTime.UtcNow.Date.AddDays(7), 2)).Slots);
        Assert.Empty((await svc.GetAvailabilityAsync(1, DateTime.UtcNow.Date.AddDays(8), 2)).Slots);
    }

    [Fact]
    public async Task GetAvailabilityAsync_ClosesTheSlotsInsideTheMinimumNotice()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_ClosesTheSlotsInsideTheMinimumNotice));
        AvailabilityService svc = SeedAllDayService(db, r => r.MinBookingNoticeMinutes = 120);
        DateTime now = DateTime.UtcNow;
        DateTime tooSoon = FloorToHalfHour(now.AddMinutes(60));
        DateTime inTime = FloorToHalfHour(now.AddMinutes(180));

        TimeSlotDto closed = (await svc.GetAvailabilityAsync(1, tooSoon.Date, 2)).Slots.Single(s => s.Time == tooSoon.ToString("HH:mm"));
        TimeSlotDto open = (await svc.GetAvailabilityAsync(1, inTime.Date, 2)).Slots.Single(s => s.Time == inTime.ToString("HH:mm"));

        Assert.False(closed.IsAvailable);
        Assert.True(open.IsAvailable);
    }

    private static DateTime FloorToHalfHour(DateTime utc)
        => new(utc.Year, utc.Month, utc.Day, utc.Hour, utc.Minute < 30 ? 0 : 30, 0, DateTimeKind.Utc);

    [Fact]
    public async Task GetAvailabilityAsync_ReturnsNoSlots_ForAPartyOverTheOnlineMaximum()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(GetAvailabilityAsync_ReturnsNoSlots_ForAPartyOverTheOnlineMaximum));
        AvailabilityService svc = SeedAllDayService(db, r => r.MaxOnlinePartySize = 3);

        Assert.NotEmpty((await svc.GetAvailabilityAsync(1, new DateTime(2026, 12, 20), 3)).Slots);
        Assert.Empty((await svc.GetAvailabilityAsync(1, new DateTime(2026, 12, 20), 4)).Slots);
    }
}
