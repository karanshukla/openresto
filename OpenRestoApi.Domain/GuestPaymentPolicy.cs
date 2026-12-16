namespace OpenRestoApi.Core.Domain;

/// <summary>What one booking owes under its location's policy.</summary>
public sealed record PaymentRequirement(GuestPaymentMode Mode, long Amount, string Currency, int CancellationCutoffHours);

public static class GuestPaymentPolicy
{
    public const int DefaultCutoffHours = 24;

    /// <summary>
    /// The card hold or deposit a party of <paramref name="seats"/> owes at <paramref name="restaurant"/>,
    /// or null when the location asks for none, the party is under its minimum, or the amount is zero.
    /// </summary>
    /// <seealso>GuestPaymentPolicyTests.For_ChargesPerGuestPlusTheFlatAmount</seealso>
    /// <seealso>GuestPaymentPolicyTests.For_IsNull_BelowTheMinimumPartySize</seealso>
    /// <seealso>GuestPaymentPolicyTests.For_Applies_AtTheMinimumPartySize</seealso>
    public static PaymentRequirement? For(Restaurant restaurant, int seats)
    {
        if (restaurant.PaymentMode == GuestPaymentMode.None || string.IsNullOrEmpty(restaurant.PaymentCurrency))
        {
            return null;
        }

        if (restaurant.PaymentMinPartySize is int min && seats < min)
        {
            return null;
        }

        long amount = (restaurant.PaymentAmountPerGuest * seats) + restaurant.PaymentFlatAmount;
        return amount > 0
            ? new PaymentRequirement(restaurant.PaymentMode, amount, restaurant.PaymentCurrency, restaurant.CancellationCutoffHours)
            : null;
    }
}
