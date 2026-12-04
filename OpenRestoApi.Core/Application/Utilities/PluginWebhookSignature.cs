using System.Globalization;
using System.Security.Cryptography;
using System.Text;

namespace OpenRestoApi.Core.Application.Utilities;

/// <summary>
/// HMAC-SHA256 signing for outbound plugin webhooks: <c>X-OpenResto-Signature: t=&lt;unix&gt;,v1=&lt;hex&gt;</c>
/// computed over <c>&lt;unix&gt;.&lt;raw-body&gt;</c>. Signing the timestamp alongside the body lets
/// receivers reject replays outside their own tolerance window.
/// </summary>
public static class PluginWebhookSignature
{
    public const string SignatureHeader = "X-OpenResto-Signature";
    public const string EventHeader = "X-OpenResto-Event";
    public const string DeliveryHeader = "X-OpenResto-Delivery";
    public const string SecretPrefix = "whsec_";

    public static string GenerateSecret()
        => $"{SecretPrefix}{Convert.ToHexString(RandomNumberGenerator.GetBytes(32)).ToLowerInvariant()}";

    public static string ComputeHeader(string secret, long unixTimestamp, string payload)
    {
        string sig = ComputeHex(secret, unixTimestamp, payload);
        return string.Create(CultureInfo.InvariantCulture, $"t={unixTimestamp},v1={sig}");
    }

    public static string ComputeHex(string secret, long unixTimestamp, string payload)
    {
        byte[] keyBytes = Encoding.UTF8.GetBytes(secret);
        byte[] messageBytes = Encoding.UTF8.GetBytes(
            string.Create(CultureInfo.InvariantCulture, $"{unixTimestamp}.{payload}"));
        byte[] mac = HMACSHA256.HashData(keyBytes, messageBytes);
        return Convert.ToHexString(mac).ToLowerInvariant();
    }

    public static bool VerifyHeader(string secret, string? headerValue, string payload, long nowUnix, long toleranceSeconds = 300)
    {
        if (string.IsNullOrWhiteSpace(headerValue)) return false;

        long? timestamp = null;
        string? providedHex = null;
        foreach (string part in headerValue.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
        {
            if (part.StartsWith("t=", StringComparison.Ordinal) &&
                long.TryParse(part[2..], NumberStyles.Integer, CultureInfo.InvariantCulture, out long t))
            {
                timestamp = t;
            }
            else if (part.StartsWith("v1=", StringComparison.Ordinal))
            {
                providedHex = part[3..];
            }
        }

        if (timestamp is null || string.IsNullOrEmpty(providedHex)) return false;
        if (Math.Abs(nowUnix - timestamp.Value) > toleranceSeconds) return false;

        string expectedHex = ComputeHex(secret, timestamp.Value, payload);
        byte[] expectedBytes = Encoding.ASCII.GetBytes(expectedHex);
        byte[] providedBytes = Encoding.ASCII.GetBytes(providedHex.ToLowerInvariant());
        return expectedBytes.Length == providedBytes.Length
            && CryptographicOperations.FixedTimeEquals(expectedBytes, providedBytes);
    }
}
