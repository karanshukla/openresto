using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using OpenRestoApi.Core.Application.DTOs;
using OpenRestoApi.Core.Application.Interfaces;

namespace OpenRestoApi.Controllers;

[ApiController]
[Route("api/cap")]
[EnableRateLimiting("public")]
public class CapController(ICapService capService) : ControllerBase
{
    private readonly ICapService _cap = capService;

    [HttpPost("challenge")]
    public ActionResult<CapChallengeResponse> CreateChallenge()
    {
        return Ok(_cap.CreateChallenge());
    }

    [HttpPost("redeem")]
    public ActionResult<CapRedeemResponse> Redeem([FromBody] CapRedeemRequest? request)
    {
        CapRedeemResponse result = _cap.RedeemChallenge(request?.Token, request?.Solutions);
        return result.Success ? Ok(result) : BadRequest(result);
    }
}
