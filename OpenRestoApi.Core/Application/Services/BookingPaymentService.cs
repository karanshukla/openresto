using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using OpenRestoApi.Core.Application.Exceptions;
using OpenRestoApi.Core.Application.Interfaces;
using OpenRestoApi.Core.Application.Settings;
using OpenRestoApi.Core.Application.Utilities;
using OpenRestoApi.Core.Domain;

namespace OpenRestoApi.Core.Application.Services;

/// <summary>
/// Card holds and deposits taken through the restaurant's own Stripe account (#516). A guest
/// booking that owes one is written with a <see cref="BookingPaymentState.Pending"/> payment,
/// which reserves its table while the guest is in Stripe Checkout; the webhook confirms it.
/// </summary>
public class BookingPaymentService(
    IBookingPaymentRepository payments,
    IPaymentGateway gateway,
    IOptions<StripeSettings> stripeOptions,
    BrandService brandService,
    ISystemClock clock,
    ILogger<BookingPaymentService> logger,
    IAuditScope? audit = null)
{
    /// <summary>The shortest expiry Stripe accepts on a Checkout Session.</summary>
    public static readonly TimeSpan CheckoutLifetime = TimeSpan.FromMinutes(30);

    /// <summary>
    /// When an unpaid booking is deleted if Stripe's expiry webhook never arrived. Longer than
    /// <see cref="CheckoutLifetime"/> so a payment completed at the last second is not raced.
    /// </summary>
    public static readonly TimeSpan AbandonedAfter = TimeSpan.FromMinutes(60);

    private static readonly SemaphoreSlim _gate = new(1, 1);

    private readonly IAuditScope _audit = audit ?? NullAuditScope.Instance;

    public bool IsEnabled => stripeOptions.Value.IsConfigured;

    /// <summary>The hold or deposit a new online booking owes, or null when it owes none or Stripe is not configured.</summary>
    /// <seealso>BookingServiceTests.RequirementFor_IsNull_WhenStripeIsNotConfigured</seealso>
    public PaymentRequirement? RequirementFor(Restaurant restaurant, int seats)
        => IsEnabled ? GuestPaymentPolicy.For(restaurant, seats) : null;

    public BookingPayment NewPendingPayment(PaymentRequirement requirement)
    {
        DateTime now = clock.UtcNow;
        return new BookingPayment
        {
            Mode = requirement.Mode,
            State = BookingPaymentState.Pending,
            Amount = requirement.Amount,
            Currency = requirement.Currency,
            CancellationCutoffHours = requirement.CancellationCutoffHours,
            CreatedAt = now,
            UpdatedAt = now,
        };
    }

    /// <summary>
    /// Opens Stripe Checkout for a booking just written with a pending payment. When Stripe cannot
    /// be reached the booking is deleted again, so the guest is not left with a table they cannot pay for.
    /// </summary>
    /// <seealso>BookingServiceTests.StartCheckoutAsync_DeletesTheBooking_WhenStripeFails</seealso>
    public async Task StartCheckoutAsync(Booking booking, Restaurant restaurant)
    {
        BookingPayment payment = booking.Payment
            ?? throw new InvalidOperationException("The booking owes no payment.");
        string returnUrl = BookingLinks.Confirmation(brandService.GetWebsiteUrl(await brandService.GetAsync()), booking);

        CheckoutSession session;
        try
        {
            session = await gateway.StartCheckoutAsync(new CheckoutRequest(
                payment.Mode, payment.Amount, payment.Currency, booking.CustomerEmail, booking.CustomerName,
                booking.BookingRef, $"{restaurant.Name} · {booking.BookingRef}", returnUrl,
                clock.UtcNow.Add(CheckoutLifetime)));
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogError(ex, "Could not open Stripe Checkout for booking {BookingRef}", booking.BookingRef);
            await payments.DeleteBookingAsync(booking);
            throw new InfrastructureException("Payments are unavailable right now. Please try again shortly.")
            {
                Code = ErrorCodes.PaymentUnavailable,
            };
        }

        payment.CheckoutSessionId = session.SessionId;
        payment.CheckoutUrl = session.Url;
        payment.CustomerId = session.CustomerId;
        payment.UpdatedAt = clock.UtcNow;
        await payments.SaveChangesAsync();
    }

    /// <summary>
    /// Applies one verified Stripe event. Returns the booking a completed checkout just confirmed,
    /// so the caller can announce it; every replay of the same event returns null.
    /// </summary>
    /// <seealso>BookingServiceTests.HandleWebhookAsync_ConfirmsACardHold</seealso>
    /// <seealso>BookingServiceTests.HandleWebhookAsync_ConfirmsOnlyOnce_OnARetry</seealso>
    /// <seealso>BookingServiceTests.HandleWebhookAsync_DeletesTheBooking_WhenCheckoutExpires</seealso>
    public async Task<Booking?> HandleWebhookAsync(string body, string signatureHeader)
    {
        PaymentWebhookEvent webhook = gateway.ParseWebhook(body, signatureHeader);
        if (webhook.CheckoutSessionId is not string sessionId)
        {
            return null;
        }

        await _gate.WaitAsync();
        try
        {
            Booking? booking = await payments.GetBookingByCheckoutSessionAsync(sessionId);
            if (booking?.Payment is not { State: BookingPaymentState.Pending } payment)
            {
                return null;
            }

            return webhook.Kind switch
            {
                PaymentWebhookKind.CheckoutCompleted => await ConfirmIfPaidAsync(booking, payment),
                PaymentWebhookKind.CheckoutExpired => await AbandonAsync(booking, payment),
                _ => null,
            };
        }
        finally
        {
            _gate.Release();
        }
    }

    /// <summary>Records a checkout Stripe says was completed. Returns the booking when that confirms it.</summary>
    private async Task<Booking?> ConfirmIfPaidAsync(Booking booking, BookingPayment payment)
    {
        CompletedCheckout? completed = payment.CheckoutSessionId is string sessionId
            ? await gateway.GetCompletedCheckoutAsync(sessionId)
            : null;
        if (completed is null)
        {
            return null;
        }

        payment.PaymentMethodId = completed.PaymentMethodId;
        payment.PaymentIntentId = completed.PaymentIntentId;
        payment.State = payment.Mode == GuestPaymentMode.Deposit ? BookingPaymentState.Paid : BookingPaymentState.Held;
        payment.CheckoutUrl = null;
        payment.UpdatedAt = clock.UtcNow;
        await payments.SaveChangesAsync();

        if (booking.CancelledAt is DateTime cancelledAt)
        {
            await ReturnUnlessLateAsync(booking, payment, cancelledAt);
            return null;
        }

        return booking;
    }

    /// <summary>Drops a booking that was never paid for. One already cancelled stays on record.</summary>
    private async Task<Booking?> AbandonAsync(Booking booking, BookingPayment payment)
    {
        if (!booking.IsCancelled)
        {
            await payments.DeleteBookingAsync(booking);
            return null;
        }

        payment.State = BookingPaymentState.Released;
        payment.CheckoutUrl = null;
        payment.UpdatedAt = clock.UtcNow;
        await payments.SaveChangesAsync();
        return null;
    }

    /// <summary>
    /// Settles a pending payment without waiting for its webhook. Expiring comes first: afterwards
    /// the guest can no longer pay, so what Stripe reports is final.
    /// </summary>
    private async Task<Booking?> CloseCheckoutAsync(Booking booking, BookingPayment payment)
    {
        await TryExpireCheckoutAsync(payment);
        Booking? confirmed = await ConfirmIfPaidAsync(booking, payment);
        return payment.State == BookingPaymentState.Pending ? await AbandonAsync(booking, payment) : confirmed;
    }

    /// <summary>
    /// Settles bookings whose Checkout webhook never came: unpaid ones are deleted, and paid ones are
    /// confirmed and returned for the caller to announce. One Stripe can't answer for waits for the next pass.
    /// </summary>
    /// <seealso>BookingServiceTests.ExpireAbandonedAsync_DeletesOnlyBookingsPastTheWindow</seealso>
    /// <seealso>BookingServiceTests.SweepAbandonedPaymentsAsync_ConfirmsAPaidBooking_WhoseWebhookNeverCame</seealso>
    /// <seealso>BookingServiceTests.ExpireAbandonedAsync_KeepsTheBooking_WhenStripeCannotBeReached</seealso>
    public async Task<List<Booking>> ExpireAbandonedAsync()
    {
        await _gate.WaitAsync();
        try
        {
            List<Booking> abandoned = await payments.GetAbandonedAsync(clock.UtcNow - AbandonedAfter);
            List<Booking> confirmed = [];
            foreach (Booking booking in abandoned)
            {
                try
                {
                    if (await CloseCheckoutAsync(booking, booking.Payment!) is Booking paid)
                    {
                        confirmed.Add(paid);
                    }
                }
                catch (Exception ex)
                {
                    logger.LogError(ex, "Could not settle the abandoned checkout for booking {BookingRef}", booking.BookingRef);
                }
            }

            return confirmed;
        }
        finally
        {
            _gate.Release();
        }
    }

    /// <summary>
    /// Settles the payment of a booking that was just cancelled, from any path: before the cutoff a
    /// card hold is released and a deposit refunded; inside it both are kept for staff to charge or
    /// waive. Never throws, so a Stripe outage cannot stop a guest cancelling.
    /// </summary>
    /// <seealso>BookingServiceTests.SettleCancellationAsync_RefundsADeposit_BeforeTheCutoff</seealso>
    /// <seealso>BookingServiceTests.SettleCancellationAsync_KeepsADeposit_InsideTheCutoff</seealso>
    /// <seealso>BookingServiceTests.SettleCancellationAsync_ReleasesACardHold_BeforeTheCutoff</seealso>
    /// <seealso>BookingServiceTests.SettleCancellationAsync_RefundsADeposit_PaidBeforeItsWebhookCame</seealso>
    /// <seealso>BookingServiceTests.SettleCancellationAsync_LeavesThePaymentToTheSweep_WhenStripeCannotBeReached</seealso>
    public async Task SettleCancellationAsync(Booking booking)
    {
        if (booking.Payment is not BookingPayment payment || booking.CancelledAt is not DateTime cancelledAt)
        {
            return;
        }

        await _gate.WaitAsync();
        try
        {
            if (payment.State != BookingPaymentState.Pending)
            {
                await ReturnUnlessLateAsync(booking, payment, cancelledAt);
                return;
            }

            try
            {
                await CloseCheckoutAsync(booking, payment);
            }
            catch (Exception ex)
            {
                logger.LogError(ex, "Could not settle the checkout for cancelled booking {BookingRef}", booking.BookingRef);
                payment.CheckoutUrl = null;
                await payments.SaveChangesAsync();
            }
        }
        finally
        {
            _gate.Release();
        }
    }

    private async Task ReturnUnlessLateAsync(Booking booking, BookingPayment payment, DateTime cancelledAt)
    {
        if (payment.IsLateCancellation(booking.Date, cancelledAt))
        {
            return;
        }

        try
        {
            await ReturnAsync(payment);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogError(ex, "Could not return the payment for cancelled booking {BookingRef}", booking.BookingRef);
            return;
        }

        payment.UpdatedAt = clock.UtcNow;
        await payments.SaveChangesAsync();
    }

    /// <summary>Charges the no-show or late-cancellation fee to the saved card. A decline is recorded, not thrown.</summary>
    /// <seealso>BookingServiceTests.ChargeAsync_ChargesANoShow</seealso>
    /// <seealso>BookingServiceTests.ChargeAsync_RecordsACardThatNeedsAuthentication</seealso>
    /// <seealso>BookingServiceTests.ChargeAsync_Refuses_BeforeTheBookingIsANoShow</seealso>
    public async Task ChargeAsync(int bookingId)
    {
        await _gate.WaitAsync();
        try
        {
            (Booking booking, BookingPayment payment) = await LoadAsync(bookingId);
            if (!payment.CanCharge(booking) || payment.CustomerId is null || payment.PaymentMethodId is null)
            {
                throw new ConflictException("This booking has no fee to charge.") { Code = ErrorCodes.PaymentNotChargeable };
            }

            ChargeResult result = await gateway.ChargeSavedCardAsync(
                payment.CustomerId, payment.PaymentMethodId, payment.Amount, payment.Currency,
                $"No-show fee · {booking.BookingRef}",
                $"booking-{booking.Id}-charge-{payment.UpdatedAt.Ticks}");

            payment.State = result.Succeeded ? BookingPaymentState.Charged : BookingPaymentState.ChargeFailed;
            payment.FailureCode = result.Succeeded ? null : result.FailureCode;
            payment.PaymentIntentId = result.PaymentIntentId ?? payment.PaymentIntentId;
            payment.UpdatedAt = clock.UtcNow;
            await payments.SaveChangesAsync();

            Describe(AuditActions.BookingPaymentCharge, booking, result.Succeeded
                ? $"Charged the no-show fee for booking {booking.BookingRef}"
                : $"No-show fee for booking {booking.BookingRef} was declined ({result.FailureCode})");
        }
        finally
        {
            _gate.Release();
        }
    }

    /// <summary>Waives a card hold or refunds a deposit, whenever staff decide to.</summary>
    /// <seealso>BookingServiceTests.ReleaseAsync_RefundsAPaidDeposit</seealso>
    /// <seealso>BookingServiceTests.ReleaseAsync_Refuses_AChargedFee</seealso>
    public async Task ReleaseAsync(int bookingId)
    {
        await _gate.WaitAsync();
        try
        {
            (Booking booking, BookingPayment payment) = await LoadAsync(bookingId);
            if (!payment.CanRelease)
            {
                throw new ConflictException("This booking has nothing to release or refund.") { Code = ErrorCodes.PaymentNotReleasable };
            }

            bool refund = payment.State == BookingPaymentState.Paid;
            try
            {
                await ReturnAsync(payment);
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                logger.LogError(ex, "Could not refund booking {BookingRef}", booking.BookingRef);
                throw new InfrastructureException("Stripe refused the refund. Try again, or refund it from the Stripe dashboard.")
                {
                    Code = ErrorCodes.PaymentRefundFailed,
                };
            }

            payment.UpdatedAt = clock.UtcNow;
            await payments.SaveChangesAsync();

            Describe(AuditActions.BookingPaymentRelease, booking, refund
                ? $"Refunded the deposit for booking {booking.BookingRef}"
                : $"Released the card hold for booking {booking.BookingRef}");
        }
        finally
        {
            _gate.Release();
        }
    }

    private async Task<(Booking, BookingPayment)> LoadAsync(int bookingId)
    {
        Booking booking = await payments.GetBookingAsync(bookingId)
            ?? throw new NotFoundException("Booking not found.") { Code = ErrorCodes.BookingNotFound };
        BookingPayment payment = booking.Payment
            ?? throw new NotFoundException("This booking has no card hold or deposit.") { Code = ErrorCodes.PaymentNotFound };
        return (booking, payment);
    }

    /// <summary>Gives a hold or deposit back: refunds what was paid, detaches a saved card.</summary>
    private async Task ReturnAsync(BookingPayment payment)
    {
        if (payment.State == BookingPaymentState.Paid && payment.PaymentIntentId is string intent)
        {
            await gateway.RefundAsync(intent, $"payment-{payment.Id}-refund");
            payment.State = BookingPaymentState.Refunded;
            return;
        }

        if (payment.State is BookingPaymentState.Held or BookingPaymentState.ChargeFailed)
        {
            if (payment.PaymentMethodId is string card)
            {
                await TryReleaseCardAsync(card);
            }

            payment.State = BookingPaymentState.Released;
            payment.FailureCode = null;
        }
    }

    private async Task TryReleaseCardAsync(string paymentMethodId)
    {
        try
        {
            await gateway.ReleaseCardAsync(paymentMethodId);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            // The hold is waived in our records either way; a card left attached is never charged.
            logger.LogWarning(ex, "Could not detach a released card from its Stripe customer");
        }
    }

    private async Task TryExpireCheckoutAsync(BookingPayment payment)
    {
        if (payment.CheckoutSessionId is not string sessionId)
        {
            return;
        }

        try
        {
            await gateway.ExpireCheckoutAsync(sessionId);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            logger.LogWarning(ex, "Could not expire Stripe Checkout session {SessionId}", sessionId);
        }
    }

    private void Describe(string action, Booking booking, string summary)
        => _audit.Describe(action, AuditTargets.Booking, AuditTargets.IdOf(booking.Id), booking.BookingRef, booking.RestaurantId, summary);
}
