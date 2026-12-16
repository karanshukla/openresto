using CustomAccessibility.Attributes;
using Microsoft.Extensions.Options;
using OpenRestoApi.Core.Application.Interfaces;
using OpenRestoApi.Core.Application.Settings;
using OpenRestoApi.Core.Domain;
using Stripe;
using Stripe.Checkout;

namespace OpenRestoApi.Infrastructure.Payments;

/// <summary>
/// Stripe Checkout for the guest's payment step, so 3-D Secure, wallets and the card form are
/// Stripe's hosted page on web and in the native app alike, and no card data reaches OpenResto.
/// Cards only: a delayed method (SEPA debit) would leave the booking unconfirmed past the
/// abandoned-checkout sweep.
/// </summary>
[OnlyAccessibleBy("OpenRestoApi.Extensions.ServiceCollectionExtensions")]
[ExternalAccessAllowed]
internal sealed class StripePaymentGateway(IOptions<StripeSettings> options) : IPaymentGateway
{
    private const string BookingRefMetadata = "booking_ref";

    private readonly StripeSettings _settings = options.Value;
    private readonly Lazy<StripeClient> _client = new(() => new StripeClient(options.Value.SecretKey));

    private StripeClient Client => _client.Value;

    public async Task<CheckoutSession> StartCheckoutAsync(CheckoutRequest request, CancellationToken ct = default)
    {
        Dictionary<string, string> metadata = new() { [BookingRefMetadata] = request.BookingRef };

        Customer customer = await Client.V1.Customers.CreateAsync(new CustomerCreateOptions
        {
            Email = request.CustomerEmail,
            Name = request.CustomerName,
            Metadata = metadata,
        }, cancellationToken: ct);

        SessionCreateOptions session = new()
        {
            Customer = customer.Id,
            ClientReferenceId = request.BookingRef,
            Metadata = metadata,
            SuccessUrl = request.ReturnUrl,
            CancelUrl = request.ReturnUrl,
            ExpiresAt = request.ExpiresAtUtc,
        };

        // Not a typed option on SessionCreateOptions in this SDK line; the API still takes it.
        session.AddExtraParam("payment_method_types[0]", "card");

        if (request.Mode == GuestPaymentMode.Deposit)
        {
            session.Mode = "payment";
            session.LineItems =
            [
                new SessionLineItemOptions
                {
                    Quantity = 1,
                    PriceData = new SessionLineItemPriceDataOptions
                    {
                        Currency = request.Currency,
                        UnitAmount = request.Amount,
                        ProductData = new SessionLineItemPriceDataProductDataOptions { Name = request.Description },
                    },
                },
            ];
            session.PaymentIntentData = new SessionPaymentIntentDataOptions
            {
                Description = request.Description,
                Metadata = metadata,
            };
        }
        else
        {
            session.Mode = "setup";
            session.SetupIntentData = new SessionSetupIntentDataOptions
            {
                Description = request.Description,
                Metadata = metadata,
            };
        }

        Session created = await Client.V1.Checkout.Sessions.CreateAsync(session, cancellationToken: ct);
        return new CheckoutSession(created.Id, created.Url, customer.Id);
    }

    public async Task<CompletedCheckout?> GetCompletedCheckoutAsync(string checkoutSessionId, CancellationToken ct = default)
    {
        Session session = await Client.V1.Checkout.Sessions.GetAsync(checkoutSessionId, new SessionGetOptions
        {
            Expand = ["setup_intent"],
        }, cancellationToken: ct);

        if (session.Status != "complete")
        {
            return null;
        }

        return session.Mode == "setup"
            ? session.SetupIntent?.PaymentMethodId is string card ? new CompletedCheckout(card, null) : null
            : session.PaymentStatus == "paid" ? new CompletedCheckout(null, session.PaymentIntentId) : null;
    }

    public Task ExpireCheckoutAsync(string checkoutSessionId, CancellationToken ct = default)
        => Client.V1.Checkout.Sessions.ExpireAsync(checkoutSessionId, cancellationToken: ct);

    public async Task<ChargeResult> ChargeSavedCardAsync(
        string customerId, string paymentMethodId, long amount, string currency, string description,
        string idempotencyKey, CancellationToken ct = default)
    {
        try
        {
            PaymentIntent intent = await Client.V1.PaymentIntents.CreateAsync(new PaymentIntentCreateOptions
            {
                Amount = amount,
                Currency = currency,
                Customer = customerId,
                PaymentMethod = paymentMethodId,
                Description = description,
                OffSession = true,
                Confirm = true,
            }, new RequestOptions { IdempotencyKey = idempotencyKey }, ct);

            return intent.Status == "succeeded"
                ? new ChargeResult(true, intent.Id, null)
                : new ChargeResult(false, intent.Id, BookingPayment.AuthenticationRequired);
        }
        catch (StripeException ex) when (ex.StripeError is { Type: "card_error" } error)
        {
            return new ChargeResult(false, error.PaymentIntent?.Id, error.DeclineCode ?? error.Code);
        }
    }

    public async Task RefundAsync(string paymentIntentId, string idempotencyKey, CancellationToken ct = default)
        => await Client.V1.Refunds.CreateAsync(
            new RefundCreateOptions { PaymentIntent = paymentIntentId },
            new RequestOptions { IdempotencyKey = idempotencyKey }, ct);

    public async Task ReleaseCardAsync(string paymentMethodId, CancellationToken ct = default)
        => await Client.V1.PaymentMethods.DetachAsync(paymentMethodId, cancellationToken: ct);

    public PaymentWebhookEvent ParseWebhook(string body, string signatureHeader)
    {
        Event stripeEvent;
        try
        {
            stripeEvent = EventUtility.ConstructEvent(body, signatureHeader, _settings.WebhookSecret, throwOnApiVersionMismatch: false);
        }
        catch (StripeException ex)
        {
            throw new InvalidOperationException("The Stripe webhook signature did not verify.", ex);
        }

        PaymentWebhookKind kind = stripeEvent.Type switch
        {
            EventTypes.CheckoutSessionCompleted => PaymentWebhookKind.CheckoutCompleted,
            EventTypes.CheckoutSessionExpired => PaymentWebhookKind.CheckoutExpired,
            _ => PaymentWebhookKind.Ignored,
        };

        return kind == PaymentWebhookKind.Ignored
            ? new PaymentWebhookEvent(kind, null)
            : new PaymentWebhookEvent(kind, (stripeEvent.Data.Object as Session)?.Id);
    }
}
