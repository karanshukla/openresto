using System.Net;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Moq;
using OpenRestoApi.Core.Application.Interfaces;
using OpenRestoApi.Core.Application.Services;
using OpenRestoApi.Core.Application.Settings;
using OpenRestoApi.Core.Domain;
using OpenRestoApi.Infrastructure.Persistence;
using OpenRestoApi.Infrastructure.Persistence.Repositories;
using WebPush;
using WebPush.Model;

namespace OpenRestoApi.Tests.Services;

public class BookingNotificationServiceTests : IDisposable
{
    private readonly SqliteConnection _connection;
    private readonly AppDbContext _db;
    private readonly Mock<IWebPushClient> _webPushClientMock = new();

    public BookingNotificationServiceTests()
    {
        _connection = new SqliteConnection("Data Source=:memory:");
        _connection.Open();
        DbContextOptions<AppDbContext> opts = new DbContextOptionsBuilder<AppDbContext>()
            .UseSqlite(_connection)
            .Options;
        _db = new AppDbContext(opts);
        _db.Database.EnsureCreated();
    }

    public void Dispose()
    {
        _db.Dispose();
        _connection.Dispose();
        GC.SuppressFinalize(this);
    }

    private static VapidSettings ConfiguredVapid() => new()
    {
        Subject = "mailto:ops@openresto.com",
        PublicKey = "BPUBLICKEY",
        PrivateKey = "PRIVATEKEY",
    };

    private BookingNotificationService CreateService(VapidSettings? vapid = null)
    {
        vapid ??= new VapidSettings();
        return new BookingNotificationService(
            new AdminNotificationRepository(_db),
            new AdminPushSubscriptionRepository(_db),
            new TableRepository(_db),
            new BookingRepository(_db),
            CreateRestaurantRepository(),
            Options.Create(vapid),
            _webPushClientMock.Object,
            NullLogger<BookingNotificationService>.Instance);
    }

    private IRestaurantRepository CreateRestaurantRepository()
    {
        var repository = new Mock<IRestaurantRepository>();
        repository.Setup(r => r.FindByIdAsync(It.IsAny<int>()))
            .ReturnsAsync((int id) => _db.Restaurants.Find(id));
        return repository.Object;
    }

    private async Task<AdminPushSubscription> SeedPushSubscriptionAsync(string endpoint = "https://push.example/sub1")
    {
        var sub = new AdminPushSubscription
        {
            Endpoint = endpoint,
            P256dh = "p256dh-key",
            Auth = "auth-secret",
        };
        _db.AdminPushSubscriptions.Add(sub);
        await _db.SaveChangesAsync();
        return sub;
    }

    private static WebPushException MakeWebPushException(HttpStatusCode statusCode, PushSubscription? subscription = null)
    {
        var response = new HttpResponseMessage(statusCode);
        return new WebPushException("push failed", subscription ?? new PushSubscription("https://push.example/sub1", "p256dh-key", "auth-secret"), response);
    }

    private async Task<Restaurant> SeedRestaurantAsync(int id = 1)
    {
        var r = new Restaurant { Id = id, Name = $"Restaurant {id}", Timezone = "UTC" };
        _db.Restaurants.Add(r);
        await _db.SaveChangesAsync();
        return r;
    }

    private static Booking MakeBooking(int restaurantId = 1) => new()
    {
        BookingRef = "ABC123",
        RestaurantId = restaurantId,
        CustomerName = "Alice",
        Seats = 2,
        Date = DateTime.UtcNow.AddDays(1),
    };

    // ── NotifyBookingCreatedAsync ─────────────────────────────────────────────

    [Fact]
    public async Task NotifyBookingCreatedAsync_CreatesNotification()
    {
        await SeedRestaurantAsync();
        var booking = MakeBooking();
        _db.Bookings.Add(booking);
        await _db.SaveChangesAsync();

        await CreateService().NotifyBookingCreatedAsync(booking, "My Restaurant");

        AdminNotification? n = await _db.AdminNotifications.FirstOrDefaultAsync();
        Assert.NotNull(n);
        Assert.Equal(NotificationType.BookingCreated, n.Type);
        Assert.Equal("My Restaurant", n.RestaurantName);
        Assert.Equal("Alice", n.CustomerName);
        Assert.Equal(2, n.Seats);
        Assert.False(n.IsRead);
    }

    [Fact]
    public async Task NotifyBookingCreatedAsync_UsesGuestFallback_WhenCustomerNameNull()
    {
        await SeedRestaurantAsync();
        var booking = MakeBooking();
        booking.CustomerName = null;
        _db.Bookings.Add(booking);
        await _db.SaveChangesAsync();

        await CreateService().NotifyBookingCreatedAsync(booking, "Resto");

        AdminNotification? n = await _db.AdminNotifications.FirstOrDefaultAsync();
        Assert.Equal("Guest", n!.CustomerName);
    }

    // ── NotifyBookingCancelledAsync ───────────────────────────────────────────

    [Fact]
    public async Task NotifyBookingCancelledAsync_CreatesNotification()
    {
        await SeedRestaurantAsync();
        var booking = MakeBooking();
        _db.Bookings.Add(booking);
        await _db.SaveChangesAsync();

        await CreateService().NotifyBookingCancelledAsync(booking, "Resto");

        AdminNotification? n = await _db.AdminNotifications.FirstOrDefaultAsync();
        Assert.NotNull(n);
        Assert.Equal(NotificationType.BookingCancelled, n.Type);
    }

    [Fact]
    public async Task NotifyBookingCancelledAsync_UsesGuestFallback_WhenCustomerNameNull()
    {
        await SeedRestaurantAsync();
        var booking = MakeBooking();
        booking.CustomerName = null;
        _db.Bookings.Add(booking);
        await _db.SaveChangesAsync();

        await CreateService().NotifyBookingCancelledAsync(booking, "Resto");

        AdminNotification? n = await _db.AdminNotifications.FirstOrDefaultAsync();
        Assert.Equal("Guest", n!.CustomerName);
    }

    [Theory]
    [InlineData(false, "Europe/Amsterdam", 1, 15, 11, "Thu 15 Jan at 12:00 PM")]
    [InlineData(false, "Europe/Amsterdam", 7, 15, 10, "Wed 15 Jul at 12:00 PM")]
    [InlineData(true, "Europe/Amsterdam", 1, 15, 11, "Thu 15 Jan at 12:00 PM")]
    [InlineData(true, "Europe/Amsterdam", 7, 15, 10, "Wed 15 Jul at 12:00 PM")]
    [InlineData(false, "America/New_York", 1, 16, 0, "Thu 15 Jan at 7:00 PM")]
    [InlineData(true, "Asia/Tokyo", 1, 15, 18, "Fri 16 Jan at 3:00 AM")]
    [InlineData(false, "UTC", 1, 15, 11, "Thu 15 Jan at 11:00 AM")]
    [InlineData(true, "Invalid/Timezone", 1, 15, 11, "Thu 15 Jan at 11:00 AM")]
    public async Task BookingPush_UsesRestaurantLocalTime(
        bool cancelled, string timezone, int month, int day, int utcHour, string expected)
    {
        Restaurant restaurant = await SeedRestaurantAsync(2);
        restaurant.Timezone = timezone;
        await _db.SaveChangesAsync();
        await SeedPushSubscriptionAsync();
        Booking booking = MakeBooking(restaurantId: 2);
        booking.Date = new DateTime(2026, month, day, utcHour, 0, 0, DateTimeKind.Utc);
        _db.Bookings.Add(booking);
        await _db.SaveChangesAsync();

        string? payload = null;
        _webPushClientMock
            .Setup(c => c.SendNotificationAsync(It.IsAny<PushSubscription>(), It.IsAny<string>(), It.IsAny<VapidDetails>(), It.IsAny<CancellationToken>()))
            .Callback<PushSubscription, string, VapidDetails, CancellationToken>((_, json, _, _) => payload = json)
            .Returns(Task.CompletedTask);

        BookingNotificationService service = CreateService(ConfiguredVapid());
        if (cancelled)
            await service.NotifyBookingCancelledAsync(booking, "Restaurant 2");
        else
            await service.NotifyBookingCreatedAsync(booking, "Restaurant 2");

        Assert.NotNull(payload);
        Assert.Contains(expected, payload);
        AdminNotification notification = await _db.AdminNotifications.SingleAsync();
        Assert.Equal(booking.Date, notification.BookingDate);
    }

    // ── CheckAndNotifyCapacityAsync ───────────────────────────────────────────

    [Fact]
    public async Task CheckAndNotifyCapacityAsync_SkipsWhenNoTables()
    {
        await CreateService().CheckAndNotifyCapacityAsync(1, "Resto", DateTime.UtcNow);
        Assert.Empty(await _db.AdminNotifications.ToListAsync());
    }

    [Fact]
    public async Task CheckAndNotifyCapacityAsync_FiresWhenThresholdCrossed()
    {
        await SeedRestaurantAsync();
        var section = new Section { Name = "Main", RestaurantId = 1 };
        _db.Sections.Add(section);
        await _db.SaveChangesAsync();
        for (int i = 0; i < 5; i++)
            _db.Tables.Add(new Table { Name = $"T{i}", Seats = 4, SectionId = section.Id });
        await _db.SaveChangesAsync();

        // 4/5 = 80% — just crosses the 0.8 threshold
        DateTime date = DateTime.UtcNow.Date.AddHours(12);
        int tableId = 1;
        foreach (Table t in await _db.Tables.ToListAsync())
        {
            if (tableId > 4) break;
            _db.Bookings.Add(new Booking
            {
                BookingRef = $"REF{tableId}",
                RestaurantId = 1,
                TableId = t.Id,
                Date = date,
                Seats = 2,
                IsCancelled = false,
            });
            tableId++;
        }
        await _db.SaveChangesAsync();

        await CreateService().CheckAndNotifyCapacityAsync(1, "Resto", date);

        AdminNotification? n = await _db.AdminNotifications.FirstOrDefaultAsync();
        Assert.NotNull(n);
        Assert.Equal(NotificationType.RestaurantNearlyFull, n.Type);
    }

    [Fact]
    public async Task CheckAndNotifyCapacityAsync_SkipsBelowThreshold()
    {
        await SeedRestaurantAsync();
        var section = new Section { Name = "Main", RestaurantId = 1 };
        _db.Sections.Add(section);
        await _db.SaveChangesAsync();
        for (int i = 0; i < 5; i++)
            _db.Tables.Add(new Table { Name = $"T{i}", Seats = 4, SectionId = section.Id });
        await _db.SaveChangesAsync();

        // 3/5 = 60% — below 80% threshold
        DateTime date = DateTime.UtcNow.Date.AddHours(12);
        int count = 0;
        foreach (Table t in await _db.Tables.ToListAsync())
        {
            if (count >= 3) break;
            _db.Bookings.Add(new Booking { BookingRef = $"R{count}", RestaurantId = 1, TableId = t.Id, Date = date, Seats = 2, IsCancelled = false });
            count++;
        }
        await _db.SaveChangesAsync();

        await CreateService().CheckAndNotifyCapacityAsync(1, "Resto", date);

        Assert.Empty(await _db.AdminNotifications.ToListAsync());
    }

    [Fact]
    public async Task CheckAndNotifyCapacityAsync_DeduplicatesNearlyFull()
    {
        await SeedRestaurantAsync();
        var section = new Section { Name = "Main", RestaurantId = 1 };
        _db.Sections.Add(section);
        await _db.SaveChangesAsync();
        for (int i = 0; i < 5; i++)
            _db.Tables.Add(new Table { Name = $"T{i}", Seats = 4, SectionId = section.Id });
        await _db.SaveChangesAsync();

        DateTime date = DateTime.UtcNow.Date.AddHours(12);
        int count = 0;
        foreach (Table t in await _db.Tables.ToListAsync())
        {
            if (count >= 4) break;
            _db.Bookings.Add(new Booking { BookingRef = $"R{count}", RestaurantId = 1, TableId = t.Id, Date = date, Seats = 2, IsCancelled = false });
            count++;
        }
        // Seed an existing NearlyFull notification for today
        _db.AdminNotifications.Add(new AdminNotification
        {
            RestaurantId = 1,
            Type = NotificationType.RestaurantNearlyFull,
            BookingDate = date,
            BookingRef = string.Empty,
            CreatedAt = DateTime.UtcNow,
        });
        await _db.SaveChangesAsync();

        await CreateService().CheckAndNotifyCapacityAsync(1, "Resto", date);

        Assert.Equal(1, await _db.AdminNotifications.CountAsync());
    }

    // ── SendPushAsync (via NotifyBookingCreatedAsync) ─────────────────────────

    [Fact]
    public async Task SendPushAsync_DoesNotCallClient_WhenNoSubscriptions()
    {
        await SeedRestaurantAsync();
        var booking = MakeBooking();
        _db.Bookings.Add(booking);
        await _db.SaveChangesAsync();

        await CreateService(ConfiguredVapid()).NotifyBookingCreatedAsync(booking, "Resto");

        _webPushClientMock.Verify(
            c => c.SendNotificationAsync(It.IsAny<PushSubscription>(), It.IsAny<string>(), It.IsAny<VapidDetails>(), It.IsAny<CancellationToken>()),
            Times.Never);
    }

    [Fact]
    public async Task SendPushAsync_Delivers_AndRecordsPushSentAt_OnSuccess()
    {
        await SeedRestaurantAsync();
        await SeedPushSubscriptionAsync();
        var booking = MakeBooking();
        _db.Bookings.Add(booking);
        await _db.SaveChangesAsync();

        _webPushClientMock
            .Setup(c => c.SendNotificationAsync(It.IsAny<PushSubscription>(), It.IsAny<string>(), It.IsAny<VapidDetails>(), It.IsAny<CancellationToken>()))
            .Returns(Task.CompletedTask);

        await CreateService(ConfiguredVapid()).NotifyBookingCreatedAsync(booking, "Resto");

        AdminNotification notification = await _db.AdminNotifications.SingleAsync();
        Assert.NotNull(notification.PushSentAt);
        Assert.Null(notification.PushError);
        Assert.Equal(1, await _db.AdminPushSubscriptions.CountAsync());
    }

    [Theory]
    [InlineData(HttpStatusCode.Gone)]
    [InlineData(HttpStatusCode.NotFound)]
    public async Task SendPushAsync_RemovesStaleSubscription_OnGoneOrNotFound(HttpStatusCode statusCode)
    {
        await SeedRestaurantAsync();
        await SeedPushSubscriptionAsync();
        var booking = MakeBooking();
        _db.Bookings.Add(booking);
        await _db.SaveChangesAsync();

        _webPushClientMock
            .Setup(c => c.SendNotificationAsync(It.IsAny<PushSubscription>(), It.IsAny<string>(), It.IsAny<VapidDetails>(), It.IsAny<CancellationToken>()))
            .ThrowsAsync(MakeWebPushException(statusCode));

        await CreateService(ConfiguredVapid()).NotifyBookingCreatedAsync(booking, "Resto");

        Assert.Empty(await _db.AdminPushSubscriptions.ToListAsync());
        AdminNotification notification = await _db.AdminNotifications.SingleAsync();
        Assert.Null(notification.PushSentAt);
        Assert.Null(notification.PushError);
    }

    [Fact]
    public async Task SendPushAsync_RecordsPushError_OnOtherFailure_AndKeepsSubscription()
    {
        await SeedRestaurantAsync();
        await SeedPushSubscriptionAsync();
        var booking = MakeBooking();
        _db.Bookings.Add(booking);
        await _db.SaveChangesAsync();

        _webPushClientMock
            .Setup(c => c.SendNotificationAsync(It.IsAny<PushSubscription>(), It.IsAny<string>(), It.IsAny<VapidDetails>(), It.IsAny<CancellationToken>()))
            .ThrowsAsync(MakeWebPushException(HttpStatusCode.InternalServerError));

        await CreateService(ConfiguredVapid()).NotifyBookingCreatedAsync(booking, "Resto");

        Assert.Equal(1, await _db.AdminPushSubscriptions.CountAsync());
        AdminNotification notification = await _db.AdminNotifications.SingleAsync();
        Assert.Null(notification.PushSentAt);
        Assert.NotNull(notification.PushError);
        Assert.Contains("500", notification.PushError);
    }

    [Fact]
    public async Task SendPushAsync_DeliversToEverySubscription_NotJustTheBookedRestaurants()
    {
        // The reported bug: a browser that subscribed while viewing restaurant 1 got nothing
        // for a booking at restaurant 2, because the fan-out only read that restaurant's rows.
        await SeedRestaurantAsync(1);
        await SeedRestaurantAsync(2);
        await SeedPushSubscriptionAsync();
        Booking booking = MakeBooking(restaurantId: 2);
        _db.Bookings.Add(booking);
        await _db.SaveChangesAsync();

        _webPushClientMock
            .Setup(c => c.SendNotificationAsync(It.IsAny<PushSubscription>(), It.IsAny<string>(), It.IsAny<VapidDetails>(), It.IsAny<CancellationToken>()))
            .Returns(Task.CompletedTask);

        await CreateService(ConfiguredVapid()).NotifyBookingCreatedAsync(booking, "Resto 2");

        _webPushClientMock.Verify(
            c => c.SendNotificationAsync(It.IsAny<PushSubscription>(), It.IsAny<string>(), It.IsAny<VapidDetails>(), It.IsAny<CancellationToken>()),
            Times.Once);
        AdminNotification notification = await _db.AdminNotifications.SingleAsync();
        Assert.NotNull(notification.PushSentAt);
    }

    [Fact]
    public async Task SendPushAsync_KeepsGoing_WhenOneSubscriptionThrowsOutsideWebPushException()
    {
        // WebPush raises InvalidEncryptionDetailsException — not a WebPushException — for key
        // material it cannot encrypt with. Unguarded it escaped the loop, so every later
        // subscriber was skipped and the notification's push outcome was never written.
        await SeedRestaurantAsync();
        await SeedPushSubscriptionAsync("https://push.example/broken");
        await SeedPushSubscriptionAsync("https://push.example/healthy");
        Booking booking = MakeBooking();
        _db.Bookings.Add(booking);
        await _db.SaveChangesAsync();

        _webPushClientMock
            .Setup(c => c.SendNotificationAsync(
                It.Is<PushSubscription>(ps => ps.Endpoint == "https://push.example/broken"),
                It.IsAny<string>(), It.IsAny<VapidDetails>(), It.IsAny<CancellationToken>()))
            .ThrowsAsync(new InvalidEncryptionDetailsException(
                "Unable to encrypt the payload with the encryption key of this subscription.",
                new PushSubscription("https://push.example/broken", "p256dh-key", "auth-secret")));
        _webPushClientMock
            .Setup(c => c.SendNotificationAsync(
                It.Is<PushSubscription>(ps => ps.Endpoint == "https://push.example/healthy"),
                It.IsAny<string>(), It.IsAny<VapidDetails>(), It.IsAny<CancellationToken>()))
            .Returns(Task.CompletedTask);

        await CreateService(ConfiguredVapid()).NotifyBookingCreatedAsync(booking, "Resto");

        // The healthy subscriber was still reached, and the outcome reached the database.
        _webPushClientMock.Verify(
            c => c.SendNotificationAsync(
                It.Is<PushSubscription>(ps => ps.Endpoint == "https://push.example/healthy"),
                It.IsAny<string>(), It.IsAny<VapidDetails>(), It.IsAny<CancellationToken>()),
            Times.Once);
        AdminNotification notification = await _db.AdminNotifications.SingleAsync();
        Assert.NotNull(notification.PushSentAt);
        Assert.NotNull(notification.PushError);
        Assert.Contains(nameof(InvalidEncryptionDetailsException), notification.PushError);
        // A bad key is not a dead endpoint, so the row stays for the browser to refresh.
        Assert.Equal(2, await _db.AdminPushSubscriptions.CountAsync());
    }


    // ── Restaurant email alerts ───────────────────────────────────────────────

    private BookingNotificationService CreateService(IRestaurantBookingAlertService alerts)
        => new(
            new AdminNotificationRepository(_db),
            new AdminPushSubscriptionRepository(_db),
            new TableRepository(_db),
            new BookingRepository(_db),
            CreateRestaurantRepository(),
            Options.Create(new VapidSettings()),
            _webPushClientMock.Object,
            NullLogger<BookingNotificationService>.Instance,
            alerts);

    [Fact]
    public async Task NotifyBookingCreatedAsync_EmailsTheRestaurant()
    {
        await SeedRestaurantAsync();
        var booking = MakeBooking();
        _db.Bookings.Add(booking);
        await _db.SaveChangesAsync();
        var alerts = new Mock<IRestaurantBookingAlertService>();

        await CreateService(alerts.Object).NotifyBookingCreatedAsync(booking, "Resto");

        alerts.Verify(a => a.SendBookingCreatedAsync(booking), Times.Once);
        alerts.Verify(a => a.SendBookingCancelledAsync(It.IsAny<Booking>()), Times.Never);
    }

    [Fact]
    public async Task NotifyBookingCancelledAsync_EmailsTheRestaurant()
    {
        await SeedRestaurantAsync();
        var booking = MakeBooking();
        _db.Bookings.Add(booking);
        await _db.SaveChangesAsync();
        var alerts = new Mock<IRestaurantBookingAlertService>();

        await CreateService(alerts.Object).NotifyBookingCancelledAsync(booking, "Resto");

        alerts.Verify(a => a.SendBookingCancelledAsync(booking), Times.Once);
    }

    [Fact]
    public async Task NotifyBookingCreatedAsync_KeepsThePush_WhenTheRestaurantEmailThrows()
    {
        await SeedRestaurantAsync();
        var booking = MakeBooking();
        _db.Bookings.Add(booking);
        await _db.SaveChangesAsync();
        var alerts = new Mock<IRestaurantBookingAlertService>();
        alerts.Setup(a => a.SendBookingCreatedAsync(It.IsAny<Booking>())).ThrowsAsync(new InvalidOperationException("boom"));

        await CreateService(alerts.Object).NotifyBookingCreatedAsync(booking, "Resto");

        Assert.NotNull(await _db.AdminNotifications.FirstOrDefaultAsync(n => n.Type == NotificationType.BookingCreated));
    }
}
