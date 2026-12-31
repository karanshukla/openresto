using OpenRestoApi.Core.Application.DTOs;

namespace OpenRestoApi.Core.Application.Interfaces;

/// <summary>
/// Issues and validates self-hosted Cap proof-of-work challenges and single-use verification tokens.
/// </summary>
public interface ICapService
{
    CapChallengeResponse CreateChallenge();
    CapRedeemResponse RedeemChallenge(string? token, IReadOnlyList<long>? solutions);
    bool TryConsumeToken(string? token);
}
