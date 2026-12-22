using Microsoft.EntityFrameworkCore;
using Moq;
using OpenRestoApi.Core.Application.DTOs;
using OpenRestoApi.Core.Application.Interfaces;
using OpenRestoApi.Core.Application.Services;
using OpenRestoApi.Core.Domain;
using OpenRestoApi.Infrastructure.Persistence.Repositories;

namespace OpenRestoApi.Tests.Services;

public partial class AdminServiceTests
{
    private readonly Mock<IPluginEventPublisher> _plugins = new();

    private AdminService CreateServiceWithPlugins() => new(
        new BookingRepository(_db),
        new BookingFilterRepository(_db),
        new RestaurantRepository(_db),
        new SectionRepository(_db),
        new TableRepository(_db),
        _holdServiceMock.Object,
        _emailServiceMock.Object,
        pluginEvents: _plugins.Object);

    private async Task<Booking> AddSittingAsync(int id, int startsIn, int endsIn, int tableId = 1, int restaurantId = 1)
    {
        DateTime now = DateTime.UtcNow;
        var booking = new Booking
        {
            Id = id,
            RestaurantId = restaurantId,
            SectionId = restaurantId,
            TableId = tableId,
            Date = now.AddMinutes(startsIn),
            EndTime = now.AddMinutes(endsIn),
            BookingRef = $"B{id}",
        };
        _db.Bookings.Add(booking);
        await _db.SaveChangesAsync();
        return booking;
    }

    private static UndoExtendRestaurantRequest UndoOf(ExtendRestaurantResponse extended, int minutes) => new()
    {
        Minutes = minutes,
        Bookings = extended.ExtendedBookings
            .Select(b => new ExtendedSittingDto { Id = b.Id, EndTime = b.EndTime!.Value })
            .ToList(),
    };

    [Fact]
    public async Task ExtendAllActiveBookingsAsync_NamesTheTablesThatRunIntoTheirNextBooking()
    {
        SeedBase(1);
        _db.Tables.Add(new Table { Id = 2, Name = "T2", Seats = 4, SectionId = 1 });
        await AddSittingAsync(1, startsIn: -30, endsIn: 30);
        await AddSittingAsync(2, startsIn: -30, endsIn: 30, tableId: 2);
        Booking next = await AddSittingAsync(3, startsIn: 45, endsIn: 105);

        ExtendRestaurantResponse result = (await CreateService().ExtendAllActiveBookingsAsync(1, 30))!;

        SittingOverrunDto overrun = Assert.Single(result.Overruns);
        Assert.Equal((1, "T1", 3), (overrun.BookingId, overrun.TableName, overrun.NextBookingId));
        Assert.Equal(next.Date, overrun.NextBookingAt);
        Assert.Equal(2, result.ExtendedBookings.Count);
    }

    [Fact]
    public async Task ExtendAllActiveBookingsAsync_CountsTheSittingsItSkipped()
    {
        SeedBase(1);
        await AddSittingAsync(1, startsIn: -30, endsIn: BookingDuration.MaxMinutes - 35);

        ExtendRestaurantResponse result = (await CreateService().ExtendAllActiveBookingsAsync(1, 30))!;

        Assert.Equal(1, result.SkippedCount);
        Assert.Empty(result.Overruns);
    }

    [Fact]
    public async Task ExtendAllActiveBookingsAsync_TellsPluginsAboutEveryExtendedBooking()
    {
        SeedBase(1);
        await AddSittingAsync(1, startsIn: -30, endsIn: 30);
        await AddSittingAsync(2, startsIn: 60, endsIn: 120);

        await CreateServiceWithPlugins().ExtendAllActiveBookingsAsync(1, 15);

        _plugins.Verify(p => p.PublishBookingUpdatedAsync(It.Is<Booking>(b => b.Id == 1), It.IsAny<Restaurant>()), Times.Once);
        _plugins.VerifyNoOtherCalls();
    }

    [Fact]
    public async Task ExtendBookingAsync_NamesTheNextBookingItRunsInto()
    {
        SeedBase(1);
        await AddSittingAsync(1, startsIn: -30, endsIn: 30);
        Booking next = await AddSittingAsync(2, startsIn: 45, endsIn: 105);

        Assert.Null((await CreateService().ExtendBookingAsync(1, 10))!.NextBookingAt);
        Assert.Equal(next.Date, (await CreateService().ExtendBookingAsync(1, 20))!.NextBookingAt);
    }

    [Fact]
    public async Task UndoExtendAsync_RestoresTheEndsTheExtensionMoved()
    {
        SeedBase(1);
        DateTime originalEnd = (await AddSittingAsync(1, startsIn: -30, endsIn: 30)).EndTime!.Value;
        AdminService svc = CreateServiceWithPlugins();
        ExtendRestaurantResponse extended = (await svc.ExtendAllActiveBookingsAsync(1, 60))!;

        Assert.Equal(1, await svc.UndoExtendAsync(1, UndoOf(extended, 60)));

        Assert.Equal(originalEnd, (await _db.Bookings.SingleAsync(b => b.Id == 1)).EndTime);
        _plugins.Verify(p => p.PublishBookingUpdatedAsync(It.IsAny<Booking>(), It.IsAny<Restaurant>()), Times.Exactly(2));
    }

    [Fact]
    public async Task UndoExtendAsync_LeavesABookingChangedSince()
    {
        SeedBase(1);
        Booking edited = await AddSittingAsync(1, startsIn: -30, endsIn: 30);
        Booking finished = await AddSittingAsync(2, startsIn: -30, endsIn: 30);
        Booking cancelled = await AddSittingAsync(3, startsIn: -30, endsIn: 30);
        AdminService svc = CreateService();
        UndoExtendRestaurantRequest undo = UndoOf((await svc.ExtendAllActiveBookingsAsync(1, 30))!, 30);
        edited.EndTime = edited.EndTime!.Value.AddMinutes(15);
        finished.Status = BookingStatus.Finished;
        cancelled.IsCancelled = true;
        await _db.SaveChangesAsync();
        DateTime editedEnd = edited.EndTime.Value;

        Assert.Equal(0, await svc.UndoExtendAsync(1, undo));
        Assert.Equal(editedEnd, edited.EndTime);
    }

    [Fact]
    public async Task UndoExtendAsync_LeavesAnotherLocationsBooking()
    {
        SeedBase(1);
        SeedBase(2);
        Booking other = await AddSittingAsync(1, startsIn: -30, endsIn: 60, tableId: 2, restaurantId: 2);
        var undo = new UndoExtendRestaurantRequest
        {
            Minutes = 30,
            Bookings = [new() { Id = 1, EndTime = other.EndTime!.Value }, new() { Id = 99, EndTime = other.EndTime.Value }],
        };

        Assert.Equal(0, await CreateService().UndoExtendAsync(1, undo));
    }

    [Fact]
    public async Task UndoExtendAsync_NeverEndsASittingBeforeItStarts()
    {
        SeedBase(1);
        Booking booking = await AddSittingAsync(1, startsIn: -30, endsIn: 30);
        var undo = new UndoExtendRestaurantRequest { Minutes = 60, Bookings = [new() { Id = 1, EndTime = booking.EndTime!.Value }] };

        Assert.Equal(0, await CreateService().UndoExtendAsync(1, undo));
    }

    [Fact]
    public async Task UndoExtendAsync_ReturnsNull_WhenRestaurantNotFound()
        => Assert.Null(await CreateService().UndoExtendAsync(999, new UndoExtendRestaurantRequest { Minutes = 30 }));

    [Fact]
    public async Task GetOverviewAsync_ListsActiveLocationsWithTheirPause()
    {
        SeedBase(1);
        DateTime until = DateTime.UtcNow.AddHours(1);
        _db.Restaurants.Add(new Restaurant { Id = 2, Name = "Paused", Timezone = "Europe/Paris", BookingsPausedUntil = until });
        _db.Restaurants.Add(new Restaurant { Id = 3, Name = "Shut", IsArchived = true });
        await AddSittingAsync(1, startsIn: -30, endsIn: 30);

        List<LookupDto> locations = (await CreateService().GetOverviewAsync()).Locations;

        Assert.Equal([2, 1], locations.Select(l => l.Id));
        Assert.Equal(("Europe/Paris", until), (locations[0].Timezone, locations[0].BookingsPausedUntil));
        Assert.Equal(1, locations[1].ActiveBookingsCount);
    }
}
