using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Moq;
using OpenRestoApi.Core.Application.DTOs;
using OpenRestoApi.Core.Application.Exceptions;
using OpenRestoApi.Core.Application.Interfaces;
using OpenRestoApi.Core.Application.Mappings;
using OpenRestoApi.Core.Application.Services;
using OpenRestoApi.Core.Application.Settings;
using OpenRestoApi.Core.Application.Utilities;
using OpenRestoApi.Core.Domain;
using OpenRestoApi.Infrastructure.Persistence;
using OpenRestoApi.Infrastructure.Persistence.Repositories;
using OpenRestoApi.Tests.Holds;
using OpenRestoApi.Tests.TestInfrastructure;

namespace OpenRestoApi.Tests.Services;

// Card holds and deposits (#516), on the booking paths they hook into. Partial of
// BookingServiceTests for the same repository grants the rest of the file uses.
public partial class BookingServiceTests
{
    private const string SessionId = "cs_test_1";

    private sealed class FakeGateway : IPaymentGateway
    {
        public bool FailCheckout { get; set; }
        public bool FailLookup { get; set; }
        public CompletedCheckout? Completed { get; set; } = new("pm_card", null);
        public PaymentWebhookEvent NextEvent { get; set; } = new(PaymentWebhookKind.CheckoutCompleted, SessionId);
        public ChargeResult Charge { get; set; } = new(true, "pi_fee", null);
        public List<string> Refunded { get; } = [];
        public List<string> ReleasedCards { get; } = [];
        public List<string> Expired { get; } = [];
        public int Charges { get; private set; }

        public Task<CheckoutSession> StartCheckoutAsync(CheckoutRequest request, CancellationToken ct = default)
            => FailCheckout
                ? throw new HttpRequestException("Stripe is down")
                : Task.FromResult(new CheckoutSession(SessionId, "https://checkout.stripe.test/" + SessionId, "cus_1"));

        public Task<CompletedCheckout?> GetCompletedCheckoutAsync(string checkoutSessionId, CancellationToken ct = default)
            => FailLookup ? throw new HttpRequestException("Stripe is down") : Task.FromResult(Completed);

        public Task ExpireCheckoutAsync(string checkoutSessionId, CancellationToken ct = default)
        {
            Expired.Add(checkoutSessionId);
            return Task.CompletedTask;
        }

        public Task<ChargeResult> ChargeSavedCardAsync(string customerId, string paymentMethodId, long amount, string currency,
            string description, string idempotencyKey, CancellationToken ct = default)
        {
            Charges++;
            return Task.FromResult(Charge);
        }

        public Task RefundAsync(string paymentIntentId, string idempotencyKey, CancellationToken ct = default)
        {
            Refunded.Add(paymentIntentId);
            return Task.CompletedTask;
        }

        public Task ReleaseCardAsync(string paymentMethodId, CancellationToken ct = default)
        {
            ReleasedCards.Add(paymentMethodId);
            return Task.CompletedTask;
        }

        public PaymentWebhookEvent ParseWebhook(string body, string signatureHeader) => NextEvent;
    }

    private static BookingPaymentService CreatePayments(AppDbContext db, FakeGateway gateway, bool configured = true, ISystemClock? clock = null)
    {
        var config = new Mock<IConfiguration>();
        config.Setup(c => c["Website:Url"]).Returns("https://book.example.com");
        return new BookingPaymentService(
            new BookingPaymentRepository(db),
            gateway,
            Options.Create(configured ? new StripeSettings { SecretKey = "sk_test", WebhookSecret = "whsec" } : new StripeSettings()),
            new BrandService(new BrandSettingsRepository(db), config.Object),
            clock ?? new UtcClock(),
            NullLogger<BookingPaymentService>.Instance);
    }

    private static BookingService CreateServiceWithPayments(
        AppDbContext db, BookingPaymentService payments, IBookingConfirmationService? confirmation = null)
    {
        var holds = new OpenRestoApi.Infrastructure.Holds.HoldService(new UtcClock());
        return new BookingService(
            new BookingRepository(db),
            new TableRepository(db),
            new RestaurantRepository(db),
            holds,
            new BookingMapper(),
            new TableAutoAssigner(new BookingRepository(db), holds),
            new TableGroupRepository(db),
            confirmation,
            null,
            null,
            null,
            payments);
    }

    private static void SeedCardHoldPolicy(AppDbContext db, GuestPaymentMode mode = GuestPaymentMode.CardHold)
    {
        TestSeed.BasicRestaurant(db);
        Restaurant restaurant = db.Restaurants.Single();
        restaurant.PaymentMode = mode;
        restaurant.PaymentAmountPerGuest = 6000;
        restaurant.PaymentCurrency = "eur";
        restaurant.CancellationCutoffHours = 8;
        db.SaveChanges();
    }

    private static BookingDto GuestBooking(DateTime? date = null) => new()
    {
        RestaurantId = 1,
        SectionId = 1,
        TableId = 1,
        CustomerEmail = "guest@example.com",
        Seats = 2,
        Date = date ?? DateTime.UtcNow.Date.AddDays(7).AddHours(12),
    };

    /// <summary>A booking already through Checkout, its payment in <paramref name="state"/>.</summary>
    private static Booking SeedSecuredBooking(AppDbContext db, GuestPaymentMode mode, BookingPaymentState state, DateTime date)
    {
        var booking = new Booking
        {
            RestaurantId = 1,
            TableId = 1,
            SectionId = 1,
            Date = date,
            EndTime = date.AddHours(2),
            Seats = 2,
            CustomerEmail = "guest@example.com",
            BookingRef = "PAY-1",
            Payment = new BookingPayment
            {
                Mode = mode,
                State = state,
                Amount = 12000,
                Currency = "eur",
                CancellationCutoffHours = 8,
                CheckoutSessionId = SessionId,
                CustomerId = "cus_1",
                PaymentMethodId = mode == GuestPaymentMode.CardHold ? "pm_card" : null,
                PaymentIntentId = mode == GuestPaymentMode.Deposit ? "pi_deposit" : null,
            },
        };
        db.Bookings.Add(booking);
        db.SaveChanges();
        return booking;
    }

    [Fact]
    public async Task RequirementFor_IsNull_WhenStripeIsNotConfigured()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(RequirementFor_IsNull_WhenStripeIsNotConfigured));
        SeedCardHoldPolicy(db);
        var gateway = new FakeGateway();

        BookingDto result = await CreateServiceWithPayments(db, CreatePayments(db, gateway, configured: false))
            .CreateBookingAsync(GuestBooking());

        Assert.Null(result.Payment);
        Assert.Null((await db.Bookings.SingleAsync()).Payment);
    }

    [Fact]
    public async Task CreateBookingAsync_WithACardHoldPolicy_WaitsForPayment_AndSendsNoConfirmation()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(CreateBookingAsync_WithACardHoldPolicy_WaitsForPayment_AndSendsNoConfirmation));
        SeedCardHoldPolicy(db);
        var confirmation = new Mock<IBookingConfirmationService>();

        BookingDto result = await CreateServiceWithPayments(db, CreatePayments(db, new FakeGateway()), confirmation.Object)
            .CreateBookingAsync(GuestBooking());

        Assert.Equal("Pending", result.Payment!.State);
        Assert.Equal(12000, result.Payment.Amount);
        Assert.Equal("https://checkout.stripe.test/" + SessionId, result.Payment.CheckoutUrl);
        confirmation.Verify(c => c.SendConfirmationAsync(It.IsAny<Booking>(), It.IsAny<Restaurant>()), Times.Never);
    }

    [Fact]
    public async Task StartCheckoutAsync_DeletesTheBooking_WhenStripeFails()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(StartCheckoutAsync_DeletesTheBooking_WhenStripeFails));
        SeedCardHoldPolicy(db);
        var gateway = new FakeGateway { FailCheckout = true };

        InfrastructureException ex = await Assert.ThrowsAsync<InfrastructureException>(
            () => CreateServiceWithPayments(db, CreatePayments(db, gateway)).CreateBookingAsync(GuestBooking()));

        Assert.Equal(ErrorCodes.PaymentUnavailable, ex.Code);
        Assert.Empty(db.Bookings);
    }

    [Fact]
    public async Task HandleWebhookAsync_ConfirmsACardHold()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(HandleWebhookAsync_ConfirmsACardHold));
        SeedCardHoldPolicy(db);
        var confirmation = new Mock<IBookingConfirmationService>();
        BookingService svc = CreateServiceWithPayments(db, CreatePayments(db, new FakeGateway()), confirmation.Object);
        await svc.CreateBookingAsync(GuestBooking());

        await svc.HandlePaymentWebhookAsync("{}", "sig");

        BookingPayment payment = (await db.Bookings.SingleAsync()).Payment!;
        Assert.Equal(BookingPaymentState.Held, payment.State);
        Assert.Equal("pm_card", payment.PaymentMethodId);
        Assert.Null(payment.CheckoutUrl);
        confirmation.Verify(c => c.SendConfirmationAsync(It.IsAny<Booking>(), It.IsAny<Restaurant>()), Times.Once);
    }

    [Fact]
    public async Task HandleWebhookAsync_ConfirmsOnlyOnce_OnARetry()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(HandleWebhookAsync_ConfirmsOnlyOnce_OnARetry));
        SeedCardHoldPolicy(db);
        var confirmation = new Mock<IBookingConfirmationService>();
        BookingService svc = CreateServiceWithPayments(db, CreatePayments(db, new FakeGateway()), confirmation.Object);
        await svc.CreateBookingAsync(GuestBooking());

        await svc.HandlePaymentWebhookAsync("{}", "sig");
        await svc.HandlePaymentWebhookAsync("{}", "sig");

        confirmation.Verify(c => c.SendConfirmationAsync(It.IsAny<Booking>(), It.IsAny<Restaurant>()), Times.Once);
    }

    [Fact]
    public async Task HandleWebhookAsync_LeavesTheBookingPending_UntilCheckoutIsPaid()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(HandleWebhookAsync_LeavesTheBookingPending_UntilCheckoutIsPaid));
        SeedCardHoldPolicy(db);
        var gateway = new FakeGateway { Completed = null };
        BookingService svc = CreateServiceWithPayments(db, CreatePayments(db, gateway));
        await svc.CreateBookingAsync(GuestBooking());

        await svc.HandlePaymentWebhookAsync("{}", "sig");

        Assert.Equal(BookingPaymentState.Pending, (await db.Bookings.SingleAsync()).Payment!.State);
    }

    [Fact]
    public async Task HandleWebhookAsync_DeletesTheBooking_WhenCheckoutExpires()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(HandleWebhookAsync_DeletesTheBooking_WhenCheckoutExpires));
        SeedCardHoldPolicy(db);
        var gateway = new FakeGateway { NextEvent = new(PaymentWebhookKind.CheckoutExpired, SessionId) };
        BookingService svc = CreateServiceWithPayments(db, CreatePayments(db, gateway));
        await svc.CreateBookingAsync(GuestBooking());

        await svc.HandlePaymentWebhookAsync("{}", "sig");

        Assert.Empty(db.Bookings);
    }

    [Fact]
    public async Task HandlePaymentWebhookAsync_IsRefused_WhenStripeIsNotConfigured()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(HandlePaymentWebhookAsync_IsRefused_WhenStripeIsNotConfigured));

        bool handled = await CreateServiceWithPayments(db, CreatePayments(db, new FakeGateway(), configured: false))
            .HandlePaymentWebhookAsync("{}", "sig");

        Assert.False(handled);
    }

    [Fact]
    public async Task ExpireAbandonedAsync_DeletesOnlyBookingsPastTheWindow()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(ExpireAbandonedAsync_DeletesOnlyBookingsPastTheWindow));
        SeedCardHoldPolicy(db);
        var clock = new FakeClock(DateTime.UtcNow);
        var gateway = new FakeGateway { Completed = null };
        BookingPaymentService payments = CreatePayments(db, gateway, clock: clock);
        await CreateServiceWithPayments(db, payments).CreateBookingAsync(GuestBooking());

        clock.Advance(BookingPaymentService.AbandonedAfter - TimeSpan.FromMinutes(1));
        await payments.ExpireAbandonedAsync();
        Assert.Single(db.Bookings);

        clock.Advance(TimeSpan.FromMinutes(2));
        Assert.Empty(await payments.ExpireAbandonedAsync());
        Assert.Empty(db.Bookings);
        Assert.Equal([SessionId], gateway.Expired);
    }

    [Fact]
    public async Task SweepAbandonedPaymentsAsync_ConfirmsAPaidBooking_WhoseWebhookNeverCame()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(SweepAbandonedPaymentsAsync_ConfirmsAPaidBooking_WhoseWebhookNeverCame));
        SeedCardHoldPolicy(db, GuestPaymentMode.Deposit);
        var clock = new FakeClock(DateTime.UtcNow);
        var gateway = new FakeGateway { Completed = new(null, "pi_deposit") };
        var confirmation = new Mock<IBookingConfirmationService>();
        BookingService svc = CreateServiceWithPayments(db, CreatePayments(db, gateway, clock: clock), confirmation.Object);
        await svc.CreateBookingAsync(GuestBooking());
        clock.Advance(BookingPaymentService.AbandonedAfter + TimeSpan.FromMinutes(1));

        await svc.SweepAbandonedPaymentsAsync();
        await svc.SweepAbandonedPaymentsAsync();

        Assert.Equal(BookingPaymentState.Paid, (await db.Bookings.SingleAsync()).Payment!.State);
        confirmation.Verify(c => c.SendConfirmationAsync(It.IsAny<Booking>(), It.IsAny<Restaurant>()), Times.Once);
    }

    [Fact]
    public async Task ExpireAbandonedAsync_KeepsTheBooking_WhenStripeCannotBeReached()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(ExpireAbandonedAsync_KeepsTheBooking_WhenStripeCannotBeReached));
        SeedCardHoldPolicy(db);
        var clock = new FakeClock(DateTime.UtcNow);
        BookingPaymentService payments = CreatePayments(db, new FakeGateway { FailLookup = true }, clock: clock);
        await CreateServiceWithPayments(db, payments).CreateBookingAsync(GuestBooking());
        clock.Advance(BookingPaymentService.AbandonedAfter + TimeSpan.FromMinutes(1));

        await payments.ExpireAbandonedAsync();

        Assert.Equal(BookingPaymentState.Pending, (await db.Bookings.SingleAsync()).Payment!.State);
    }

    [Fact]
    public async Task SettleCancellationAsync_RefundsADeposit_PaidBeforeItsWebhookCame()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(SettleCancellationAsync_RefundsADeposit_PaidBeforeItsWebhookCame));
        SeedCardHoldPolicy(db, GuestPaymentMode.Deposit);
        SeedSecuredBooking(db, GuestPaymentMode.Deposit, BookingPaymentState.Pending, DateTime.UtcNow.AddHours(9));
        var gateway = new FakeGateway { Completed = new(null, "pi_deposit") };

        await CreateServiceWithPayments(db, CreatePayments(db, gateway)).CancelBookingAsync("PAY-1", "guest@example.com");

        Assert.Equal(["pi_deposit"], gateway.Refunded);
        Assert.Equal(BookingPaymentState.Refunded, (await db.Bookings.SingleAsync()).Payment!.State);
    }

    [Fact]
    public async Task SettleCancellationAsync_ReleasesAnUnpaidCheckout_KeepingTheCancelledBooking()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(SettleCancellationAsync_ReleasesAnUnpaidCheckout_KeepingTheCancelledBooking));
        SeedCardHoldPolicy(db, GuestPaymentMode.Deposit);
        SeedSecuredBooking(db, GuestPaymentMode.Deposit, BookingPaymentState.Pending, DateTime.UtcNow.AddHours(9));

        await CreateServiceWithPayments(db, CreatePayments(db, new FakeGateway { Completed = null }))
            .CancelBookingAsync("PAY-1", "guest@example.com");

        Booking booking = await db.Bookings.SingleAsync();
        Assert.True(booking.IsCancelled);
        Assert.Equal(BookingPaymentState.Released, booking.Payment!.State);
    }

    [Fact]
    public async Task SettleCancellationAsync_LeavesThePaymentToTheSweep_WhenStripeCannotBeReached()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(SettleCancellationAsync_LeavesThePaymentToTheSweep_WhenStripeCannotBeReached));
        SeedCardHoldPolicy(db, GuestPaymentMode.Deposit);
        SeedSecuredBooking(db, GuestPaymentMode.Deposit, BookingPaymentState.Pending, DateTime.UtcNow.AddHours(9));
        var gateway = new FakeGateway { FailLookup = true, Completed = new(null, "pi_deposit") };
        BookingPaymentService payments = CreatePayments(db, gateway);

        await CreateServiceWithPayments(db, payments).CancelBookingAsync("PAY-1", "guest@example.com");
        gateway.FailLookup = false;
        Assert.Empty(await payments.ExpireAbandonedAsync());

        Assert.Equal(["pi_deposit"], gateway.Refunded);
        Assert.Equal(BookingPaymentState.Refunded, (await db.Bookings.SingleAsync()).Payment!.State);
    }

    [Fact]
    public async Task SettleCancellationAsync_RefundsADeposit_BeforeTheCutoff()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(SettleCancellationAsync_RefundsADeposit_BeforeTheCutoff));
        SeedCardHoldPolicy(db, GuestPaymentMode.Deposit);
        SeedSecuredBooking(db, GuestPaymentMode.Deposit, BookingPaymentState.Paid, DateTime.UtcNow.AddHours(9));
        var gateway = new FakeGateway();

        await CreateServiceWithPayments(db, CreatePayments(db, gateway)).CancelBookingAsync("PAY-1", "guest@example.com");

        Assert.Equal(["pi_deposit"], gateway.Refunded);
        Assert.Equal(BookingPaymentState.Refunded, (await db.Bookings.SingleAsync()).Payment!.State);
    }

    [Fact]
    public async Task SettleCancellationAsync_KeepsADeposit_InsideTheCutoff()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(SettleCancellationAsync_KeepsADeposit_InsideTheCutoff));
        SeedCardHoldPolicy(db, GuestPaymentMode.Deposit);
        SeedSecuredBooking(db, GuestPaymentMode.Deposit, BookingPaymentState.Paid, DateTime.UtcNow.AddHours(7));
        var gateway = new FakeGateway();

        await CreateServiceWithPayments(db, CreatePayments(db, gateway)).CancelBookingAsync("PAY-1", "guest@example.com");

        Assert.Empty(gateway.Refunded);
        Assert.Equal(BookingPaymentState.Paid, (await db.Bookings.SingleAsync()).Payment!.State);
    }

    [Fact]
    public async Task SettleCancellationAsync_ReleasesACardHold_BeforeTheCutoff()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(SettleCancellationAsync_ReleasesACardHold_BeforeTheCutoff));
        SeedCardHoldPolicy(db);
        SeedSecuredBooking(db, GuestPaymentMode.CardHold, BookingPaymentState.Held, DateTime.UtcNow.AddHours(9));
        var gateway = new FakeGateway();

        await CreateServiceWithPayments(db, CreatePayments(db, gateway)).CancelBookingAsync("PAY-1", "guest@example.com");

        Assert.Equal(["pm_card"], gateway.ReleasedCards);
        Assert.Equal(BookingPaymentState.Released, (await db.Bookings.SingleAsync()).Payment!.State);
    }

    [Fact]
    public async Task SettleCancellationAsync_KeepsACardHold_ForALateCancellation_SoStaffCanCharge()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(SettleCancellationAsync_KeepsACardHold_ForALateCancellation_SoStaffCanCharge));
        SeedCardHoldPolicy(db);
        Booking booking = SeedSecuredBooking(db, GuestPaymentMode.CardHold, BookingPaymentState.Held, DateTime.UtcNow.AddHours(2));
        var gateway = new FakeGateway();
        BookingPaymentService payments = CreatePayments(db, gateway);

        await CreateServiceWithPayments(db, payments).CancelBookingAsync("PAY-1", "guest@example.com");
        await payments.ChargeAsync(booking.Id);

        Assert.Empty(gateway.ReleasedCards);
        Assert.Equal(BookingPaymentState.Charged, (await db.Bookings.SingleAsync()).Payment!.State);
    }

    [Fact]
    public async Task ChargeAsync_ChargesANoShow()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(ChargeAsync_ChargesANoShow));
        SeedCardHoldPolicy(db);
        Booking booking = SeedSecuredBooking(db, GuestPaymentMode.CardHold, BookingPaymentState.Held, DateTime.UtcNow.AddHours(-1));
        booking.Status = BookingStatus.NoShow;
        db.SaveChanges();
        var gateway = new FakeGateway();

        await CreatePayments(db, gateway).ChargeAsync(booking.Id);

        BookingPayment payment = (await db.Bookings.SingleAsync()).Payment!;
        Assert.Equal(BookingPaymentState.Charged, payment.State);
        Assert.Equal("pi_fee", payment.PaymentIntentId);
    }

    [Fact]
    public async Task ChargeAsync_RecordsACardThatNeedsAuthentication()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(ChargeAsync_RecordsACardThatNeedsAuthentication));
        SeedCardHoldPolicy(db);
        Booking booking = SeedSecuredBooking(db, GuestPaymentMode.CardHold, BookingPaymentState.Held, DateTime.UtcNow.AddHours(-1));
        booking.Status = BookingStatus.NoShow;
        db.SaveChanges();
        var gateway = new FakeGateway { Charge = new(false, "pi_3ds", BookingPayment.AuthenticationRequired) };

        await CreatePayments(db, gateway).ChargeAsync(booking.Id);

        BookingPayment payment = (await db.Bookings.SingleAsync()).Payment!;
        Assert.Equal(BookingPaymentState.ChargeFailed, payment.State);
        Assert.Equal(BookingPayment.AuthenticationRequired, payment.FailureCode);
    }

    [Fact]
    public async Task ChargeAsync_Refuses_BeforeTheBookingIsANoShow()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(ChargeAsync_Refuses_BeforeTheBookingIsANoShow));
        SeedCardHoldPolicy(db);
        Booking booking = SeedSecuredBooking(db, GuestPaymentMode.CardHold, BookingPaymentState.Held, DateTime.UtcNow.AddHours(-1));
        var gateway = new FakeGateway();

        ConflictException ex = await Assert.ThrowsAsync<ConflictException>(() => CreatePayments(db, gateway).ChargeAsync(booking.Id));

        Assert.Equal(ErrorCodes.PaymentNotChargeable, ex.Code);
        Assert.Equal(0, gateway.Charges);
    }

    [Fact]
    public async Task ReleaseAsync_RefundsAPaidDeposit()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(ReleaseAsync_RefundsAPaidDeposit));
        SeedCardHoldPolicy(db, GuestPaymentMode.Deposit);
        Booking booking = SeedSecuredBooking(db, GuestPaymentMode.Deposit, BookingPaymentState.Paid, DateTime.UtcNow.AddHours(-1));
        var gateway = new FakeGateway();

        await CreatePayments(db, gateway).ReleaseAsync(booking.Id);

        Assert.Equal(["pi_deposit"], gateway.Refunded);
        Assert.Equal(BookingPaymentState.Refunded, (await db.Bookings.SingleAsync()).Payment!.State);
    }

    [Fact]
    public async Task ReleaseAsync_Refuses_AChargedFee()
    {
        using AppDbContext db = TestDbFactory.Create(nameof(ReleaseAsync_Refuses_AChargedFee));
        SeedCardHoldPolicy(db);
        Booking booking = SeedSecuredBooking(db, GuestPaymentMode.CardHold, BookingPaymentState.Charged, DateTime.UtcNow.AddHours(-1));

        ConflictException ex = await Assert.ThrowsAsync<ConflictException>(() => CreatePayments(db, new FakeGateway()).ReleaseAsync(booking.Id));

        Assert.Equal(ErrorCodes.PaymentNotReleasable, ex.Code);
    }
}
