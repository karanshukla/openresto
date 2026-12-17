using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using OpenRestoApi.Core.Application.DTOs;
using OpenRestoApi.Core.Application.Services;
using OpenRestoApi.Core.Application.Utilities;
using OpenRestoApi.Infrastructure.Auth;

namespace OpenRestoApi.Controllers;

[ApiController]
public class PaymentsController(
    BookingService bookingService,
    BookingPaymentService payments,
    AdminService adminService,
    RestaurantManagementService restaurants,
    ILogger<PaymentsController> logger) : ControllerBase
{
    public const string StripeSignatureHeader = "Stripe-Signature";

    // Stripe calls this; it carries no auth beyond its signature, which the service verifies
    // before reading anything. A bad signature is a 400 so Stripe's dashboard shows the
    // misconfigured secret instead of retrying forever.
    [HttpPost("api/payments/stripe/webhook")]
    [AllowAnonymous]
    public async Task<IActionResult> StripeWebhook()
    {
        using var reader = new StreamReader(Request.Body);
        string body = await reader.ReadToEndAsync();

        try
        {
            bool enabled = await bookingService.HandlePaymentWebhookAsync(body, Request.Headers[StripeSignatureHeader].ToString());
            return enabled ? Ok() : NotFound();
        }
        catch (InvalidOperationException ex)
        {
            logger.LogWarning(ex, "Rejected a Stripe webhook");
            return BadRequest();
        }
    }

    [HttpPut("api/admin/restaurants/{id:int}/payment-policy")]
    [Authorize(Policy = AuthPolicies.RequireAdmin)]
    [RequiresScope(ApiKeyScopes.Locations, ApiKeyScopes.Write)]
    public async Task<IActionResult> UpdatePaymentPolicy(int id, [FromBody] PaymentPolicyDto policy)
    {
        PaymentPolicyDto? updated = await restaurants.UpdatePaymentPolicyAsync(id, policy);
        return updated is null ? NotFound() : Ok(updated);
    }

    // Money moves only from a signed-in member of staff, never from an integration's key.
    [HttpPost("api/admin/bookings/{id:int}/payment/charge")]
    [Authorize(Policy = AuthPolicies.RequireAdmin)]
    [NoApiKeyAccess]
    public async Task<IActionResult> Charge(int id)
    {
        await payments.ChargeAsync(id);
        return Ok(await adminService.GetBookingAsync(id));
    }

    [HttpPost("api/admin/bookings/{id:int}/payment/release")]
    [Authorize(Policy = AuthPolicies.RequireAdmin)]
    [NoApiKeyAccess]
    public async Task<IActionResult> Release(int id)
    {
        await payments.ReleaseAsync(id);
        return Ok(await adminService.GetBookingAsync(id));
    }
}
