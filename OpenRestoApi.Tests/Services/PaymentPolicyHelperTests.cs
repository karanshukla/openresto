using OpenRestoApi.Core.Application.DTOs;
using OpenRestoApi.Core.Application.Exceptions;
using OpenRestoApi.Core.Application.Services;
using OpenRestoApi.Core.Application.Utilities;
using OpenRestoApi.Core.Domain;

namespace OpenRestoApi.Tests.Services;

public class PaymentPolicyHelperTests
{
    private static PaymentPolicyDto CardHold() => new()
    {
        Mode = "CardHold",
        AmountPerGuest = 6000,
        Currency = "EUR",
        CancellationCutoffHours = 8,
    };

    [Fact]
    public void Apply_AcceptsAPerGuestFee()
    {
        var restaurant = new Restaurant();

        PaymentPolicyHelper.Apply(restaurant, CardHold());

        Assert.Equal(GuestPaymentMode.CardHold, restaurant.PaymentMode);
        Assert.Equal(6000, restaurant.PaymentAmountPerGuest);
        Assert.Equal("eur", restaurant.PaymentCurrency);
        Assert.Equal(8, restaurant.CancellationCutoffHours);
    }

    [Fact]
    public void Apply_RejectsAPolicyThatChargesNothing()
    {
        PaymentPolicyDto policy = CardHold();
        policy.AmountPerGuest = 0;

        ValidationException ex = Assert.Throws<ValidationException>(() => PaymentPolicyHelper.Apply(new Restaurant(), policy));
        Assert.Equal(ErrorCodes.RestaurantPaymentPolicyInvalid, ex.Code);
    }

    [Theory]
    [InlineData("euro")]
    [InlineData("€")]
    public void Apply_RejectsAnUnknownCurrency(string currency)
    {
        PaymentPolicyDto policy = CardHold();
        policy.Currency = currency;

        Assert.Throws<ValidationException>(() => PaymentPolicyHelper.Apply(new Restaurant(), policy));
    }

    [Fact]
    public void Apply_RequiresACurrency_ForAnyModeButNone()
    {
        PaymentPolicyDto policy = CardHold();
        policy.Currency = null;

        Assert.Throws<ValidationException>(() => PaymentPolicyHelper.Apply(new Restaurant(), policy));
    }

    [Fact]
    public void Apply_None_KeepsTheAmountsForLater()
    {
        var restaurant = new Restaurant();
        PaymentPolicyDto policy = CardHold();
        policy.Mode = "None";

        PaymentPolicyHelper.Apply(restaurant, policy);

        Assert.Equal(GuestPaymentMode.None, restaurant.PaymentMode);
        Assert.Equal(6000, restaurant.PaymentAmountPerGuest);
    }

    [Theory]
    [InlineData(PaymentPolicyHelper.MaxCutoffHours, true)]
    [InlineData(PaymentPolicyHelper.MaxCutoffHours + 1, false)]
    public void Apply_BoundsTheCutoffAtThirtyDays(int hours, bool accepted)
    {
        PaymentPolicyDto policy = CardHold();
        policy.CancellationCutoffHours = hours;

        Exception? ex = Record.Exception(() => PaymentPolicyHelper.Apply(new Restaurant(), policy));
        Assert.Equal(accepted, ex is null);
    }

    [Theory]
    [InlineData("Nope")]
    [InlineData("3")]
    public void Apply_RejectsAnUnknownMode(string mode)
    {
        PaymentPolicyDto policy = CardHold();
        policy.Mode = mode;

        Assert.Throws<ValidationException>(() => PaymentPolicyHelper.Apply(new Restaurant(), policy));
    }
}
