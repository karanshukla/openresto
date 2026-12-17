using OpenRestoApi.Core.Domain;

namespace OpenRestoApi.Tests.Domain;

public class BookingPaymentTests
{
    private static readonly DateTime Sitting = new(2026, 12, 20, 19, 0, 0, DateTimeKind.Utc);

    private static BookingPayment Hold(BookingPaymentState state = BookingPaymentState.Held) => new()
    {
        Mode = GuestPaymentMode.CardHold,
        State = state,
        Amount = 6000,
        Currency = "eur",
        CancellationCutoffHours = 8,
    };

    private static Booking BookingWith(BookingPayment payment) => new() { Date = Sitting, Payment = payment };

    [Fact]
    public void IsLateCancellation_False_AtTheCutoff()
        => Assert.False(Hold().IsLateCancellation(Sitting, Sitting.AddHours(-8)));

    [Fact]
    public void IsLateCancellation_True_JustInsideTheCutoff()
        => Assert.True(Hold().IsLateCancellation(Sitting, Sitting.AddHours(-8).AddMinutes(1)));

    [Fact]
    public void CanCharge_ANoShow()
    {
        BookingPayment payment = Hold();
        Booking booking = BookingWith(payment);
        booking.Status = BookingStatus.NoShow;

        Assert.True(payment.CanCharge(booking));
    }

    [Fact]
    public void CanCharge_ALateCancellation()
    {
        BookingPayment payment = Hold();
        Booking booking = BookingWith(payment);
        booking.IsCancelled = true;
        booking.CancelledAt = Sitting.AddHours(-2);

        Assert.True(payment.CanCharge(booking));
    }

    [Fact]
    public void CannotCharge_ACancellationBeforeTheCutoff()
    {
        BookingPayment payment = Hold();
        Booking booking = BookingWith(payment);
        booking.IsCancelled = true;
        booking.CancelledAt = Sitting.AddHours(-9);

        Assert.False(payment.CanCharge(booking));
    }

    [Fact]
    public void CannotCharge_ABookingStillOnTheBook()
    {
        BookingPayment payment = Hold();

        Assert.False(payment.CanCharge(BookingWith(payment)));
    }

    [Theory]
    [InlineData(BookingPaymentState.ChargeFailed, true)]
    [InlineData(BookingPaymentState.Charged, false)]
    [InlineData(BookingPaymentState.Released, false)]
    [InlineData(BookingPaymentState.Pending, false)]
    public void CanCharge_RetriesAFailedCharge_ButNeverChargesTwice(BookingPaymentState state, bool expected)
    {
        BookingPayment payment = Hold(state);
        Booking booking = BookingWith(payment);
        booking.Status = BookingStatus.NoShow;

        Assert.Equal(expected, payment.CanCharge(booking));
    }

    [Fact]
    public void CannotCharge_ADeposit()
    {
        BookingPayment payment = Hold(BookingPaymentState.Paid);
        payment.Mode = GuestPaymentMode.Deposit;
        Booking booking = BookingWith(payment);
        booking.Status = BookingStatus.NoShow;

        Assert.False(payment.CanCharge(booking));
    }
}
