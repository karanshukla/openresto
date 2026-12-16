namespace OpenRestoApi.Core.Domain;

/// <summary>What a location asks of a guest booking online, before the booking is confirmed.</summary>
public enum GuestPaymentMode
{
    None,

    /// <summary>A card is saved (a Stripe SetupIntent) and only charged if staff charge the no-show fee.</summary>
    CardHold,

    /// <summary>The amount is taken at booking and deducted from the bill or refunded.</summary>
    Deposit,
}

public enum BookingPaymentState
{
    /// <summary>The guest has not finished the payment step; the booking is not confirmed yet.</summary>
    Pending,
    Held,
    Paid,
    Released,
    Refunded,
    Charged,
    ChargeFailed,
}

/// <summary>
/// The card hold or deposit behind one booking. Amount and cutoff are copied from the location's
/// policy when the guest books, so a later policy change never alters what they agreed to.
/// </summary>
public class BookingPayment
{
    public const int MaxEnumLength = 16;
    public const int MaxStripeIdLength = 255;
    public const int MaxCheckoutUrlLength = 2048;
    public const int MaxFailureCodeLength = 64;

    /// <summary>Stripe's decline code for an off-session charge the card issuer wants the guest to approve.</summary>
    public const string AuthenticationRequired = "authentication_required";

    public int Id { get; set; }
    public int BookingId { get; set; }
    public Booking Booking { get; set; } = null!;

    public GuestPaymentMode Mode { get; set; }
    public BookingPaymentState State { get; set; }

    /// <summary>In the currency's minor unit (cents), as Stripe takes it.</summary>
    public long Amount { get; set; }

    /// <summary>Lower-case ISO 4217 code, as Stripe takes it.</summary>
    public string Currency { get; set; } = string.Empty;

    public int CancellationCutoffHours { get; set; }

    public string? CheckoutSessionId { get; set; }
    public string? CheckoutUrl { get; set; }
    public string? CustomerId { get; set; }
    public string? PaymentMethodId { get; set; }

    /// <summary>The deposit's PaymentIntent, or the no-show charge's once one is made.</summary>
    public string? PaymentIntentId { get; set; }

    public string? FailureCode { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }

    /// <summary>
    /// True when a cancellation at <paramref name="cancelledAtUtc"/> came inside the cutoff before
    /// <paramref name="bookingStartUtc"/>, which keeps the card hold or deposit for staff to settle.
    /// </summary>
    /// <seealso>BookingPaymentTests.IsLateCancellation_False_AtTheCutoff</seealso>
    /// <seealso>BookingPaymentTests.IsLateCancellation_True_JustInsideTheCutoff</seealso>
    public bool IsLateCancellation(DateTime bookingStartUtc, DateTime cancelledAtUtc)
        => cancelledAtUtc > bookingStartUtc.AddHours(-CancellationCutoffHours);

    /// <summary>
    /// True when staff may charge the no-show fee to the saved card: a card hold not yet charged or
    /// released, on a no-show or a cancellation inside the cutoff. A failed charge can be retried.
    /// </summary>
    /// <seealso>BookingPaymentTests.CanCharge_ANoShow</seealso>
    /// <seealso>BookingPaymentTests.CanCharge_ALateCancellation</seealso>
    /// <seealso>BookingPaymentTests.CannotCharge_ACancellationBeforeTheCutoff</seealso>
    /// <seealso>BookingPaymentTests.CannotCharge_ABookingStillOnTheBook</seealso>
    public bool CanCharge(Booking booking)
    {
        if (Mode != GuestPaymentMode.CardHold || State is not (BookingPaymentState.Held or BookingPaymentState.ChargeFailed))
        {
            return false;
        }

        if (booking.Status == BookingStatus.NoShow)
        {
            return true;
        }

        return booking.IsCancelled && booking.CancelledAt is DateTime cancelledAt
            && IsLateCancellation(booking.Date, cancelledAt);
    }

    /// <summary>True when staff can waive the hold or refund the deposit.</summary>
    public bool CanRelease
        => State is BookingPaymentState.Held or BookingPaymentState.ChargeFailed or BookingPaymentState.Paid;
}
