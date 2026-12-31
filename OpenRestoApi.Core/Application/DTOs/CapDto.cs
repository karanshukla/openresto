namespace OpenRestoApi.Core.Application.DTOs;

/// <summary>
/// Format-1 SHA-256 proof-of-work parameters for <c>cap-widget</c>.
/// </summary>
public sealed record CapChallengeSpec(int C, int S, int D);

/// <summary>
/// Response returned by <c>POST /api/cap/challenge</c> matching the <c>cap-widget</c> wire protocol.
/// </summary>
public sealed record CapChallengeResponse(
    CapChallengeSpec Challenge,
    string Token,
    long Expires);

/// <summary>
/// Request body accepted by <c>POST /api/cap/redeem</c> from <c>cap-widget</c>.
/// </summary>
public sealed class CapRedeemRequest
{
    public string Token { get; set; } = string.Empty;
    public List<long> Solutions { get; set; } = [];
}

/// <summary>
/// Response returned by <c>POST /api/cap/redeem</c> matching the <c>cap-widget</c> wire protocol.
/// </summary>
public sealed class CapRedeemResponse
{
    public bool Success { get; set; }
    public string? Token { get; set; }
    public long? Expires { get; set; }
    public string? Reason { get; set; }
    public string? Error { get; set; }
}
