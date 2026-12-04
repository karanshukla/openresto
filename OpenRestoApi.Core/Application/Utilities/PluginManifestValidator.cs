using System.Text.Json;
using System.Text.RegularExpressions;
using OpenRestoApi.Core.Application.DTOs;
using OpenRestoApi.Core.Application.Exceptions;
using OpenRestoApi.Core.Domain;

namespace OpenRestoApi.Core.Application.Utilities;

/// <summary>
/// Parses and validates <c>openresto-plugin.json</c> manifests (schemaVersion 1) and enforces
/// declared <c>configSchema</c> constraints on plugin installation and configuration updates.
/// </summary>
public static partial class PluginManifestValidator
{
    public const int SupportedSchemaVersion = 1;

    private static readonly JsonSerializerOptions ReadOptions = new()
    {
        PropertyNameCaseInsensitive = true,
        ReadCommentHandling = JsonCommentHandling.Disallow,
        AllowTrailingCommas = false,
    };

    private static readonly JsonSerializerOptions WriteOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
    };

    private static readonly HashSet<string> AllowedFieldTypes = new(StringComparer.Ordinal)
    {
        "string",
        "boolean",
        "select",
        "number",
    };

    [GeneratedRegex("^[a-zA-Z][a-zA-Z0-9_-]{0,63}$", RegexOptions.CultureInvariant)]
    private static partial Regex ConfigKeyPattern();

    [GeneratedRegex("^[0-9]+\\.[0-9]+\\.[0-9]+(?:-[0-9A-Za-z.-]+)?$", RegexOptions.CultureInvariant)]
    private static partial Regex VersionPattern();

    public static ValidatePluginManifestResponse ParseAndValidate(string? rawJson)
    {
        var response = new ValidatePluginManifestResponse();

        if (string.IsNullOrWhiteSpace(rawJson))
        {
            response.Errors.Add("Manifest JSON is required.");
            return response;
        }

        if (rawJson.Length > PluginPolicy.MaxManifestJsonLength)
        {
            response.Errors.Add($"Manifest JSON cannot exceed {PluginPolicy.MaxManifestJsonLength} characters.");
            return response;
        }

        PluginManifestDto? raw;
        try
        {
            raw = JsonSerializer.Deserialize<PluginManifestDto>(rawJson, ReadOptions);
        }
        catch (JsonException ex)
        {
            response.Errors.Add($"Invalid JSON syntax: {ex.Message}");
            return response;
        }

        if (raw is null)
        {
            response.Errors.Add("Manifest JSON must be a JSON object.");
            return response;
        }

        return ValidateManifest(raw);
    }

    public static ValidatePluginManifestResponse ValidateManifest(PluginManifestDto raw)
    {
        var response = new ValidatePluginManifestResponse();
        List<string> errors = response.Errors;
        List<string> warnings = response.Warnings;

        if (raw.SchemaVersion != SupportedSchemaVersion)
        {
            errors.Add($"Unsupported schemaVersion '{raw.SchemaVersion}'. Expected {SupportedSchemaVersion}.");
        }

        string id = (raw.Id ?? string.Empty).Trim().ToLowerInvariant();
        if (!PluginPolicy.IsValidSlug(id))
        {
            errors.Add("Manifest 'id' must be lowercase alphanumeric with hyphens (2-64 characters).");
        }

        string name = (raw.Name ?? string.Empty).Trim();
        if (string.IsNullOrEmpty(name))
        {
            errors.Add("Manifest 'name' is required.");
        }
        else if (name.Length > PluginPolicy.MaxNameLength)
        {
            errors.Add($"Manifest 'name' cannot exceed {PluginPolicy.MaxNameLength} characters.");
        }

        string version = string.IsNullOrWhiteSpace(raw.Version) ? "1.0.0" : raw.Version.Trim();
        if (version.Length > PluginPolicy.MaxManifestVersionLength || !VersionPattern().IsMatch(version))
        {
            errors.Add("Manifest 'version' must follow semantic versioning (e.g. 1.0.0).");
        }

        string? description = string.IsNullOrWhiteSpace(raw.Description) ? null : raw.Description.Trim();
        if (description is not null && description.Length > PluginPolicy.MaxDescriptionLength)
        {
            errors.Add($"Manifest 'description' cannot exceed {PluginPolicy.MaxDescriptionLength} characters.");
        }

        string? author = string.IsNullOrWhiteSpace(raw.Author) ? null : raw.Author.Trim();
        if (author is not null && author.Length > 100)
        {
            errors.Add("Manifest 'author' cannot exceed 100 characters.");
        }

        string? homepageUrl = string.IsNullOrWhiteSpace(raw.HomepageUrl) ? null : raw.HomepageUrl.Trim();
        if (homepageUrl is not null)
        {
            if (homepageUrl.Length > 500
                || !Uri.TryCreate(homepageUrl, UriKind.Absolute, out Uri? uri)
                || !string.Equals(uri.Scheme, Uri.UriSchemeHttps, StringComparison.OrdinalIgnoreCase))
            {
                errors.Add("Manifest 'homepageUrl' must be a valid HTTPS URL.");
            }
        }

        string transport = (raw.Transport ?? string.Empty).Trim().ToLowerInvariant();
        if (transport is not ("pull" or "webhook"))
        {
            errors.Add("Manifest 'transport' must be 'pull' or 'webhook'.");
        }

        List<string> events = [];
        HashSet<string> seenEvents = new(StringComparer.Ordinal);
        if (raw.Events is null || raw.Events.Count == 0)
        {
            errors.Add("Manifest must subscribe to at least one event in 'events'.");
        }
        else
        {
            foreach (string rawEvent in raw.Events)
            {
                string ev = (rawEvent ?? string.Empty).Trim();
                if (!PluginEventTypes.IsSubscribable(ev))
                {
                    errors.Add($"Unknown event type '{ev}' in manifest 'events'.");
                }
                else if (seenEvents.Add(ev))
                {
                    events.Add(ev);
                }
            }
        }

        List<ApiKeyScopeDto> scopes = [];
        HashSet<(string, string)> seenScopes = [];
        if (raw.Scopes is null || raw.Scopes.Count == 0)
        {
            scopes.Add(new ApiKeyScopeDto { Resource = ApiKeyScopes.Bookings, Access = ApiKeyScopes.Read });
        }
        else
        {
            foreach (ApiKeyScopeDto s in raw.Scopes)
            {
                string resource = (s.Resource ?? string.Empty).Trim();
                string access = (s.Access ?? string.Empty).Trim();
                if (!ApiKeyScopes.IsValid(resource, access))
                {
                    errors.Add($"Invalid scope '{resource}:{access}' in manifest 'scopes'.");
                }
                else if (seenScopes.Add((resource, access)))
                {
                    scopes.Add(new ApiKeyScopeDto { Resource = resource, Access = access });
                }
            }
        }

        bool includesGuestPii = scopes.Any(s =>
            string.Equals(s.Resource, ApiKeyScopes.Guests, StringComparison.Ordinal));
        if (includesGuestPii)
        {
            warnings.Add("This plugin requests guest identity access (names, emails, and special requests).");
        }
        if (scopes.Any(s => string.Equals(s.Access, ApiKeyScopes.Write, StringComparison.Ordinal)))
        {
            warnings.Add("This plugin requests write API scopes beyond read-only event consumption.");
        }

        List<PluginConfigFieldDto> schema = [];
        HashSet<string> seenKeys = new(StringComparer.Ordinal);
        if (raw.ConfigSchema is not null)
        {
            if (raw.ConfigSchema.Count > PluginPolicy.MaxManifestConfigFields)
            {
                errors.Add($"Manifest 'configSchema' cannot declare more than {PluginPolicy.MaxManifestConfigFields} fields.");
            }
            else
            {
                foreach (PluginConfigFieldDto field in raw.ConfigSchema)
                {
                    string key = (field.Key ?? string.Empty).Trim();
                    string label = (field.Label ?? string.Empty).Trim();
                    string type = (field.Type ?? "string").Trim().ToLowerInvariant();

                    if (!ConfigKeyPattern().IsMatch(key))
                    {
                        errors.Add($"Invalid configSchema key '{key}'. Keys must start with a letter and use only letters, digits, underscores, or hyphens.");
                        continue;
                    }
                    if (!seenKeys.Add(key))
                    {
                        errors.Add($"Duplicate configSchema key '{key}'.");
                        continue;
                    }
                    if (string.IsNullOrEmpty(label) || label.Length > 100)
                    {
                        errors.Add($"Config field '{key}' requires a label (1-100 characters).");
                    }
                    if (!AllowedFieldTypes.Contains(type))
                    {
                        errors.Add($"Config field '{key}' has unsupported type '{type}'. Expected string, boolean, select, or number.");
                    }

                    List<string>? options = null;
                    if (type == "select")
                    {
                        options = (field.Options ?? [])
                            .Select(o => (o ?? string.Empty).Trim())
                            .Where(o => o.Length > 0)
                            .Distinct(StringComparer.Ordinal)
                            .ToList();
                        if (options.Count == 0)
                        {
                            errors.Add($"Select config field '{key}' must define at least one option.");
                        }
                    }

                    string? pattern = string.IsNullOrWhiteSpace(field.Pattern) ? null : field.Pattern.Trim();
                    if (pattern is not null)
                    {
                        if (pattern.Length > 200)
                        {
                            errors.Add($"Config field '{key}' pattern cannot exceed 200 characters.");
                        }
                        else
                        {
                            try
                            {
                                _ = new Regex(pattern, RegexOptions.CultureInvariant, TimeSpan.FromMilliseconds(200));
                            }
                            catch (ArgumentException)
                            {
                                errors.Add($"Config field '{key}' has an invalid regular expression pattern.");
                            }
                        }
                    }

                    schema.Add(new PluginConfigFieldDto
                    {
                        Key = key,
                        Label = label,
                        Type = type,
                        Required = field.Required,
                        DefaultValue = field.DefaultValue,
                        Placeholder = string.IsNullOrWhiteSpace(field.Placeholder) ? null : field.Placeholder.Trim(),
                        HelpText = string.IsNullOrWhiteSpace(field.HelpText) ? null : field.HelpText.Trim(),
                        Pattern = pattern,
                        Options = options,
                    });
                }
            }
        }

        List<string> setupSteps = [];
        if (raw.SetupSteps is not null)
        {
            if (raw.SetupSteps.Count > PluginPolicy.MaxManifestSetupSteps)
            {
                errors.Add($"Manifest 'setupSteps' cannot exceed {PluginPolicy.MaxManifestSetupSteps} steps.");
            }
            else
            {
                foreach (string step in raw.SetupSteps)
                {
                    string trimmed = (step ?? string.Empty).Trim();
                    if (trimmed.Length == 0) continue;
                    if (trimmed.Length > 300)
                    {
                        errors.Add("Each setup step cannot exceed 300 characters.");
                        break;
                    }
                    setupSteps.Add(trimmed);
                }
            }
        }

        response.IncludesGuestPii = includesGuestPii;
        response.Valid = errors.Count == 0;
        if (response.Valid)
        {
            response.Manifest = new PluginManifestDto
            {
                SchemaVersion = SupportedSchemaVersion,
                Id = id,
                Name = name,
                Version = version,
                Description = description,
                Author = author,
                HomepageUrl = homepageUrl,
                Transport = transport,
                Events = events,
                Scopes = scopes,
                ConfigSchema = schema,
                SetupSteps = setupSteps,
            };
        }

        return response;
    }

    /// <summary>
    /// Validates a config dictionary against a manifest's <c>configSchema</c>, filling in defaults
    /// when <paramref name="applyDefaults"/> is true.
    /// </summary>
    public static Dictionary<string, JsonElement>? ValidateAndNormalizeConfig(
        PluginManifestDto manifest,
        Dictionary<string, JsonElement>? provided,
        bool applyDefaults)
    {
        if (manifest.ConfigSchema.Count == 0)
        {
            return provided;
        }

        Dictionary<string, JsonElement> result = new(StringComparer.Ordinal);
        Dictionary<string, PluginConfigFieldDto> byKey = manifest.ConfigSchema
            .ToDictionary(f => f.Key, StringComparer.Ordinal);

        if (provided is not null)
        {
            foreach ((string key, JsonElement value) in provided)
            {
                if (!byKey.ContainsKey(key))
                {
                    throw new ValidationException($"Unknown configuration key '{key}' for plugin manifest '{manifest.Id}'.")
                    {
                        Code = ErrorCodes.PluginConfigInvalid,
                    };
                }
                result[key] = value;
            }
        }

        foreach (PluginConfigFieldDto field in manifest.ConfigSchema)
        {
            bool hasValue = result.TryGetValue(field.Key, out JsonElement val)
                && val.ValueKind != JsonValueKind.Null
                && val.ValueKind != JsonValueKind.Undefined;

            if (!hasValue && applyDefaults && field.DefaultValue.HasValue
                && field.DefaultValue.Value.ValueKind != JsonValueKind.Null
                && field.DefaultValue.Value.ValueKind != JsonValueKind.Undefined)
            {
                val = field.DefaultValue.Value;
                result[field.Key] = val;
                hasValue = true;
            }

            if (!hasValue)
            {
                if (field.Required)
                {
                    throw new ValidationException($"Configuration field '{field.Label}' ({field.Key}) is required.")
                    {
                        Code = ErrorCodes.PluginConfigInvalid,
                    };
                }
                result.Remove(field.Key);
                continue;
            }

            ValidateFieldValue(field, val);
        }

        return result.Count == 0 ? null : result;
    }

    private static void ValidateFieldValue(PluginConfigFieldDto field, JsonElement value)
    {
        switch (field.Type)
        {
            case "string":
                if (value.ValueKind != JsonValueKind.String)
                {
                    throw new ValidationException($"Configuration field '{field.Key}' must be a string.")
                    {
                        Code = ErrorCodes.PluginConfigInvalid,
                    };
                }
                string str = value.GetString() ?? string.Empty;
                if (field.Required && string.IsNullOrWhiteSpace(str))
                {
                    throw new ValidationException($"Configuration field '{field.Label}' ({field.Key}) is required.")
                    {
                        Code = ErrorCodes.PluginConfigInvalid,
                    };
                }
                if (str.Length > 500)
                {
                    throw new ValidationException($"Configuration field '{field.Key}' cannot exceed 500 characters.")
                    {
                        Code = ErrorCodes.PluginConfigInvalid,
                    };
                }
                if (!string.IsNullOrEmpty(field.Pattern) && str.Length > 0)
                {
                    try
                    {
                        if (!Regex.IsMatch(str, field.Pattern, RegexOptions.CultureInvariant, TimeSpan.FromMilliseconds(200)))
                        {
                            throw new ValidationException($"Configuration field '{field.Label}' ({field.Key}) does not match the required format.")
                            {
                                Code = ErrorCodes.PluginConfigInvalid,
                            };
                        }
                    }
                    catch (RegexMatchTimeoutException)
                    {
                        throw new ValidationException($"Configuration field '{field.Key}' validation timed out.")
                        {
                            Code = ErrorCodes.PluginConfigInvalid,
                        };
                    }
                }
                break;

            case "boolean":
                if (value.ValueKind is not (JsonValueKind.True or JsonValueKind.False))
                {
                    throw new ValidationException($"Configuration field '{field.Key}' must be a boolean.")
                    {
                        Code = ErrorCodes.PluginConfigInvalid,
                    };
                }
                break;

            case "number":
                if (value.ValueKind != JsonValueKind.Number)
                {
                    throw new ValidationException($"Configuration field '{field.Key}' must be a number.")
                    {
                        Code = ErrorCodes.PluginConfigInvalid,
                    };
                }
                break;

            case "select":
                if (value.ValueKind != JsonValueKind.String)
                {
                    throw new ValidationException($"Configuration field '{field.Key}' must be a string option.")
                    {
                        Code = ErrorCodes.PluginConfigInvalid,
                    };
                }
                string selected = value.GetString() ?? string.Empty;
                if (field.Options is null || !field.Options.Contains(selected, StringComparer.Ordinal))
                {
                    throw new ValidationException($"Configuration field '{field.Key}' must be one of: {string.Join(", ", field.Options ?? [])}.")
                    {
                        Code = ErrorCodes.PluginConfigInvalid,
                    };
                }
                break;
        }
    }

    public static string Serialize(PluginManifestDto manifest)
        => JsonSerializer.Serialize(manifest, WriteOptions);

    public static PluginManifestDto? ParseStored(string? manifestJson)
    {
        if (string.IsNullOrWhiteSpace(manifestJson)) return null;
        try
        {
            return JsonSerializer.Deserialize<PluginManifestDto>(manifestJson, ReadOptions);
        }
        catch (JsonException)
        {
            return null;
        }
    }
}
