using System.Collections.Concurrent;
using System.Security.Cryptography;
using CustomAccessibility.Attributes;
using OpenRestoApi.Core.Application.DTOs;
using OpenRestoApi.Core.Application.Interfaces;
using OpenRestoApi.Core.Application.Utilities;

namespace OpenRestoApi.Infrastructure.Cap;

/// <summary>
/// In-memory self-hosted Cap proof-of-work service. Registered as a Singleton alongside
/// <see cref="Holds.HoldService"/> so issued challenges and single-use verification tokens
/// survive across requests on a single-instance deployment.
/// </summary>
[OnlyAccessibleBy("OpenRestoApi.Extensions.ServiceCollectionExtensions")]
[OnlyAccessibleBy("OpenRestoApi.Tests.Cap.CapServiceTests")]
[OnlyAccessibleBy("OpenRestoApi.Tests.Services.BookingServiceTests")]
[ExternalAccessAllowed]
internal class CapService(
    ISystemClock clock,
    int challengeCount = CapService.DefaultChallengeCount,
    int challengeSize = CapService.DefaultChallengeSize,
    int challengeDifficulty = CapService.DefaultChallengeDifficulty) : ICapService
{
    public const int DefaultChallengeCount = 50;
    public const int DefaultChallengeSize = 32;

    /// <summary>
    /// Each step is 16 times more hashing. The native app hashes in plain JS on Hermes, where 4
    /// took minutes and outlasted the table hold.
    /// </summary>
    /// <seealso>CapServiceTests.DefaultChallenge_StaysCheapEnoughForTheNativeApp</seealso>
    public const int DefaultChallengeDifficulty = 3;


    public static readonly TimeSpan ChallengeTtl = TimeSpan.FromMinutes(10);
    public static readonly TimeSpan TokenTtl = TimeSpan.FromMinutes(20);
    private const int PruneThreshold = 1_000;

    private readonly ISystemClock _clock = clock;
    private readonly int _challengeCount = challengeCount;
    private readonly int _challengeSize = challengeSize;
    private readonly int _challengeDifficulty = challengeDifficulty;

    private readonly ConcurrentDictionary<string, ChallengeEntry> _challenges = new();
    private readonly ConcurrentDictionary<string, long> _tokens = new();

    private sealed record ChallengeEntry(int Count, int Size, int Difficulty, long ExpiresMs);

    public CapChallengeResponse CreateChallenge()
    {
        long nowMs = NowUnixMs();
        if (_challenges.Count >= PruneThreshold)
        {
            PruneExpired(_challenges, nowMs, static entry => entry.ExpiresMs);
        }

        string token = RandomHex(32);
        long expiresMs = nowMs + (long)ChallengeTtl.TotalMilliseconds;
        _challenges[token] = new ChallengeEntry(_challengeCount, _challengeSize, _challengeDifficulty, expiresMs);

        return new CapChallengeResponse(
            new CapChallengeSpec(_challengeCount, _challengeSize, _challengeDifficulty),
            token,
            expiresMs);
    }

    public CapRedeemResponse RedeemChallenge(string? token, IReadOnlyList<long>? solutions)
    {
        if (string.IsNullOrWhiteSpace(token))
        {
            return Failure("missing_token", "Challenge token is required.");
        }

        if (solutions == null)
        {
            return Failure("missing_solutions", "Challenge solutions are required.");
        }

        if (!_challenges.TryRemove(token, out ChallengeEntry? entry))
        {
            return Failure("invalid_token", "Challenge token is invalid or already redeemed.");
        }

        long nowMs = NowUnixMs();
        if (entry.ExpiresMs <= nowMs)
        {
            return Failure("expired", "Challenge has expired.");
        }

        if (solutions.Count != entry.Count)
        {
            return Failure("invalid_solutions", "Invalid number of challenge solutions.");
        }

        for (int i = 0; i < entry.Count; i++)
        {
            if (!CapProofOfWork.VerifySolution(token, i + 1, entry.Size, entry.Difficulty, solutions[i]))
            {
                return Failure("invalid_solution", "Challenge solution is invalid.");
            }
        }

        if (_tokens.Count >= PruneThreshold)
        {
            PruneExpired(_tokens, nowMs, static exp => exp);
        }

        string verificationToken = $"{RandomHex(8)}:{RandomHex(15)}";
        long tokenExpiresMs = nowMs + (long)TokenTtl.TotalMilliseconds;
        _tokens[verificationToken] = tokenExpiresMs;

        return new CapRedeemResponse
        {
            Success = true,
            Token = verificationToken,
            Expires = tokenExpiresMs,
        };
    }

    public bool TryConsumeToken(string? token)
    {
        if (string.IsNullOrWhiteSpace(token))
        {
            return false;
        }

        if (!_tokens.TryRemove(token, out long expiresMs))
        {
            return false;
        }

        return expiresMs > NowUnixMs();
    }

    private long NowUnixMs() => new DateTimeOffset(_clock.UtcNow, TimeSpan.Zero).ToUnixTimeMilliseconds();

    private static string RandomHex(int byteCount) => Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(byteCount));

    private static CapRedeemResponse Failure(string reason, string error) => new()
    {
        Success = false,
        Reason = reason,
        Error = error,
    };

    private static void PruneExpired<TValue>(
        ConcurrentDictionary<string, TValue> map,
        long nowMs,
        Func<TValue, long> getExpiresMs)
    {
        foreach (KeyValuePair<string, TValue> pair in map)
        {
            if (getExpiresMs(pair.Value) <= nowMs)
            {
                map.TryRemove(pair.Key, out _);
            }
        }
    }
}
