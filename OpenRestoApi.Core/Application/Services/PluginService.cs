using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Options;
using OpenRestoApi.Core.Application.DTOs;
using OpenRestoApi.Core.Application.Exceptions;
using OpenRestoApi.Core.Application.Interfaces;
using OpenRestoApi.Core.Application.Settings;
using OpenRestoApi.Core.Application.Utilities;
using OpenRestoApi.Core.Domain;

namespace OpenRestoApi.Core.Application.Services;

/// <summary>
/// Owner-only lifecycle management for installed plugins: install, configure, enable/disable,
/// credential rotation, connectivity tests, delivery history, explicit replays, and uninstall.
/// Every mutation enriches <see cref="IAuditScope"/> so the activity log records full provenance.
/// </summary>
public class PluginService(
    IPluginRepository pluginRepository,
    IPluginDeliveryRepository deliveryRepository,
    IAdminApiKeyRepository apiKeyRepository,
    IRestaurantRepository restaurantRepository,
    IBookingRepository bookingRepository,
    IWaitlistRepository waitlistRepository,
    IPluginSecretProtector secretProtector,
    ICurrentUserService currentUser,
    ISystemClock clock,
    IOptions<PluginSettings>? pluginSettings = null,
    IAuditScope? audit = null)
{
    private readonly PluginSettings _settings = pluginSettings?.Value ?? new PluginSettings();
    private readonly IAuditScope _audit = audit ?? NullAuditScope.Instance;

    public async Task<List<PluginDto>> GetAllAsync(int? restaurantId = null)
    {
        List<Plugin> plugins = await pluginRepository.GetAllAsync(restaurantId);
        Dictionary<int, PluginDeliveryCounts> counts = await deliveryRepository.GetCountsByPluginIdsAsync(plugins.Select(p => p.Id));
        return plugins.Select(p => ToDto(p, counts.GetValueOrDefault(p.Id))).ToList();
    }

    public async Task<PluginDto> GetByIdAsync(int id)
    {
        Plugin plugin = await RequirePluginAsync(id);
        Dictionary<int, PluginDeliveryCounts> counts = await deliveryRepository.GetCountsByPluginIdsAsync([plugin.Id]);
        return ToDto(plugin, counts.GetValueOrDefault(plugin.Id));
    }

    public async Task<List<PluginCatalogItemDto>> GetCatalogAsync()
    {
        List<Plugin> installed = await pluginRepository.GetAllAsync(null);
        Dictionary<string, int> countsByManifestId = installed
            .Where(p => !string.IsNullOrWhiteSpace(p.ManifestId))
            .GroupBy(p => p.ManifestId!, StringComparer.Ordinal)
            .ToDictionary(g => g.Key, g => g.Count(), StringComparer.Ordinal);

        return BuiltInPluginCatalog.All
            .Select(entry => new PluginCatalogItemDto
            {
                Manifest = entry.Manifest,
                BuiltIn = true,
                Category = entry.Category,
                InstalledCount = countsByManifestId.GetValueOrDefault(entry.Manifest.Id),
            })
            .ToList();
    }

    public ValidatePluginManifestResponse ValidateManifest(ValidatePluginManifestRequest req)
    {
        _audit.Suppress();
        return PluginManifestValidator.ParseAndValidate(req.ManifestJson);
    }

    public async Task<PluginManifestDto> ExportManifestAsync(int id)
    {
        Plugin plugin = await RequirePluginAsync(id);
        PluginManifestDto? stored = PluginManifestValidator.ParseStored(plugin.ManifestJson);
        if (stored is not null)
        {
            return stored;
        }

        return new PluginManifestDto
        {
            SchemaVersion = PluginManifestValidator.SupportedSchemaVersion,
            Id = plugin.Slug,
            Name = plugin.Name,
            Version = "1.0.0",
            Description = plugin.Description,
            Transport = plugin.Transport.ToString().ToLowerInvariant(),
            Events = PluginEventPayloadBuilder.ParseEvents(plugin.EventsJson),
            Scopes = plugin.ApiKey is not null ? ApiKeyScopeDto.ParseList(plugin.ApiKey.ScopesJson) : DefaultScopes(),
            ConfigSchema = [],
            SetupSteps = [],
        };
    }

    public async Task<PluginCredentialsDto> ImportManifestAsync(ImportPluginManifestRequest req)
    {
        PluginManifestDto manifest;
        if (!string.IsNullOrWhiteSpace(req.CatalogId))
        {
            (string Category, PluginManifestDto Manifest)? entry = BuiltInPluginCatalog.FindById(req.CatalogId);
            if (entry is null)
            {
                throw new NotFoundException($"Catalog plugin '{req.CatalogId}' was not found.")
                {
                    Code = ErrorCodes.PluginCatalogItemNotFound,
                };
            }
            manifest = entry.Value.Manifest;
        }
        else if (!string.IsNullOrWhiteSpace(req.ManifestJson))
        {
            ValidatePluginManifestResponse validation = PluginManifestValidator.ParseAndValidate(req.ManifestJson);
            if (!validation.Valid || validation.Manifest is null)
            {
                throw new ValidationException(string.Join(" ", validation.Errors))
                {
                    Code = ErrorCodes.PluginManifestInvalid,
                };
            }
            manifest = validation.Manifest;
        }
        else
        {
            throw new ValidationException("Either catalogId or manifestJson is required.")
            {
                Code = ErrorCodes.PluginManifestInvalid,
            };
        }

        string displayName = string.IsNullOrWhiteSpace(req.Name) ? manifest.Name : req.Name.Trim();
        string slug;
        if (!string.IsNullOrWhiteSpace(req.Slug))
        {
            slug = NormalizeSlug(req.Slug, displayName);
        }
        else
        {
            string baseSlug = NormalizeSlug(string.IsNullOrWhiteSpace(req.Name) ? manifest.Id : null, displayName);
            slug = await ResolveAvailableSlugAsync(baseSlug);
        }

        List<string> events = req.Events is { Count: > 0 } ? req.Events : manifest.Events;
        List<ApiKeyScopeDto> scopes = manifest.Scopes
            .Select(s => new ApiKeyScopeDto { Resource = s.Resource, Access = s.Access })
            .ToList();

        if (req.IncludeGuestPii == false)
        {
            scopes = scopes
                .Where(s => !string.Equals(s.Resource, ApiKeyScopes.Guests, StringComparison.Ordinal))
                .ToList();
        }
        else if (req.IncludeGuestPii == true
            && !scopes.Any(s => string.Equals(s.Resource, ApiKeyScopes.Guests, StringComparison.Ordinal)))
        {
            scopes.Add(new ApiKeyScopeDto { Resource = ApiKeyScopes.Guests, Access = ApiKeyScopes.Read });
        }

        Dictionary<string, JsonElement>? normalizedConfig = PluginManifestValidator.ValidateAndNormalizeConfig(
            manifest,
            req.Config,
            applyDefaults: true);

        return await InstallCoreAsync(
            new InstallPluginRequest
            {
                Name = displayName,
                Slug = slug,
                Description = manifest.Description,
                Transport = manifest.Transport,
                RestaurantId = req.RestaurantId,
                Events = events,
                Scopes = scopes,
                WebhookUrl = req.WebhookUrl,
                Config = normalizedConfig,
            },
            manifest);
    }

    public Task<PluginCredentialsDto> InstallAsync(InstallPluginRequest req)
        => InstallCoreAsync(req, manifest: null);

    private async Task<PluginCredentialsDto> InstallCoreAsync(InstallPluginRequest req, PluginManifestDto? manifest)
    {
        int callerId = RequireCallerId();
        string name = NormalizeName(req.Name);
        string slug = NormalizeSlug(req.Slug, name);
        string? description = NormalizeDescription(req.Description);
        PluginTransport transport = ParseTransport(req.Transport);
        List<string> events = NormalizeEvents(req.Events);
        List<ApiKeyScopeDto> scopes = NormalizeScopes(req.Scopes);
        string? webhookUrl = ValidateWebhookUrl(transport, req.WebhookUrl);
        string? configJson = SerializeConfig(req.Config);

        if (req.RestaurantId.HasValue)
        {
            await RequireActiveRestaurantAsync(req.RestaurantId.Value);
        }

        if (await pluginRepository.GetBySlugAsync(slug) is not null)
        {
            throw new ConflictException($"A plugin with slug '{slug}' is already installed.")
            {
                Code = ErrorCodes.PluginSlugTaken,
                Args = new Dictionary<string, object> { ["slug"] = slug },
            };
        }

        DateTime now = clock.UtcNow;
        (AdminApiKey apiKey, string rawApiKey) = await MintPluginKeyAsync(callerId, name, scopes, now);

        string? rawWebhookSecret = transport == PluginTransport.Webhook
            ? PluginWebhookSignature.GenerateSecret()
            : null;

        var plugin = new Plugin
        {
            Name = name,
            Slug = slug,
            Description = description,
            Transport = transport,
            RestaurantId = req.RestaurantId,
            EventsJson = JsonSerializer.Serialize(events, PluginEventPayloadBuilder.JsonOptions),
            WebhookUrl = webhookUrl,
            EncryptedWebhookSecret = rawWebhookSecret is null ? null : secretProtector.Encrypt(rawWebhookSecret),
            ConfigJson = configJson,
            ManifestId = manifest?.Id,
            ManifestVersion = manifest?.Version,
            ManifestJson = manifest is null ? null : PluginManifestValidator.Serialize(manifest),
            ApiKeyId = apiKey.Id,
            ApiKey = apiKey,
            Enabled = false,
            CreatedAt = now,
            UpdatedAt = now,
        };

        await pluginRepository.AddAsync(plugin);

        string summary = manifest is not null
            ? $"Installed {transport.ToString().ToLowerInvariant()} plugin \"{plugin.Name}\" from manifest {manifest.Id} v{manifest.Version}"
            : $"Installed {transport.ToString().ToLowerInvariant()} plugin \"{plugin.Name}\"";

        _audit.Describe(
            AuditActions.PluginInstall,
            AuditTargets.Plugin,
            AuditTargets.IdOf(plugin.Id),
            plugin.Name,
            plugin.RestaurantId,
            summary);

        Plugin reloaded = await pluginRepository.GetByIdAsync(plugin.Id) ?? plugin;
        return new PluginCredentialsDto
        {
            Plugin = ToDto(reloaded, new PluginDeliveryCounts(0, 0)),
            ApiKey = rawApiKey,
            WebhookSecret = rawWebhookSecret,
        };
    }

    private async Task<string> ResolveAvailableSlugAsync(string baseSlug)
    {
        if (await pluginRepository.GetBySlugAsync(baseSlug) is null)
        {
            return baseSlug;
        }

        for (int suffix = 2; suffix <= 99; suffix++)
        {
            string suffixStr = $"-{suffix}";
            int maxBaseLen = PluginPolicy.MaxSlugLength - suffixStr.Length;
            string trimmedBase = baseSlug.Length > maxBaseLen ? baseSlug[..maxBaseLen].TrimEnd('-') : baseSlug;
            string candidate = trimmedBase + suffixStr;
            if (await pluginRepository.GetBySlugAsync(candidate) is null)
            {
                return candidate;
            }
        }

        return baseSlug;
    }

    public async Task<PluginDto> UpdateAsync(int id, UpdatePluginRequest req)
    {
        Plugin plugin = await RequirePluginAsync(id);

        if (req.Name is not null)
        {
            string nextName = NormalizeName(req.Name);
            _audit.RecordChange("name", plugin.Name, nextName);
            plugin.Name = nextName;
            if (plugin.ApiKey is not null)
            {
                plugin.ApiKey.Name = KeyNameForPlugin(nextName);
            }
        }

        if (req.Description is not null)
        {
            string? nextDesc = NormalizeDescription(req.Description);
            _audit.RecordChange("description", plugin.Description, nextDesc);
            plugin.Description = nextDesc;
        }

        if (req.ClearRestaurantScope)
        {
            _audit.RecordChange("restaurantId", plugin.RestaurantId, null);
            plugin.RestaurantId = null;
        }
        else if (req.RestaurantId.HasValue)
        {
            await RequireActiveRestaurantAsync(req.RestaurantId.Value);
            _audit.RecordChange("restaurantId", plugin.RestaurantId, req.RestaurantId.Value);
            plugin.RestaurantId = req.RestaurantId.Value;
        }

        if (req.Events is not null)
        {
            List<string> nextEvents = NormalizeEvents(req.Events);
            string nextJson = JsonSerializer.Serialize(nextEvents, PluginEventPayloadBuilder.JsonOptions);
            _audit.RecordChange("events", plugin.EventsJson, nextJson);
            plugin.EventsJson = nextJson;
        }

        if (req.WebhookUrl is not null)
        {
            string? nextUrl = ValidateWebhookUrl(plugin.Transport, req.WebhookUrl);
            _audit.RecordChange("webhookUrl", plugin.WebhookUrl, nextUrl);
            plugin.WebhookUrl = nextUrl;
        }

        if (req.ClearConfig)
        {
            _audit.RecordChange("config", plugin.ConfigJson is not null ? "configured" : null, null);
            plugin.ConfigJson = null;
        }
        else if (req.Config is not null)
        {
            PluginManifestDto? storedManifest = PluginManifestValidator.ParseStored(plugin.ManifestJson);
            Dictionary<string, JsonElement>? validated = storedManifest is not null
                ? PluginManifestValidator.ValidateAndNormalizeConfig(storedManifest, req.Config, applyDefaults: false)
                : req.Config;
            string? nextConfig = SerializeConfig(validated);
            _audit.RecordChange("config", plugin.ConfigJson is not null ? "configured" : null, nextConfig is not null ? "configured" : null);
            plugin.ConfigJson = nextConfig;
        }

        plugin.UpdatedAt = clock.UtcNow;
        await pluginRepository.SaveChangesAsync();

        _audit.Describe(
            AuditActions.PluginUpdate,
            AuditTargets.Plugin,
            AuditTargets.IdOf(plugin.Id),
            plugin.Name,
            plugin.RestaurantId,
            $"Updated plugin \"{plugin.Name}\"");

        Plugin reloaded = await pluginRepository.GetByIdAsync(plugin.Id) ?? plugin;
        Dictionary<int, PluginDeliveryCounts> counts = await deliveryRepository.GetCountsByPluginIdsAsync([plugin.Id]);
        return ToDto(reloaded, counts.GetValueOrDefault(plugin.Id));
    }

    public async Task<PluginDto> SetEnabledAsync(int id, bool enabled)
    {
        Plugin plugin = await RequirePluginAsync(id);
        bool previous = plugin.Enabled;

        plugin.Enabled = enabled;
        if (enabled)
        {
            plugin.ConsecutiveFailures = 0;
            plugin.AutoPausedAt = null;
        }
        plugin.UpdatedAt = clock.UtcNow;
        await pluginRepository.SaveChangesAsync();

        _audit.RecordChange("enabled", previous, enabled);
        _audit.Describe(
            enabled ? AuditActions.PluginEnable : AuditActions.PluginDisable,
            AuditTargets.Plugin,
            AuditTargets.IdOf(plugin.Id),
            plugin.Name,
            plugin.RestaurantId,
            enabled ? $"Enabled plugin \"{plugin.Name}\"" : $"Disabled plugin \"{plugin.Name}\"");

        Dictionary<int, PluginDeliveryCounts> counts = await deliveryRepository.GetCountsByPluginIdsAsync([plugin.Id]);
        return ToDto(plugin, counts.GetValueOrDefault(plugin.Id));
    }

    /// <summary>
    /// Rotates the plugin's API key (and webhook signing secret for webhook plugins). For pull
    /// plugins, any queued/leased deliveries are retired as <see cref="PluginDeliveryStatus.Uncertain"/>
    /// so a replacement device with an empty local journal never silently replays ambiguous jobs.
    /// </summary>
    public async Task<PluginCredentialsDto> RotateCredentialsAsync(int id)
    {
        int callerId = RequireCallerId();
        Plugin plugin = await RequirePluginAsync(id);
        DateTime now = clock.UtcNow;

        List<ApiKeyScopeDto> scopes = plugin.ApiKey is not null
            ? ApiKeyScopeDto.ParseList(plugin.ApiKey.ScopesJson)
            : DefaultScopes();

        if (plugin.ApiKey is not null && plugin.ApiKey.RevokedAt is null)
        {
            plugin.ApiKey.RevokedAt = now;
        }

        if (plugin.Transport == PluginTransport.Pull)
        {
            await deliveryRepository.RetirePendingForPluginAsync(plugin.Id, PluginPolicy.ReasonCredentialsRotated, now);
        }

        (AdminApiKey newKey, string rawApiKey) = await MintPluginKeyAsync(callerId, plugin.Name, scopes, now);
        plugin.ApiKeyId = newKey.Id;
        plugin.ApiKey = newKey;

        string? rawWebhookSecret = null;
        if (plugin.Transport == PluginTransport.Webhook)
        {
            rawWebhookSecret = PluginWebhookSignature.GenerateSecret();
            plugin.EncryptedWebhookSecret = secretProtector.Encrypt(rawWebhookSecret);
        }

        plugin.UpdatedAt = now;
        await pluginRepository.SaveChangesAsync();

        _audit.RecordChange("credentials", "previous", "rotated");
        _audit.Describe(
            AuditActions.PluginRotateCredentials,
            AuditTargets.Plugin,
            AuditTargets.IdOf(plugin.Id),
            plugin.Name,
            plugin.RestaurantId,
            $"Rotated credentials for plugin \"{plugin.Name}\"");

        Dictionary<int, PluginDeliveryCounts> counts = await deliveryRepository.GetCountsByPluginIdsAsync([plugin.Id]);
        return new PluginCredentialsDto
        {
            Plugin = ToDto(plugin, counts.GetValueOrDefault(plugin.Id)),
            ApiKey = rawApiKey,
            WebhookSecret = rawWebhookSecret,
        };
    }

    public async Task<PluginDeliveryDto> QueueTestAsync(int id)
    {
        Plugin plugin = await RequirePluginAsync(id);
        DateTime now = clock.UtcNow;
        Restaurant? restaurant = plugin.RestaurantId.HasValue
            ? await restaurantRepository.FindByIdAsync(plugin.RestaurantId.Value)
            : null;

        var delivery = new PluginDelivery
        {
            DeliveryRef = PluginEventPublisher.NewDeliveryRef(),
            PluginId = plugin.Id,
            RestaurantId = plugin.RestaurantId,
            EventType = PluginEventTypes.PluginTest,
            TargetType = AuditTargets.Plugin,
            TargetId = AuditTargets.IdOf(plugin.Id),
            TargetRef = plugin.Slug,
            PayloadJson = PluginEventPayloadBuilder.BuildTestPayload(plugin, restaurant, now),
            Status = PluginDeliveryStatus.Queued,
            CreatedAt = now,
            AvailableAt = now,
        };

        await deliveryRepository.AddAsync(delivery);

        _audit.Describe(
            AuditActions.PluginTest,
            AuditTargets.Plugin,
            AuditTargets.IdOf(plugin.Id),
            plugin.Name,
            plugin.RestaurantId,
            $"Queued test event for plugin \"{plugin.Name}\"");

        return ToDeliveryDto(delivery);
    }

    public async Task<PluginDeliveryPageDto> GetDeliveriesAsync(int id, bool problemsOnly, int page, int pageSize)
    {
        _ = await RequirePluginAsync(id);
        int clampedPage = Math.Max(1, page);
        int clampedSize = Math.Clamp(pageSize, 1, 100);

        (List<PluginDelivery> items, int total) = await deliveryRepository.GetPagedAsync(id, problemsOnly, clampedPage, clampedSize);
        return new PluginDeliveryPageDto
        {
            Items = items.Select(ToDeliveryDto).ToList(),
            TotalCount = total,
            Page = clampedPage,
            PageSize = clampedSize,
        };
    }

    /// <summary>
    /// Creates an explicit fresh delivery from the current live entity (never replaying a stale
    /// terminal snapshot, whose PII was already scrubbed).
    /// </summary>
    public async Task<PluginDeliveryDto> ReplayDeliveryAsync(int id, string deliveryRef)
    {
        Plugin plugin = await RequirePluginAsync(id);
        PluginDelivery original = await deliveryRepository.GetByRefAsync(plugin.Id, deliveryRef)
            ?? throw new NotFoundException($"Delivery '{deliveryRef}' was not found for this plugin.")
            {
                Code = ErrorCodes.PluginDeliveryNotFound,
            };

        if (!PluginPolicy.IsTerminal(original.Status))
        {
            throw new ConflictException("Only completed or failed deliveries can be replayed.")
            {
                Code = ErrorCodes.PluginDeliveryNotReplayable,
            };
        }

        if (await deliveryRepository.HasPendingReplayOfAsync(plugin.Id, original.DeliveryRef))
        {
            throw new ConflictException("A replay for this delivery is already queued.")
            {
                Code = ErrorCodes.PluginDeliveryNotReplayable,
            };
        }

        DateTime now = clock.UtcNow;
        bool includeGuests = PluginEventPayloadBuilder.PluginCanReadGuests(plugin);
        string payload;

        if (original.EventType == PluginEventTypes.PluginTest)
        {
            Restaurant? restaurant = plugin.RestaurantId.HasValue
                ? await restaurantRepository.FindByIdAsync(plugin.RestaurantId.Value)
                : null;
            payload = PluginEventPayloadBuilder.BuildTestPayload(plugin, restaurant, now);
        }
        else if (original.TargetType == AuditTargets.Booking && int.TryParse(original.TargetId, out int bookingId))
        {
            Booking booking = await bookingRepository.GetByIdAsync(bookingId)
                ?? throw new ConflictException("The booking for this delivery no longer exists.")
                {
                    Code = ErrorCodes.PluginDeliveryNotReplayable,
                };
            Restaurant? restaurant = booking.Restaurant ?? await restaurantRepository.FindByIdAsync(booking.RestaurantId);
            payload = PluginEventPayloadBuilder.BuildBookingPayload(
                original.EventType, booking, restaurant, includeGuests, now, isReplay: true);
        }
        else if (original.TargetType == AuditTargets.WaitlistEntry && int.TryParse(original.TargetId, out int entryId))
        {
            WaitlistEntry entry = await waitlistRepository.GetByIdAsync(entryId)
                ?? throw new ConflictException("The waitlist entry for this delivery no longer exists.")
                {
                    Code = ErrorCodes.PluginDeliveryNotReplayable,
                };
            Restaurant restaurant = await restaurantRepository.FindByIdAsync(entry.RestaurantId)
                ?? throw new ConflictException("The location for this delivery no longer exists.")
                {
                    Code = ErrorCodes.PluginDeliveryNotReplayable,
                };
            payload = PluginEventPayloadBuilder.BuildWaitlistPayload(
                original.EventType, entry, restaurant, includeGuests, now, isReplay: true);
        }
        else
        {
            throw new ConflictException("This delivery cannot be replayed because its target cannot be resolved.")
            {
                Code = ErrorCodes.PluginDeliveryNotReplayable,
            };
        }

        var replay = new PluginDelivery
        {
            DeliveryRef = PluginEventPublisher.NewDeliveryRef(),
            PluginId = plugin.Id,
            RestaurantId = original.RestaurantId,
            EventType = original.EventType,
            TargetType = original.TargetType,
            TargetId = original.TargetId,
            TargetRef = original.TargetRef,
            PayloadJson = payload,
            Status = PluginDeliveryStatus.Queued,
            ReplayOfDeliveryRef = original.DeliveryRef,
            CreatedAt = now,
            AvailableAt = now,
        };

        await deliveryRepository.AddAsync(replay);

        string targetLabel = string.IsNullOrEmpty(original.TargetRef) ? plugin.Name : $"{plugin.Name} · {original.TargetRef}";
        _audit.Describe(
            AuditActions.PluginReplay,
            AuditTargets.Plugin,
            AuditTargets.IdOf(plugin.Id),
            targetLabel,
            original.RestaurantId ?? plugin.RestaurantId,
            $"Replayed {original.EventType} delivery via plugin \"{plugin.Name}\"");

        return ToDeliveryDto(replay);
    }

    public async Task UninstallAsync(int id)
    {
        Plugin plugin = await RequirePluginAsync(id);
        DateTime now = clock.UtcNow;

        if (plugin.ApiKey is not null && plugin.ApiKey.RevokedAt is null)
        {
            plugin.ApiKey.RevokedAt = now;
            await apiKeyRepository.SaveChangesAsync();
        }

        await deliveryRepository.RetirePendingForPluginAsync(plugin.Id, PluginPolicy.ReasonPluginUninstalled, now);

        string name = plugin.Name;
        int? restaurantId = plugin.RestaurantId;
        int pluginId = plugin.Id;

        await pluginRepository.RemoveAsync(plugin);

        _audit.Describe(
            AuditActions.PluginUninstall,
            AuditTargets.Plugin,
            AuditTargets.IdOf(pluginId),
            name,
            restaurantId,
            $"Uninstalled plugin \"{name}\"");
    }

    private async Task<(AdminApiKey Key, string RawKey)> MintPluginKeyAsync(
        int userId,
        string pluginName,
        List<ApiKeyScopeDto> scopes,
        DateTime now)
    {
        var key = new AdminApiKey
        {
            UserId = userId,
            Name = KeyNameForPlugin(pluginName),
            ScopesJson = ApiKeyScopeDto.Serialize(scopes),
            CreatedAt = now,
            ExpiresAt = null,
            KeyHash = Guid.NewGuid().ToString("N"),
            Prefix = "pending",
            IsPluginManaged = true,
        };
        await apiKeyRepository.AddAsync(key);

        string rawKey = ApiKeyCrypto.GenerateRawKey(key.Id);
        key.KeyHash = ApiKeyCrypto.Hash(rawKey);
        key.Prefix = ApiKeyCrypto.DisplayPrefix(rawKey);
        await apiKeyRepository.SaveChangesAsync();

        return (key, rawKey);
    }

    private static string KeyNameForPlugin(string pluginName)
    {
        const string prefix = "Plugin: ";
        int maxPluginChars = ApiKeyFields.MaxNameLength - prefix.Length;
        string clipped = pluginName.Length <= maxPluginChars ? pluginName : pluginName[..maxPluginChars];
        return $"{prefix}{clipped}";
    }

    private async Task<Plugin> RequirePluginAsync(int id)
        => await pluginRepository.GetByIdAsync(id)
            ?? throw new NotFoundException($"Plugin {id} not found.")
            {
                Code = ErrorCodes.PluginNotFound,
                Args = new Dictionary<string, object> { ["id"] = id },
            };

    private async Task RequireActiveRestaurantAsync(int restaurantId)
    {
        Restaurant? restaurant = await restaurantRepository.FindByIdAsync(restaurantId);
        if (restaurant is null || restaurant.IsArchived)
        {
            throw new NotFoundException($"Restaurant {restaurantId} not found.")
            {
                Code = ErrorCodes.RestaurantNotFound,
                Args = new Dictionary<string, object> { ["id"] = restaurantId },
            };
        }
    }

    private int RequireCallerId()
        => currentUser.UserId
            ?? throw new BusinessRuleException("The calling account could not be identified.");

    private static string NormalizeName(string? name)
    {
        string trimmed = (name ?? string.Empty).Trim();
        if (trimmed.Length == 0)
        {
            throw new ValidationException("Plugin name is required.") { Code = ErrorCodes.PluginNameRequired };
        }
        if (trimmed.Length > PluginPolicy.MaxNameLength)
        {
            throw new ValidationException($"Plugin name cannot exceed {PluginPolicy.MaxNameLength} characters.")
            {
                Code = ErrorCodes.PluginNameTooLong,
                Args = new Dictionary<string, object> { ["max"] = PluginPolicy.MaxNameLength },
            };
        }
        return trimmed;
    }

    private static string NormalizeSlug(string? rawSlug, string fallbackName)
    {
        string candidate = string.IsNullOrWhiteSpace(rawSlug)
            ? Slugify(fallbackName)
            : rawSlug.Trim().ToLowerInvariant();

        if (!PluginPolicy.IsValidSlug(candidate))
        {
            throw new ValidationException("Plugin slug must use lowercase letters, digits, and hyphens.")
            {
                Code = ErrorCodes.PluginSlugInvalid,
            };
        }
        return candidate;
    }

    private static string Slugify(string value)
    {
        var sb = new StringBuilder();
        bool lastWasHyphen = false;
        foreach (char c in value.ToLowerInvariant())
        {
            if (char.IsAsciiLetterOrDigit(c))
            {
                sb.Append(c);
                lastWasHyphen = false;
            }
            else if (!lastWasHyphen && sb.Length > 0)
            {
                sb.Append('-');
                lastWasHyphen = true;
            }
        }
        string result = sb.ToString().Trim('-');
        if (result.Length > PluginPolicy.MaxSlugLength)
        {
            result = result[..PluginPolicy.MaxSlugLength].Trim('-');
        }
        return result;
    }

    private static string? NormalizeDescription(string? description)
    {
        if (string.IsNullOrWhiteSpace(description)) return null;
        string trimmed = description.Trim();
        if (trimmed.Length > PluginPolicy.MaxDescriptionLength)
        {
            throw new ValidationException($"Plugin description cannot exceed {PluginPolicy.MaxDescriptionLength} characters.")
            {
                Code = ErrorCodes.PluginDescriptionTooLong,
                Args = new Dictionary<string, object> { ["max"] = PluginPolicy.MaxDescriptionLength },
            };
        }
        return trimmed;
    }

    private static PluginTransport ParseTransport(string? transport)
    {
        if (string.Equals(transport?.Trim(), "pull", StringComparison.OrdinalIgnoreCase))
            return PluginTransport.Pull;
        if (string.Equals(transport?.Trim(), "webhook", StringComparison.OrdinalIgnoreCase))
            return PluginTransport.Webhook;

        throw new ValidationException("Plugin transport must be 'pull' or 'webhook'.")
        {
            Code = ErrorCodes.PluginTransportInvalid,
        };
    }

    private static List<string> NormalizeEvents(List<string>? events)
    {
        if (events is null || events.Count == 0)
        {
            throw new ValidationException("At least one subscribed event is required.")
            {
                Code = ErrorCodes.PluginEventsRequired,
            };
        }

        List<string> normalized = [];
        HashSet<string> seen = new(StringComparer.Ordinal);
        foreach (string raw in events)
        {
            string value = (raw ?? string.Empty).Trim();
            if (!PluginEventTypes.IsSubscribable(value))
            {
                throw new ValidationException($"Unknown plugin event '{value}'.")
                {
                    Code = ErrorCodes.PluginEventInvalid,
                    Args = new Dictionary<string, object> { ["event"] = value },
                };
            }
            if (seen.Add(value))
            {
                normalized.Add(value);
            }
        }

        return normalized;
    }

    private static List<ApiKeyScopeDto> DefaultScopes()
        => [new ApiKeyScopeDto { Resource = ApiKeyScopes.Bookings, Access = ApiKeyScopes.Read }];

    private static List<ApiKeyScopeDto> NormalizeScopes(List<ApiKeyScopeDto>? scopes)
    {
        if (scopes is null || scopes.Count == 0)
        {
            return DefaultScopes();
        }

        List<ApiKeyScopeDto> normalized = [];
        HashSet<(string, string)> seen = [];
        foreach (ApiKeyScopeDto scope in scopes)
        {
            if (!ApiKeyScopes.IsValid(scope.Resource, scope.Access))
            {
                throw new ValidationException($"Invalid scope '{scope.Resource}:{scope.Access}'.")
                {
                    Code = ErrorCodes.ApiKeyScopeInvalid,
                    Args = new Dictionary<string, object>
                    {
                        ["resource"] = scope.Resource ?? string.Empty,
                        ["access"] = scope.Access ?? string.Empty,
                    },
                };
            }
            if (seen.Add((scope.Resource, scope.Access)))
            {
                normalized.Add(new ApiKeyScopeDto { Resource = scope.Resource, Access = scope.Access });
            }
        }

        return normalized;
    }

    private string? ValidateWebhookUrl(PluginTransport transport, string? rawUrl)
    {
        if (transport == PluginTransport.Pull)
        {
            return null;
        }

        if (string.IsNullOrWhiteSpace(rawUrl))
        {
            throw new ValidationException("Webhook URL is required for webhook plugins.")
            {
                Code = ErrorCodes.PluginWebhookUrlRequired,
            };
        }

        if (rawUrl.Trim().Length > PluginPolicy.MaxWebhookUrlLength
            || !PluginWebhookUrlValidator.TryValidate(rawUrl, _settings, out string normalized))
        {
            throw new ValidationException("Webhook URL must be a valid public HTTPS URL.")
            {
                Code = ErrorCodes.PluginWebhookUrlInvalid,
            };
        }

        return normalized;
    }

    private static string? SerializeConfig(Dictionary<string, JsonElement>? config)
    {
        if (config is null || config.Count == 0) return null;
        string json = JsonSerializer.Serialize(config, PluginEventPayloadBuilder.JsonOptions);
        if (json.Length > PluginPolicy.MaxConfigJsonLength)
        {
            throw new ValidationException($"Plugin config cannot exceed {PluginPolicy.MaxConfigJsonLength} bytes.")
            {
                Code = ErrorCodes.PluginConfigInvalid,
            };
        }
        return json;
    }

    private static PluginDto ToDto(Plugin plugin, PluginDeliveryCounts? counts) => new()
    {
        Id = plugin.Id,
        Name = plugin.Name,
        Slug = plugin.Slug,
        Description = plugin.Description,
        Transport = plugin.Transport.ToString().ToLowerInvariant(),
        RestaurantId = plugin.RestaurantId,
        RestaurantName = plugin.Restaurant?.Name,
        Events = PluginEventPayloadBuilder.ParseEvents(plugin.EventsJson),
        Scopes = plugin.ApiKey is not null ? ApiKeyScopeDto.ParseList(plugin.ApiKey.ScopesJson) : [],
        ApiKeyPrefix = plugin.ApiKey?.Prefix,
        WebhookUrl = plugin.WebhookUrl,
        HasWebhookSecret = !string.IsNullOrEmpty(plugin.EncryptedWebhookSecret),
        Config = PluginEventPayloadBuilder.ParseConfig(plugin.ConfigJson),
        ManifestId = plugin.ManifestId,
        ManifestVersion = plugin.ManifestVersion,
        Manifest = PluginManifestValidator.ParseStored(plugin.ManifestJson),
        Enabled = plugin.Enabled,
        ConsecutiveFailures = plugin.ConsecutiveFailures,
        AutoPausedAt = plugin.AutoPausedAt,
        LastSeenAt = plugin.LastSeenAt,
        CreatedAt = plugin.CreatedAt,
        UpdatedAt = plugin.UpdatedAt,
        Counts = new PluginDeliveryCountsDto
        {
            Pending = counts?.Pending ?? 0,
            Problems = counts?.Problems ?? 0,
        },
    };

    private static PluginDeliveryDto ToDeliveryDto(PluginDelivery d) => new()
    {
        DeliveryRef = d.DeliveryRef,
        EventType = d.EventType,
        TargetType = d.TargetType,
        TargetId = d.TargetId,
        TargetRef = d.TargetRef,
        RestaurantId = d.RestaurantId,
        Status = d.Status.ToString().ToLowerInvariant(),
        Attempts = d.Attempts,
        Reason = d.Reason,
        ReplayOfDeliveryRef = d.ReplayOfDeliveryRef,
        CreatedAt = d.CreatedAt,
        CompletedAt = d.CompletedAt,
        CanReplay = PluginPolicy.IsTerminal(d.Status),
    };
}
