using System.Text.RegularExpressions;

namespace OpenRestoApi.Core.Domain;

/// <summary>
/// How OpenResto delivers domain events to an installed plugin.
/// </summary>
public enum PluginTransport
{
    /// <summary>
    /// Outbound pull-with-lease agent (<c>POST /api/plugins/v1/claim</c> + <c>/result</c>).
    /// Works behind NAT/firewalls for LAN hardware or local bridges without exposing inbound ports.
    /// </summary>
    Pull,

    /// <summary>
    /// Signed outbound HTTPS webhooks delivered by OpenResto's background dispatcher.
    /// </summary>
    Webhook,
}

/// <summary>
/// Lifecycle states for a single durable delivery in the plugin outbox.
/// </summary>
public enum PluginDeliveryStatus
{
    /// <summary>Waiting for the next claim or webhook attempt once <c>AvailableAt</c> has passed.</summary>
    Queued,

    /// <summary>Currently leased to a pull agent or being dispatched by the webhook worker.</summary>
    Leased,

    /// <summary>Accepted by the remote agent or webhook endpoint (HTTP 2xx).</summary>
    Sent,

    /// <summary>
    /// Outcome is ambiguous (e.g. partial write, interrupted crash, rotated credentials, or expired).
    /// Automatic retries stop here so non-idempotent side effects are never silently duplicated;
    /// an operator can explicitly replay it as a new delivery.
    /// </summary>
    Uncertain,

    /// <summary>Exhausted webhook retries or permanently rejected.</summary>
    Failed,
}

/// <summary>
/// Pure constants and validation rules for the plugin outbox and delivery protocol.
/// </summary>
public static partial class PluginPolicy
{
    public const int MaxNameLength = 100;
    public const int MaxSlugLength = 64;
    public const int MaxDescriptionLength = 500;
    public const int MaxWebhookUrlLength = 2048;
    public const int MaxEventsJsonLength = 2000;
    public const int MaxConfigJsonLength = 8000;
    public const int MaxEncryptedSecretLength = 2000;
    public const int MaxTransportLength = 16;
    public const int MaxManifestIdLength = 64;
    public const int MaxManifestVersionLength = 32;
    public const int MaxManifestJsonLength = 16384;
    public const int MaxManifestConfigFields = 25;
    public const int MaxManifestSetupSteps = 12;

    public const int DeliveryRefLength = 32;
    public const int LeaseTokenLength = 64;
    public const int MaxEventTypeLength = 64;
    public const int MaxTargetTypeLength = 32;
    public const int MaxTargetIdLength = 64;
    public const int MaxTargetRefLength = 100;
    public const int MaxPayloadJsonLength = 16384;
    public const int MaxStatusLength = 16;
    public const int MaxReasonLength = 64;

    public const int MaxConsecutiveFailures = 10;
    public const int WebhookMaxAttempts = 5;

    public static readonly TimeSpan LeaseDuration = TimeSpan.FromSeconds(120);
    public static readonly TimeSpan PullRetryDelay = TimeSpan.FromSeconds(60);
    public static readonly TimeSpan UnresolvedExpiry = TimeSpan.FromDays(7);
    public static readonly TimeSpan TerminalRetention = TimeSpan.FromDays(30);
    public static readonly TimeSpan HeartbeatThrottle = TimeSpan.FromSeconds(15);

    /// <summary>Payload written onto a delivery row once it reaches a terminal state so guest PII
    /// does not linger in the outbox past delivery.</summary>
    public const string ScrubbedPayload = "{}";

    public const string ReasonExpired = "expired";
    public const string ReasonCredentialsRotated = "credentials_rotated";
    public const string ReasonPluginUninstalled = "plugin_uninstalled";
    public const string ReasonWebhookRetriesExhausted = "webhook_retries_exhausted";

    [GeneratedRegex("^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$", RegexOptions.CultureInvariant)]
    private static partial Regex SlugPattern();

    [GeneratedRegex("^[a-z0-9_]{1,64}$", RegexOptions.CultureInvariant)]
    private static partial Regex ReasonPattern();

    public static bool IsValidSlug(string? slug) => slug is not null && SlugPattern().IsMatch(slug);

    /// <summary>
    /// Restricts agent-reported reasons to short machine codes so untrusted error strings can
    /// never carry guest PII or secrets into delivery history or the activity log.
    /// </summary>
    public static string? NormalizeReason(string? reason)
    {
        if (string.IsNullOrWhiteSpace(reason)) return null;
        string trimmed = reason.Trim().ToLowerInvariant();
        return ReasonPattern().IsMatch(trimmed) ? trimmed : null;
    }

    public static bool IsTerminal(PluginDeliveryStatus status)
        => status is PluginDeliveryStatus.Sent or PluginDeliveryStatus.Uncertain or PluginDeliveryStatus.Failed;

    /// <summary>Exponential backoff for outbound webhook retries: 10s, 60s, 5m, 30m.</summary>
    public static TimeSpan NextWebhookRetryDelay(int attempt) => attempt switch
    {
        <= 1 => TimeSpan.FromSeconds(10),
        2 => TimeSpan.FromSeconds(60),
        3 => TimeSpan.FromMinutes(5),
        _ => TimeSpan.FromMinutes(30),
    };
}
