using System.Text.RegularExpressions;
using OpenRestoApi.Core.Application.DTOs;
using OpenRestoApi.Core.Application.Exceptions;
using OpenRestoApi.Core.Application.Utilities;
using OpenRestoApi.Core.Domain;

namespace OpenRestoApi.Core.Application.Services;

/// <summary>Validates a location's payment policy on its way in; <see cref="GuestPaymentPolicy"/> reads it.</summary>
public static partial class PaymentPolicyHelper
{
    /// <summary>10,000.00 in a two-decimal currency: well past any table fee, short of a typo's extra zeros.</summary>
    public const long MaxAmount = 1_000_000;
    public const int MaxCutoffHours = 30 * 24;
    public const int MaxMinPartySize = BookingLimits.MaxSeats;

    /// <seealso>PaymentPolicyHelperTests.Apply_RejectsAPolicyThatChargesNothing</seealso>
    /// <seealso>PaymentPolicyHelperTests.Apply_AcceptsAPerGuestFee</seealso>
    /// <seealso>PaymentPolicyHelperTests.Apply_RejectsAnUnknownCurrency</seealso>
    /// <seealso>PaymentPolicyHelperTests.Apply_None_KeepsTheAmountsForLater</seealso>
    public static void Apply(Restaurant restaurant, PaymentPolicyDto policy)
    {
        if (!Enum.TryParse(policy.Mode, ignoreCase: false, out GuestPaymentMode mode) || !Enum.IsDefined(mode))
        {
            throw Invalid("Mode must be None, CardHold or Deposit.");
        }

        if (policy.AmountPerGuest is < 0 or > MaxAmount || policy.FlatAmount is < 0 or > MaxAmount)
        {
            throw Invalid($"Amounts must be between 0 and {MaxAmount} in the currency's smallest unit.");
        }

        if (policy.CancellationCutoffHours is < 0 or > MaxCutoffHours)
        {
            throw Invalid($"The cancellation cutoff must be between 0 and {MaxCutoffHours} hours.");
        }

        if (policy.MinPartySize is < 1 or > MaxMinPartySize)
        {
            throw Invalid($"The minimum party size must be between 1 and {MaxMinPartySize}.");
        }

        string? currency = string.IsNullOrWhiteSpace(policy.Currency) ? null : policy.Currency.Trim().ToLowerInvariant();
        if (currency is not null && !CurrencyCode().IsMatch(currency))
        {
            throw Invalid("Currency must be a three-letter ISO 4217 code, such as eur.");
        }

        if (mode != GuestPaymentMode.None)
        {
            if (currency is null)
            {
                throw Invalid("Choose the currency to charge in.");
            }

            if (policy.AmountPerGuest + policy.FlatAmount <= 0)
            {
                throw Invalid("Set an amount per guest, a flat amount, or both.");
            }
        }

        restaurant.PaymentMode = mode;
        restaurant.PaymentAmountPerGuest = policy.AmountPerGuest;
        restaurant.PaymentFlatAmount = policy.FlatAmount;
        restaurant.PaymentCurrency = currency;
        restaurant.PaymentMinPartySize = policy.MinPartySize;
        restaurant.CancellationCutoffHours = policy.CancellationCutoffHours;
    }

    private static ValidationException Invalid(string message)
        => new(message) { Code = ErrorCodes.RestaurantPaymentPolicyInvalid };

    [GeneratedRegex("^[a-z]{3}$")]
    private static partial Regex CurrencyCode();
}
