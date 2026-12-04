using System.Text.Json;

namespace OpenRestoApi.Core.Application.DTOs;

/// <summary>
/// Declarative configuration field in an <c>openresto-plugin.json</c> manifest.
/// Allows the admin UI to render and validate settings for any built-in or third-party plugin
/// without custom frontend code per integration.
/// </summary>
public class PluginConfigFieldDto
{
    public string Key { get; set; } = null!;
    public string Label { get; set; } = null!;

    /// <summary>One of <c>string</c>, <c>boolean</c>, <c>select</c>, or <c>number</c>.</summary>
    public string Type { get; set; } = "string";

    public bool Required { get; set; }
    public JsonElement? DefaultValue { get; set; }
    public string? Placeholder { get; set; }
    public string? HelpText { get; set; }
    public string? Pattern { get; set; }
    public List<string>? Options { get; set; }
}

/// <summary>
/// Standardized <c>openresto-plugin.json</c> manifest format (schemaVersion 1).
/// Used identically by built-in OOB plugins and externally imported community plugins.
/// </summary>
public class PluginManifestDto
{
    public int SchemaVersion { get; set; } = 1;
    public string Id { get; set; } = null!;
    public string Name { get; set; } = null!;
    public string Version { get; set; } = "1.0.0";
    public string? Description { get; set; }
    public string? Author { get; set; }
    public string? HomepageUrl { get; set; }
    public string Transport { get; set; } = "pull";
    public List<string> Events { get; set; } = [];
    public List<ApiKeyScopeDto> Scopes { get; set; } = [];
    public List<PluginConfigFieldDto> ConfigSchema { get; set; } = [];
    public List<string> SetupSteps { get; set; } = [];
}

/// <summary>Entry returned by <c>GET /api/admin/plugins/catalog</c> for OOB installable plugins.</summary>
public class PluginCatalogItemDto
{
    public PluginManifestDto Manifest { get; set; } = null!;
    public bool BuiltIn { get; set; } = true;
    public string Category { get; set; } = "general";
    public int InstalledCount { get; set; }
}

public class ValidatePluginManifestRequest
{
    public string ManifestJson { get; set; } = null!;
}

public class ValidatePluginManifestResponse
{
    public bool Valid { get; set; }
    public PluginManifestDto? Manifest { get; set; }
    public List<string> Errors { get; set; } = [];
    public List<string> Warnings { get; set; } = [];
    public bool IncludesGuestPii { get; set; }
}

/// <summary>
/// Installs a plugin either from the built-in catalog (<see cref="CatalogId"/>) or from an
/// imported <c>openresto-plugin.json</c> document (<see cref="ManifestJson"/>).
/// </summary>
public class ImportPluginManifestRequest
{
    public string? CatalogId { get; set; }
    public string? ManifestJson { get; set; }
    public string? Name { get; set; }
    public string? Slug { get; set; }
    public int? RestaurantId { get; set; }
    public List<string>? Events { get; set; }
    public bool? IncludeGuestPii { get; set; }
    public string? WebhookUrl { get; set; }
    public Dictionary<string, JsonElement>? Config { get; set; }
}
