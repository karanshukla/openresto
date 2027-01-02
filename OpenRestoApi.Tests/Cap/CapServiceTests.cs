using Microsoft.AspNetCore.Mvc;
using OpenRestoApi.Controllers;
using OpenRestoApi.Core.Application.DTOs;
using OpenRestoApi.Core.Application.Utilities;
using OpenRestoApi.Infrastructure.Cap;
using OpenRestoApi.Tests.Holds;

namespace OpenRestoApi.Tests.Cap;

public class CapServiceTests
{
    private static readonly DateTime _baseTime = new(2026, 12, 31, 12, 0, 0, DateTimeKind.Utc);
    private readonly FakeClock _clock;
    private readonly CapService _svc;

    public CapServiceTests()
    {
        _clock = new FakeClock(_baseTime);
        // Low difficulty (d=2, c=3) so unit tests exercise real SHA-256 solving in milliseconds.
        _svc = new CapService(_clock, challengeCount: 3, challengeSize: 16, challengeDifficulty: 2);
    }

    private static List<long> SolveChallenge(CapChallengeResponse challenge)
    {
        List<long> solutions = new(challenge.Challenge.C);
        for (int i = 1; i <= challenge.Challenge.C; i++)
        {
            long nonce = 0;
            while (!CapProofOfWork.VerifySolution(
                challenge.Token,
                i,
                challenge.Challenge.S,
                challenge.Challenge.D,
                nonce))
            {
                nonce++;
            }
            solutions.Add(nonce);
        }
        return solutions;
    }

    [Fact]
    public void CreateChallenge_ReturnsSpecTokenAndExpiry()
    {
        CapChallengeResponse res = _svc.CreateChallenge();

        Assert.Equal(3, res.Challenge.C);
        Assert.Equal(16, res.Challenge.S);
        Assert.Equal(2, res.Challenge.D);
        Assert.Equal(64, res.Token.Length);

        long expectedExpires = new DateTimeOffset(_baseTime.Add(CapService.ChallengeTtl), TimeSpan.Zero)
            .ToUnixTimeMilliseconds();
        Assert.Equal(expectedExpires, res.Expires);
    }

    [Fact]
    public void DefaultChallenge_StaysCheapEnoughForTheNativeApp()
    {
        const int hashesPerSecondOnHermes = 20_000;
        CapChallengeSpec spec = new CapService(_clock).CreateChallenge().Challenge;

        double expectedSeconds = spec.C * Math.Pow(16, spec.D) / hashesPerSecondOnHermes;

        Assert.InRange(expectedSeconds, 1, 15);
    }

    [Fact]
    public void RedeemChallenge_ValidSolutions_ReturnsSingleUseToken()
    {
        CapChallengeResponse challenge = _svc.CreateChallenge();
        List<long> solutions = SolveChallenge(challenge);

        CapRedeemResponse redeemed = _svc.RedeemChallenge(challenge.Token, solutions);

        Assert.True(redeemed.Success);
        Assert.False(string.IsNullOrWhiteSpace(redeemed.Token));
        Assert.NotNull(redeemed.Expires);

        // Token is valid once and cannot be replayed.
        Assert.True(_svc.TryConsumeToken(redeemed.Token));
        Assert.False(_svc.TryConsumeToken(redeemed.Token));
    }

    [Fact]
    public void RedeemChallenge_CannotBeReplayed()
    {
        CapChallengeResponse challenge = _svc.CreateChallenge();
        List<long> solutions = SolveChallenge(challenge);

        Assert.True(_svc.RedeemChallenge(challenge.Token, solutions).Success);

        CapRedeemResponse second = _svc.RedeemChallenge(challenge.Token, solutions);
        Assert.False(second.Success);
        Assert.Equal("invalid_token", second.Reason);
    }

    [Fact]
    public void RedeemChallenge_RejectsExpiredChallenge()
    {
        CapChallengeResponse challenge = _svc.CreateChallenge();
        List<long> solutions = SolveChallenge(challenge);

        _clock.Advance(CapService.ChallengeTtl + TimeSpan.FromSeconds(1));

        CapRedeemResponse res = _svc.RedeemChallenge(challenge.Token, solutions);
        Assert.False(res.Success);
        Assert.Equal("expired", res.Reason);
    }

    [Fact]
    public void TryConsumeToken_RejectsExpiredToken()
    {
        CapChallengeResponse challenge = _svc.CreateChallenge();
        CapRedeemResponse redeemed = _svc.RedeemChallenge(challenge.Token, SolveChallenge(challenge));
        Assert.True(redeemed.Success);

        _clock.Advance(CapService.TokenTtl + TimeSpan.FromSeconds(1));

        Assert.False(_svc.TryConsumeToken(redeemed.Token));
    }

    [Fact]
    public void RedeemChallenge_RejectsMissingOrInvalidInputs()
    {
        Assert.Equal("missing_token", _svc.RedeemChallenge(null, [1, 2, 3]).Reason);
        Assert.Equal("missing_solutions", _svc.RedeemChallenge("abc", null).Reason);

        CapChallengeResponse c1 = _svc.CreateChallenge();
        Assert.Equal("invalid_solutions", _svc.RedeemChallenge(c1.Token, [1]).Reason);

        CapChallengeResponse c2 = _svc.CreateChallenge();
        List<long> solutions = SolveChallenge(c2);
        solutions[0] += 1;
        // Ensure mutated nonce is actually wrong (in the unlikely case +1 also collides, bump again).
        while (CapProofOfWork.VerifySolution(c2.Token, 1, c2.Challenge.S, c2.Challenge.D, solutions[0]))
        {
            solutions[0]++;
        }
        Assert.Equal("invalid_solution", _svc.RedeemChallenge(c2.Token, solutions).Reason);
    }

    [Fact]
    public void TryConsumeToken_ReturnsFalse_WhenNullOrUnknown()
    {
        Assert.False(_svc.TryConsumeToken(null));
        Assert.False(_svc.TryConsumeToken(""));
        Assert.False(_svc.TryConsumeToken("not-a-real-token"));
    }

    [Fact]
    public void CapController_IssuesAndRedeemsChallenge()
    {
        CapController controller = new(_svc);

        OkObjectResult challengeResult = Assert.IsType<OkObjectResult>(controller.CreateChallenge().Result);
        CapChallengeResponse challenge = Assert.IsType<CapChallengeResponse>(challengeResult.Value);

        OkObjectResult okRedeem = Assert.IsType<OkObjectResult>(
            controller.Redeem(new CapRedeemRequest
            {
                Token = challenge.Token,
                Solutions = SolveChallenge(challenge),
            }).Result);
        CapRedeemResponse redeemed = Assert.IsType<CapRedeemResponse>(okRedeem.Value);
        Assert.True(redeemed.Success);

        BadRequestObjectResult badRedeem = Assert.IsType<BadRequestObjectResult>(
            controller.Redeem(new CapRedeemRequest { Token = "unknown", Solutions = [] }).Result);
        CapRedeemResponse failed = Assert.IsType<CapRedeemResponse>(badRedeem.Value);
        Assert.False(failed.Success);
    }
}
