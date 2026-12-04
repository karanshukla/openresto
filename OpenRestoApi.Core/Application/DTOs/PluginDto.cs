using System.Text.Json;

namespace OpenRestoApi.Core.Application.DTOs;

public class PluginDeliveryCountsDto
{
    public int Pending { get; set; }
    public int Problems { get; set; }
}

/// <summary>An installed plugin as surfaced to the admin UI — never exposes secrets or API keys.</summary>
public class PluginDto
{
    public int Id { get; set; }
    public string Name { get; set; } = null!;
    public string Slug { get; set; } = null!;
    public string? Description { get; set; }
    public string Transport { get; set; } = null!;
    public int? RestaurantId { get; set; }
    public string? RestaurantName { get; set; }
    public List<string> Events { get; set; } = [];
    public List<ApiKeyScopeDto> Scopes { get; set; } = [];
    public string? ApiKeyPrefix { get; set; }
    public string? WebhookUrl { get; set; }
    public bool HasWebhookSecret { get; set; }
    public Dictionary<string, JsonElement>? Config { get; set; }
    public string? ManifestId { get; set; }
    public string? ManifestVersion { get; set; }
    public PluginManifestDto? Manifest { get; set; }
    public bool Enabled { get; set; }
    public int ConsecutiveFailures { get; set; }
    public DateTime? AutoPausedAt { get; set; }
    public DateTime? LastSeenAt { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
    public PluginDeliveryCountsDto Counts { get; set; } = new();
}

/// <summary>
/// One-time credential response returned on install or credential rotation.
/// Never retrievable again afterwards.
/// </summary>
public class PluginCredentialsDto
{
    public PluginDto Plugin { get; set; } = null!;
    public string ApiKey { get; set; } = null!;
    public string? WebhookSecret { get; set; }
}

public class InstallPluginRequest
{
    public string Name { get; set; } = null!;
    public string? Slug { get; set; }
    public string? Description { get; set; }
    public string Transport { get; set; } = "pull";
    public int? RestaurantId { get; set; }
    public List<string> Events { get; set; } = [];
    public List<ApiKeyScopeDto>? Scopes { get; set; }
    public string? WebhookUrl { get; set; }
    public Dictionary<string, JsonElement>? Config { get; set; }
}

public class UpdatePluginRequest
{
    public string? Name { get; set; }
    public string? Description { get; set; }
    public int? RestaurantId { get; set; }
    public bool ClearRestaurantScope { get; set; }
    public List<string>? Events { get; set; }
    public string? WebhookUrl { get; set; }
    public Dictionary<string, JsonElement>? Config { get; set; }
    public bool ClearConfig { get; set; }
}

public class SetPluginEnabledRequest
{
    public bool Enabled { get; set; }
}

public class PluginDeliveryDto
{
    public string DeliveryRef { get; set; } = null!;
    public string EventType { get; set; } = null!;
    public string? TargetType { get; set; }
    public string? TargetId { get; set; }
    public string? TargetRef { get; set; }
    public int? RestaurantId { get; set; }
    public string Status { get; set; } = null!;
    public int Attempts { get; set; }
    public string? Reason { get; set; }
    public string? ReplayOfDeliveryRef { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime? CompletedAt { get; set; }
    public bool CanReplay { get; set; }
}

public class PluginDeliveryPageDto
{
    public List<PluginDeliveryDto> Items { get; set; } = [];
    public int TotalCount { get; set; }
    public int Page { get; set; }
    public int PageSize { get; set; }
}

/// <summary>Self-introspection shape returned to a plugin calling <c>GET /api/plugins/v1/self</c>.</summary>
public class PluginSelfDto
{
    public int PluginId { get; set; }
    public string Name { get; set; } = null!;
    public string Slug { get; set; } = null!;
    public string Transport { get; set; } = null!;
    public int? RestaurantId { get; set; }
    public List<string> Events { get; set; } = [];
    public bool Enabled { get; set; }
    public Dictionary<string, JsonElement>? Config { get; set; }
}

/// <summary>Atomic work item handed to a pull-with-lease plugin on <c>POST /api/plugins/v1/claim</c>.</summary>
public class PluginClaimDto
{
    public string DeliveryRef { get; set; } = null!;
    public string Lease { get; set; } = null!;
    public DateTime LeaseExpiresAt { get; set; }
    public string EventType { get; set; } = null!;
    public string Version { get; set; } = "1";
    public DateTime OccurredAt { get; set; }
    public int? RestaurantId { get; set; }
    public string? TargetType { get; set; }
    public string? TargetId { get; set; }
    public string? TargetRef { get; set; }
    public bool IsReplay { get; set; }
    public JsonElement Payload { get; set; }
}

public class PluginResultRequest
{
    public string DeliveryRef { get; set; } = null!;
    public string Lease { get; set; } = null!;

    /// <summary>One of <c>sent</c>, <c>retry</c>, or <c>uncertain</c>.</summary>
    public string Status { get; set; } = null!;

    /// <summary>Optional short machine-readable code (<c>^[a-z0-9_]{1,64}$</c>).</summary>
    public string? Reason { get; set; }
}

public enum PluginCompleteOutcome
{
    Accepted,
    Conflict,
}
