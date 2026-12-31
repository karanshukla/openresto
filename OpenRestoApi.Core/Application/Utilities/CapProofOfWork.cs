using System.Globalization;
using System.Security.Cryptography;
using System.Text;

namespace OpenRestoApi.Core.Application.Utilities;

/// <summary>
/// Deterministic SHA-256 proof-of-work primitives matching <c>capjs-core</c> / <c>cap-widget</c>
/// format-1 challenges (FNV-1a seed + xorshift32 PRNG + lowercase hex prefix check).
/// </summary>
public static class CapProofOfWork
{
    private const uint FnvOffsetBasis = 2166136261u;
    private const uint FnvPrime = 16777619u;

    public static uint Fnv1a(string input)
    {
        uint hash = FnvOffsetBasis;
        for (int i = 0; i < input.Length; i++)
        {
            hash = unchecked((hash ^ input[i]) * FnvPrime);
        }
        return hash;
    }

    public static string Prng(string seed, int length)
    {
        uint state = Fnv1a(seed);
        StringBuilder sb = new(length + 8);
        while (sb.Length < length)
        {
            state ^= state << 13;
            state ^= state >> 17;
            state ^= state << 5;
            sb.Append(state.ToString("x8", CultureInfo.InvariantCulture));
        }
        return sb.ToString(0, length);
    }

    public static bool VerifySolution(string token, int indexOneBased, int size, int difficulty, long solution)
    {
        string indexStr = indexOneBased.ToString(CultureInfo.InvariantCulture);
        string salt = Prng($"{token}{indexStr}", size);
        string target = Prng($"{token}{indexStr}d", difficulty);

        string candidate = string.Concat(salt, solution.ToString(CultureInfo.InvariantCulture));
        byte[] inputBytes = Encoding.UTF8.GetBytes(candidate);
        Span<byte> hash = stackalloc byte[32];
        SHA256.HashData(inputBytes, hash);

        return MatchesHexPrefix(hash, target);
    }

    public static bool MatchesHexPrefix(ReadOnlySpan<byte> hash, string hexPrefix)
    {
        for (int i = 0; i < hexPrefix.Length; i++)
        {
            int expected = HexNibble(hexPrefix[i]);
            if (expected < 0)
            {
                return false;
            }

            byte b = hash[i >> 1];
            int actual = (i & 1) == 0 ? (b >> 4) : (b & 0x0F);
            if (actual != expected)
            {
                return false;
            }
        }
        return true;
    }

    private static int HexNibble(char c) => c switch
    {
        >= '0' and <= '9' => c - '0',
        >= 'a' and <= 'f' => c - 'a' + 10,
        >= 'A' and <= 'F' => c - 'A' + 10,
        _ => -1,
    };
}
