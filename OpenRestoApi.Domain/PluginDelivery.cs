namespace OpenRestoApi.Core.Domain;

/// <summary>
/// One durable delivery item in the plugin outbox. Pull agents claim and acknowledge rows using
/// an atomic lease; webhook plugins are drained by the background dispatcher. Terminal rows have
/// their <see cref="PayloadJson"/> scrubbed to <see cref="PluginPolicy.ScrubbedPayload"/> so guest
/// PII does not linger past delivery.
/// </summary>
public class PluginDelivery
{
    /// <summary>Monotonic SQLite sequence key used for strict FIFO claiming and pagination.</summary>
    public long Id { get; set; }

    /// <summary>Opaque 32-character hex identifier exposed to external agents and admin endpoints.</summary>
    public string DeliveryRef { get; set; } = null!;

    public int PluginId { get; set; }
    public Plugin? Plugin { get; set; }

    public int? RestaurantId { get; set; }

    public string EventType { get; set; } = null!;

    public string? TargetType { get; set; }
    public string? TargetId { get; set; }

    /// <summary>Non-PII human reference (such as a booking ref) retained after payload scrubbing.</summary>
    public string? TargetRef { get; set; }

    /// <summary>Serialized JSON event envelope; scrubbed to <c>{}</c> once terminal.</summary>
    public string PayloadJson { get; set; } = PluginPolicy.ScrubbedPayload;

    public PluginDeliveryStatus Status { get; set; } = PluginDeliveryStatus.Queued;

    public string? LeaseToken { get; set; }
    public DateTime? LeaseExpiresAt { get; set; }

    public int Attempts { get; set; }

    /// <summary>Short machine-readable status/error code (validated via <see cref="PluginPolicy.NormalizeReason"/>).</summary>
    public string? Reason { get; set; }

    /// <summary>Set when an operator explicitly replays an earlier delivery as a fresh job.</summary>
    public string? ReplayOfDeliveryRef { get; set; }

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime AvailableAt { get; set; } = DateTime.UtcNow;
    public DateTime? CompletedAt { get; set; }
}
