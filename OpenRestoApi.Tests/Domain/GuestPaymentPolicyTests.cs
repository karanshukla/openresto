using OpenRestoApi.Core.Domain;

namespace OpenRestoApi.Tests.Domain;

public class GuestPaymentPolicyTests
{
    private static Restaurant Policy(GuestPaymentMode mode = GuestPaymentMode.CardHold, int? minParty = null) => new()
    {
        PaymentMode = mode,
        PaymentAmountPerGuest = 6000,
        PaymentFlatAmount = 500,
        PaymentCurrency = "eur",
        PaymentMinPartySize = minParty,
        CancellationCutoffHours = 8,
    };

    [Fact]
    public void For_ChargesPerGuestPlusTheFlatAmount()
    {
        PaymentRequirement? requirement = GuestPaymentPolicy.For(Policy(), seats: 4);

        Assert.Equal(new PaymentRequirement(GuestPaymentMode.CardHold, 24_500, "eur", 8), requirement);
    }

    [Fact]
    public void For_IsNull_WhenTheLocationAsksForNothing()
        => Assert.Null(GuestPaymentPolicy.For(Policy(GuestPaymentMode.None), seats: 4));

    [Fact]
    public void For_IsNull_BelowTheMinimumPartySize()
        => Assert.Null(GuestPaymentPolicy.For(Policy(minParty: 6), seats: 5));

    [Fact]
    public void For_Applies_AtTheMinimumPartySize()
        => Assert.NotNull(GuestPaymentPolicy.For(Policy(minParty: 6), seats: 6));

    [Fact]
    public void For_IsNull_WhenTheAmountIsZero()
    {
        Restaurant restaurant = Policy();
        restaurant.PaymentAmountPerGuest = 0;
        restaurant.PaymentFlatAmount = 0;

        Assert.Null(GuestPaymentPolicy.For(restaurant, seats: 2));
    }
}
