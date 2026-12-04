using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using OpenRestoApi.Core.Application.DTOs;
using OpenRestoApi.Core.Application.Services;
using OpenRestoApi.Core.Application.Utilities;
using OpenRestoApi.Infrastructure.Auth;

namespace OpenRestoApi.Controllers;

/// <summary>
/// Versioned machine protocol for installed plugins authenticating with their dedicated
/// <c>X-API-Key</c>. Pull-transport agents claim one leased delivery at a time and report
/// <c>sent</c>, <c>retry</c>, or <c>uncertain</c> outcomes; all plugins may read their own
/// non-secret metadata and configuration via <see cref="Self"/>.
/// </summary>
[ApiController]
[Route("api/plugins/v1")]
[Authorize(Policy = AuthPolicies.RequireAdmin)]
[AllowAnyApiKey]
[EnableRateLimiting("public")]
[RequestSizeLimit(4096)]
public sealed class PluginAgentController(PluginAgentService agentService) : ControllerBase
{
    [HttpGet("self")]
    public async Task<ActionResult<PluginSelfDto>> Self()
    {
        Response.Headers.CacheControl = "no-store";
        return Ok(await agentService.GetSelfAsync());
    }

    [HttpPost("claim")]
    public async Task<ActionResult<PluginClaimDto>> Claim()
    {
        Response.Headers.CacheControl = "no-store";
        PluginClaimDto? claimed = await agentService.ClaimNextAsync();
        return claimed is null ? NoContent() : Ok(claimed);
    }

    [HttpPost("result")]
    public async Task<IActionResult> Result([FromBody] PluginResultRequest request)
    {
        Response.Headers.CacheControl = "no-store";
        PluginCompleteOutcome outcome = await agentService.CompleteAsync(request);
        return outcome == PluginCompleteOutcome.Accepted
            ? NoContent()
            : Conflict(new MessageResponse
            {
                Message = "The delivery lease is stale, unknown, or already finalized.",
                Code = ErrorCodes.PluginLeaseConflict,
            });
    }
}
