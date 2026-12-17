using OpenRestoApi.Core.Domain;

namespace OpenRestoApi.Core.Application.DTOs;

/// <summary>A location's card-hold or deposit policy. Amounts are in the currency's minor unit (cents).</summary>
public class PaymentPolicyDto
{
    /// <summary><c>None</c>, <c>CardHold</c> or <c>Deposit</c>.</summary>
    public string Mode { get; set; } = nameof(GuestPaymentMode.None);

    public long AmountPerGuest { get; set; }
    public long FlatAmount { get; set; }

    /// <summary>ISO 4217 code, e.g. <c>eur</c>. Required unless <see cref="Mode"/> is <c>None</c>.</summary>
    public string? Currency { get; set; }

    /// <summary>Parties smaller than this book without paying. Null applies the policy to every party.</summary>
    public int? MinPartySize { get; set; }

    public int CancellationCutoffHours { get; set; } = GuestPaymentPolicy.DefaultCutoffHours;

    public static PaymentPolicyDto From(Restaurant r) => new()
    {
        Mode = r.PaymentMode.ToString(),
        AmountPerGuest = r.PaymentAmountPerGuest,
        FlatAmount = r.PaymentFlatAmount,
        Currency = r.PaymentCurrency,
        MinPartySize = r.PaymentMinPartySize,
        CancellationCutoffHours = r.CancellationCutoffHours,
    };
}
