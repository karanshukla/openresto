using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using OpenRestoApi.Core.Application.DTOs;
using OpenRestoApi.Core.Application.Services;
using OpenRestoApi.Core.Application.Utilities;
using OpenRestoApi.Infrastructure.Auth;

namespace OpenRestoApi.Controllers;

/// <summary>
/// Owner-only management of installed plugins (pull-with-lease agents and signed outbound
/// webhooks). Never reachable via an API key — a key must not be able to install plugins, mint
/// plugin keys, or rewrite webhook endpoints.
/// </summary>
[ApiController]
[Route("api/admin/plugins")]
[Authorize(Policy = AuthPolicies.RequireOwner)]
[NoApiKeyAccess]
[EnableRateLimiting("auth")]
public sealed class PluginsController(PluginService plugins) : ControllerBase
{
    [HttpGet]
    [EnableRateLimiting("public")]
    public async Task<ActionResult<List<PluginDto>>> GetAll([FromQuery] int? restaurantId = null)
        => Ok(await plugins.GetAllAsync(restaurantId));

    [HttpGet("{id:int}")]
    [EnableRateLimiting("public")]
    public async Task<ActionResult<PluginDto>> GetById(int id)
        => Ok(await plugins.GetByIdAsync(id));

    [HttpGet("catalog")]
    [EnableRateLimiting("public")]
    public async Task<ActionResult<List<PluginCatalogItemDto>>> GetCatalog()
        => Ok(await plugins.GetCatalogAsync());

    [HttpPost("manifest/validate")]
    [EnableRateLimiting("public")]
    public ActionResult<ValidatePluginManifestResponse> ValidateManifest([FromBody] ValidatePluginManifestRequest request)
        => Ok(plugins.ValidateManifest(request));

    [HttpPost("import")]
    public async Task<ActionResult<PluginCredentialsDto>> ImportManifest([FromBody] ImportPluginManifestRequest request)
    {
        Response.Headers.CacheControl = "no-store";
        PluginCredentialsDto installed = await plugins.ImportManifestAsync(request);
        return CreatedAtAction(nameof(GetById), new { id = installed.Plugin.Id }, installed);
    }

    [HttpGet("{id:int}/manifest")]
    [EnableRateLimiting("public")]
    public async Task<ActionResult<PluginManifestDto>> ExportManifest(int id)
        => Ok(await plugins.ExportManifestAsync(id));

    [HttpPost]
    public async Task<ActionResult<PluginCredentialsDto>> Install([FromBody] InstallPluginRequest request)
    {
        Response.Headers.CacheControl = "no-store";
        PluginCredentialsDto installed = await plugins.InstallAsync(request);
        return CreatedAtAction(nameof(GetById), new { id = installed.Plugin.Id }, installed);
    }

    [HttpPatch("{id:int}")]
    public async Task<ActionResult<PluginDto>> Update(int id, [FromBody] UpdatePluginRequest request)
        => Ok(await plugins.UpdateAsync(id, request));

    [HttpPost("{id:int}/enabled")]
    public async Task<ActionResult<PluginDto>> SetEnabled(int id, [FromBody] SetPluginEnabledRequest request)
        => Ok(await plugins.SetEnabledAsync(id, request.Enabled));

    [HttpPost("{id:int}/rotate-credentials")]
    public async Task<ActionResult<PluginCredentialsDto>> RotateCredentials(int id)
    {
        Response.Headers.CacheControl = "no-store";
        return Ok(await plugins.RotateCredentialsAsync(id));
    }

    [HttpPost("{id:int}/test")]
    public async Task<ActionResult<PluginDeliveryDto>> QueueTest(int id)
        => Ok(await plugins.QueueTestAsync(id));

    [HttpGet("{id:int}/deliveries")]
    [EnableRateLimiting("public")]
    public async Task<ActionResult<PluginDeliveryPageDto>> GetDeliveries(
        int id,
        [FromQuery] bool problemsOnly = false,
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 25)
        => Ok(await plugins.GetDeliveriesAsync(id, problemsOnly, page, pageSize));

    [HttpPost("{id:int}/deliveries/{deliveryRef}/replay")]
    public async Task<ActionResult<PluginDeliveryDto>> ReplayDelivery(int id, string deliveryRef)
        => Ok(await plugins.ReplayDeliveryAsync(id, deliveryRef));

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Uninstall(int id)
    {
        await plugins.UninstallAsync(id);
        return NoContent();
    }
}
