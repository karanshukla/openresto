using OpenRestoApi.Core.Domain;

namespace OpenRestoApi.Core.Application.Interfaces;

public sealed record CheckoutRequest(
    GuestPaymentMode Mode,
    long Amount,
    string Currency,
    string? CustomerEmail,
    string? CustomerName,
    string BookingRef,
    string Description,
    string ReturnUrl,
    DateTime ExpiresAtUtc);

public sealed record CheckoutSession(string SessionId, string Url, string CustomerId);

/// <summary>What a completed checkout left behind: the saved card for a hold, the PaymentIntent for a deposit.</summary>
public sealed record CompletedCheckout(string? PaymentMethodId, string? PaymentIntentId);

public sealed record ChargeResult(bool Succeeded, string? PaymentIntentId, string? FailureCode);

public enum PaymentWebhookKind { Ignored, CheckoutCompleted, CheckoutExpired }

public sealed record PaymentWebhookEvent(PaymentWebhookKind Kind, string? CheckoutSessionId);

/// <summary>
/// The payment provider (Stripe). Lives behind an interface so Core keeps no SDK reference and
/// the booking rules can be tested without the network.
/// </summary>
public interface IPaymentGateway
{
    Task<CheckoutSession> StartCheckoutAsync(CheckoutRequest request, CancellationToken ct = default);

    /// <summary>Reads back a checkout the webhook said completed, or null when it has not been paid.</summary>
    Task<CompletedCheckout?> GetCompletedCheckoutAsync(string checkoutSessionId, CancellationToken ct = default);

    Task ExpireCheckoutAsync(string checkoutSessionId, CancellationToken ct = default);

    /// <summary>Charges a saved card with the guest away. Declines come back as a failed result, not an exception.</summary>
    Task<ChargeResult> ChargeSavedCardAsync(
        string customerId, string paymentMethodId, long amount, string currency, string description,
        string idempotencyKey, CancellationToken ct = default);

    Task RefundAsync(string paymentIntentId, string idempotencyKey, CancellationToken ct = default);

    /// <summary>Detaches a saved card so it can no longer be charged.</summary>
    Task ReleaseCardAsync(string paymentMethodId, CancellationToken ct = default);

    /// <summary>Verifies the signature and reads the event; throws <see cref="InvalidOperationException"/> on a bad signature.</summary>
    PaymentWebhookEvent ParseWebhook(string body, string signatureHeader);
}
