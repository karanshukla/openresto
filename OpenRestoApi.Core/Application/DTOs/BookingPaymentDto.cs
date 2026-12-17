using OpenRestoApi.Core.Domain;

namespace OpenRestoApi.Core.Application.DTOs;

public class BookingPaymentDto
{
    /// <summary><c>CardHold</c> or <c>Deposit</c>.</summary>
    public string Mode { get; set; } = string.Empty;

    /// <summary><c>Pending</c>, <c>Held</c>, <c>Paid</c>, <c>Released</c>, <c>Refunded</c>, <c>Charged</c> or <c>ChargeFailed</c>.</summary>
    public string State { get; set; } = string.Empty;

    /// <summary>In the currency's minor unit (cents).</summary>
    public long Amount { get; set; }

    public string Currency { get; set; } = string.Empty;
    public int CancellationCutoffHours { get; set; }

    /// <summary>Where the guest finishes paying, while <see cref="State"/> is <c>Pending</c>.</summary>
    public string? CheckoutUrl { get; set; }

    /// <summary>Stripe's decline code for a failed no-show charge; <c>authentication_required</c> when the card issuer wants the guest to approve it.</summary>
    public string? FailureCode { get; set; }

    /// <summary>Staff only: the no-show or late-cancellation fee can be charged now.</summary>
    public bool CanCharge { get; set; }

    /// <summary>Staff only: the hold can be waived or the deposit refunded now.</summary>
    public bool CanRelease { get; set; }

    public static BookingPaymentDto? For(Booking booking, bool forStaff = false)
    {
        if (booking.Payment is not BookingPayment p)
        {
            return null;
        }

        return new BookingPaymentDto
        {
            Mode = p.Mode.ToString(),
            State = p.State.ToString(),
            Amount = p.Amount,
            Currency = p.Currency,
            CancellationCutoffHours = p.CancellationCutoffHours,
            CheckoutUrl = p.State == BookingPaymentState.Pending ? p.CheckoutUrl : null,
            FailureCode = p.FailureCode,
            CanCharge = forStaff && p.CanCharge(booking),
            CanRelease = forStaff && p.CanRelease,
        };
    }
}
