namespace OpenRestoApi.Core.Domain;

/// <summary>
/// An installed out-of-process plugin integration (pull-with-lease agent or signed webhook).
/// Disabled by default on install so pairing never fires live events until explicitly enabled.
/// </summary>
public class Plugin
{
    public int Id { get; set; }

    public string Name { get; set; } = null!;

    /// <summary>Lowercase URL-safe identifier, unique across installed plugins.</summary>
    public string Slug { get; set; } = null!;

    public string? Description { get; set; }

    public PluginTransport Transport { get; set; } = PluginTransport.Pull;

    /// <summary>Optional location scope. Null receives events from every non-archived location.</summary>
    public int? RestaurantId { get; set; }
    public Restaurant? Restaurant { get; set; }

    /// <summary>JSON array of subscribed event type keys (see <c>PluginEventTypes</c>).</summary>
    public string EventsJson { get; set; } = "[]";

    /// <summary>Target HTTPS endpoint for <see cref="PluginTransport.Webhook"/> plugins.</summary>
    public string? WebhookUrl { get; set; }

    /// <summary>DataProtection-encrypted HMAC-SHA256 signing secret for webhook plugins.</summary>
    public string? EncryptedWebhookSecret { get; set; }

    /// <summary>Optional non-secret JSON configuration object surfaced to the plugin via <c>/api/plugins/v1/self</c>.</summary>
    public string? ConfigJson { get; set; }

    /// <summary>Optional manifest identifier (e.g. <c>receipt-printer</c>) when installed from the catalog or an imported manifest.</summary>
    public string? ManifestId { get; set; }

    /// <summary>Optional semantic version string declared by the plugin manifest.</summary>
    public string? ManifestVersion { get; set; }

    /// <summary>Sanitized <c>openresto-plugin.json</c> manifest snapshot stored for dynamic settings editing and export.</summary>
    public string? ManifestJson { get; set; }

    /// <summary>The dedicated scoped API key minted for this plugin.</summary>
    public int? ApiKeyId { get; set; }
    public AdminApiKey? ApiKey { get; set; }

    /// <summary>Disabled by default so pairing does not immediately emit live domain events.</summary>
    public bool Enabled { get; set; }

    public int ConsecutiveFailures { get; set; }
    public DateTime? AutoPausedAt { get; set; }
    public DateTime? LastSeenAt { get; set; }

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}
