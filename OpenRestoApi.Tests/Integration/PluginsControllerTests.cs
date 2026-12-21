using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using OpenRestoApi.Core.Application.DTOs;
using OpenRestoApi.Core.Application.Utilities;
using OpenRestoApi.Core.Domain;
using OpenRestoApi.Infrastructure.Auth;
using OpenRestoApi.Infrastructure.Persistence;

namespace OpenRestoApi.Tests.Integration;

public sealed class PluginsControllerTests(TestWebAppFactory factory) : IClassFixture<TestWebAppFactory>
{
    private static readonly JsonSerializerOptions JsonOptions = new() { PropertyNameCaseInsensitive = true };

    private HttpClient CreateApiKeyClient(string rawApiKey)
    {
        HttpClient client = factory.CreateClient();
        client.DefaultRequestHeaders.Add(ApiKeyClaimTypes.HeaderName, rawApiKey);
        return client;
    }

    private async Task<(int RestaurantId, int SectionId, int TableId)> SeedVenueAsync(string name)
    {
        using IServiceScope scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var restaurant = new Restaurant
        {
            Name = name,
            Timezone = "UTC",
            OpenTime = "00:00",
            CloseTime = "23:59",
            OpenDays = "1,2,3,4,5,6,7",
        };
        var section = new Section { Name = "Main", Restaurant = restaurant };
        var table = new Table { Name = "T1", Seats = 4, Section = section };
        db.Restaurants.Add(restaurant);
        db.Sections.Add(section);
        db.Tables.Add(table);
        await db.SaveChangesAsync();
        return (restaurant.Id, section.Id, table.Id);
    }

    [Fact]
    public async Task DeletingALocation_RevokesTheKeysOfItsPlugins()
    {
        (int restaurantId, _, _) = await SeedVenueAsync("Closing Venue");
        using HttpClient owner = factory.CreateAuthenticatedClient();
        using HttpClient scoped = CreateApiKeyClient(await InstallPullPluginAsync(owner, "Closing Bridge", restaurantId));
        using HttpClient global = CreateApiKeyClient(await InstallPullPluginAsync(owner, "Global Bridge", null));
        Assert.Equal(HttpStatusCode.OK, (await scoped.GetAsync("/api/admin/bookings")).StatusCode);
        using (IServiceScope scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            (await db.Restaurants.FindAsync(restaurantId))!.IsArchived = true;
            await db.SaveChangesAsync();
        }

        (await owner.DeleteAsync($"/api/admin/restaurants/{restaurantId}")).EnsureSuccessStatusCode();

        Assert.Equal(HttpStatusCode.Unauthorized, (await scoped.GetAsync("/api/admin/bookings")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await global.GetAsync("/api/admin/bookings")).StatusCode);
    }

    private static async Task<string> InstallPullPluginAsync(HttpClient owner, string name, int? restaurantId)
    {
        using HttpResponseMessage res = await owner.PostAsJsonAsync("/api/admin/plugins", new InstallPluginRequest
        {
            Name = name,
            Transport = "pull",
            RestaurantId = restaurantId,
            Events = [PluginEventTypes.BookingCreated],
            Scopes = [new ApiKeyScopeDto { Resource = ApiKeyScopes.Bookings, Access = ApiKeyScopes.Read }],
        });
        res.EnsureSuccessStatusCode();
        return (await res.Content.ReadFromJsonAsync<PluginCredentialsDto>(JsonOptions))!.ApiKey;
    }

    [Fact]
    public async Task PullPlugin_EndToEndLifecycle_ClaimsLeasesScrubsPiiAndAuditsAllActions()
    {
        (int restaurantId, int sectionId, int tableId) = await SeedVenueAsync("Plugin Test Venue");
        using HttpClient owner = factory.CreateAuthenticatedClient();
        using HttpClient anon = factory.CreateClient();

        Assert.Equal(HttpStatusCode.Unauthorized, (await anon.GetAsync("/api/admin/plugins")).StatusCode);

        // 1. Install pull plugin (disabled by default, no guests:read scope).
        using HttpResponseMessage installRes = await owner.PostAsJsonAsync("/api/admin/plugins", new InstallPluginRequest
        {
            Name = "LAN Bridge Test",
            Transport = "pull",
            RestaurantId = restaurantId,
            Events = [PluginEventTypes.BookingCreated, PluginEventTypes.BookingCancelled],
            Scopes = [new ApiKeyScopeDto { Resource = ApiKeyScopes.Bookings, Access = ApiKeyScopes.Read }],
            Config = new Dictionary<string, JsonElement>
            {
                ["paperWidthMm"] = JsonSerializer.SerializeToElement(80),
            },
        });
        Assert.Equal(HttpStatusCode.Created, installRes.StatusCode);
        Assert.Contains("no-store", installRes.Headers.CacheControl!.ToString());

        PluginCredentialsDto installed = (await installRes.Content.ReadFromJsonAsync<PluginCredentialsDto>(JsonOptions))!;
        int pluginId = installed.Plugin.Id;
        Assert.False(installed.Plugin.Enabled);
        Assert.Null(installed.WebhookSecret);
        Assert.StartsWith("orst_", installed.ApiKey);

        // Plugin-managed key stays hidden from personal API keys list and cannot manage plugins.
        List<ApiKeyDto> personalKeys = (await owner.GetFromJsonAsync<List<ApiKeyDto>>("/api/admin/api-keys", JsonOptions))!;
        Assert.DoesNotContain(personalKeys, k => k.Name.Contains("LAN Bridge Test", StringComparison.Ordinal));

        using HttpClient agent = CreateApiKeyClient(installed.ApiKey);
        Assert.Equal(HttpStatusCode.Forbidden, (await agent.GetAsync("/api/admin/plugins")).StatusCode);

        // 2. Agent self-introspection reads non-secret config; idle claim returns 204 and writes no audit row.
        PluginSelfDto self = (await agent.GetFromJsonAsync<PluginSelfDto>("/api/plugins/v1/self", JsonOptions))!;
        Assert.Equal(pluginId, self.PluginId);
        Assert.Equal(80, self.Config!["paperWidthMm"].GetInt32());

        int auditBeforeIdlePoll = await CountAuditEntriesAsync(pluginId);
        Assert.Equal(HttpStatusCode.NoContent, (await agent.PostAsync("/api/plugins/v1/claim", null)).StatusCode);
        Assert.Equal(auditBeforeIdlePoll, await CountAuditEntriesAsync(pluginId));

        // 3. Test event works even while disabled; single in-flight lease blocks second claim.
        using HttpResponseMessage testRes = await owner.PostAsync($"/api/admin/plugins/{pluginId}/test", null);
        testRes.EnsureSuccessStatusCode();

        using HttpResponseMessage claim1 = await agent.PostAsync("/api/plugins/v1/claim", null);
        Assert.Equal(HttpStatusCode.OK, claim1.StatusCode);
        PluginClaimDto claimedTest = (await claim1.Content.ReadFromJsonAsync<PluginClaimDto>(JsonOptions))!;
        Assert.Equal(PluginEventTypes.PluginTest, claimedTest.EventType);

        Assert.Equal(HttpStatusCode.NoContent, (await agent.PostAsync("/api/plugins/v1/claim", null)).StatusCode);

        // Acknowledge test event -> 204, idempotent replay -> 204, stale lease -> 409.
        var sentAck = new PluginResultRequest
        {
            DeliveryRef = claimedTest.DeliveryRef,
            Lease = claimedTest.Lease,
            Status = "sent",
        };
        Assert.Equal(HttpStatusCode.NoContent, (await agent.PostAsJsonAsync("/api/plugins/v1/result", sentAck)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await agent.PostAsJsonAsync("/api/plugins/v1/result", sentAck)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await agent.PostAsJsonAsync("/api/plugins/v1/result", new PluginResultRequest
        {
            DeliveryRef = claimedTest.DeliveryRef,
            Lease = new string('a', 64),
            Status = "sent",
        })).StatusCode);

        // 4. Enable plugin, create booking, claim booking.created (PII redacted because no guests:read),
        //    report uncertain, verify payload scrubbed, then replay.
        using HttpResponseMessage enableRes = await owner.PostAsJsonAsync(
            $"/api/admin/plugins/{pluginId}/enabled", new SetPluginEnabledRequest { Enabled = true });
        enableRes.EnsureSuccessStatusCode();

        DateTime bookingDate = DateTime.UtcNow.AddDays(2).Date.AddHours(18);
        using HttpResponseMessage bookingRes = await owner.PostAsJsonAsync("/api/admin/bookings", new AdminCreateBookingRequest
        {
            RestaurantId = restaurantId,
            SectionId = sectionId,
            TableId = tableId,
            Date = bookingDate,
            Seats = 2,
            CustomerName = "Hidden Guest",
            CustomerEmail = "hidden@example.com",
        });
        bookingRes.EnsureSuccessStatusCode();

        using HttpResponseMessage claimBookingRes = await agent.PostAsync("/api/plugins/v1/claim", null);
        Assert.Equal(HttpStatusCode.OK, claimBookingRes.StatusCode);
        PluginClaimDto claimedBooking = (await claimBookingRes.Content.ReadFromJsonAsync<PluginClaimDto>(JsonOptions))!;
        Assert.Equal(PluginEventTypes.BookingCreated, claimedBooking.EventType);
        Assert.False(claimedBooking.Payload.GetProperty("data").TryGetProperty("customerName", out _));

        // Report uncertain -> scrubs PII and logs plugin.delivery_uncertain in activity log.
        using HttpResponseMessage uncertainRes = await agent.PostAsJsonAsync("/api/plugins/v1/result", new PluginResultRequest
        {
            DeliveryRef = claimedBooking.DeliveryRef,
            Lease = claimedBooking.Lease,
            Status = "uncertain",
            Reason = "write_interrupted",
        });
        Assert.Equal(HttpStatusCode.NoContent, uncertainRes.StatusCode);

        using (IServiceScope scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            PluginDelivery row = db.PluginDeliveries.Single(d => d.DeliveryRef == claimedBooking.DeliveryRef);
            Assert.Equal(PluginPolicy.ScrubbedPayload, row.PayloadJson);
            Assert.Equal("write_interrupted", row.Reason);
        }

        // Operator replays the uncertain delivery -> fresh delivery queued with isReplay = true.
        using HttpResponseMessage replayRes = await owner.PostAsync(
            $"/api/admin/plugins/{pluginId}/deliveries/{claimedBooking.DeliveryRef}/replay", null);
        replayRes.EnsureSuccessStatusCode();
        PluginDeliveryDto replayed = (await replayRes.Content.ReadFromJsonAsync<PluginDeliveryDto>(JsonOptions))!;
        Assert.NotEqual(claimedBooking.DeliveryRef, replayed.DeliveryRef);
        Assert.Equal(claimedBooking.DeliveryRef, replayed.ReplayOfDeliveryRef);

        // 5. Rotate credentials -> retires pending replay as uncertain, revokes old key.
        using HttpResponseMessage rotateRes = await owner.PostAsync($"/api/admin/plugins/{pluginId}/rotate-credentials", null);
        rotateRes.EnsureSuccessStatusCode();
        PluginCredentialsDto rotated = (await rotateRes.Content.ReadFromJsonAsync<PluginCredentialsDto>(JsonOptions))!;
        Assert.NotEqual(installed.ApiKey, rotated.ApiKey);
        Assert.Equal(HttpStatusCode.Unauthorized, (await agent.GetAsync("/api/plugins/v1/self")).StatusCode);

        using HttpClient rotatedAgent = CreateApiKeyClient(rotated.ApiKey);
        Assert.Equal(HttpStatusCode.OK, (await rotatedAgent.GetAsync("/api/plugins/v1/self")).StatusCode);

        // 6. Uninstall -> revokes current key and removes plugin.
        Assert.Equal(HttpStatusCode.NoContent, (await owner.DeleteAsync($"/api/admin/plugins/{pluginId}")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await rotatedAgent.GetAsync("/api/plugins/v1/self")).StatusCode);

        // 7. Verify the full activity trail captured every lifecycle and delivery event without PII.
        List<string> actions = await GetPluginAuditActionsAsync(pluginId);
        Assert.Contains(AuditActions.PluginInstall, actions);
        Assert.Contains(AuditActions.PluginTest, actions);
        Assert.Contains(AuditActions.PluginDeliverySent, actions);
        Assert.Contains(AuditActions.PluginEnable, actions);
        Assert.Contains(AuditActions.PluginDeliveryUncertain, actions);
        Assert.Contains(AuditActions.PluginReplay, actions);
        Assert.Contains(AuditActions.PluginRotateCredentials, actions);
        Assert.Contains(AuditActions.PluginUninstall, actions);
    }

    [Fact]
    public async Task WebhookPlugin_ValidatesUrl_ReturnsOneTimeSecret_AndRejectsPullEndpoints()
    {
        using HttpClient owner = factory.CreateAuthenticatedClient();

        using HttpResponseMessage badUrlRes = await owner.PostAsJsonAsync("/api/admin/plugins", new InstallPluginRequest
        {
            Name = "Blocked SSRF Hook",
            Transport = "webhook",
            WebhookUrl = "http://192.168.1.50/hook",
            Events = [PluginEventTypes.BookingCreated],
        });
        Assert.Equal(HttpStatusCode.BadRequest, badUrlRes.StatusCode);

        using HttpResponseMessage installRes = await owner.PostAsJsonAsync("/api/admin/plugins", new InstallPluginRequest
        {
            Name = "Cloud Webhook",
            Transport = "webhook",
            WebhookUrl = "https://hooks.example.com/openresto",
            Events = [PluginEventTypes.BookingCreated],
        });
        Assert.Equal(HttpStatusCode.Created, installRes.StatusCode);
        PluginCredentialsDto installed = (await installRes.Content.ReadFromJsonAsync<PluginCredentialsDto>(JsonOptions))!;
        Assert.StartsWith(PluginWebhookSignature.SecretPrefix, installed.WebhookSecret);

        string fetchedRaw = await owner.GetStringAsync($"/api/admin/plugins/{installed.Plugin.Id}");
        Assert.DoesNotContain(installed.WebhookSecret!, fetchedRaw);
        Assert.DoesNotContain(installed.ApiKey, fetchedRaw);

        // Webhook plugin's API key can call /self, but is rejected from pull /claim.
        using HttpClient hookClient = CreateApiKeyClient(installed.ApiKey);
        Assert.Equal(HttpStatusCode.OK, (await hookClient.GetAsync("/api/plugins/v1/self")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await hookClient.PostAsync("/api/plugins/v1/claim", null)).StatusCode);
    }

    [Fact]
    public async Task PluginCatalog_ListsPosSync_AndInstallsItDisabled()
    {
        using HttpClient owner = factory.CreateAuthenticatedClient();

        List<PluginCatalogItemDto> catalog = (await owner.GetFromJsonAsync<List<PluginCatalogItemDto>>("/api/admin/plugins/catalog", JsonOptions))!;
        PluginCatalogItemDto? pos = catalog.FirstOrDefault(c => c.Manifest.Id == BuiltInPluginCatalog.PosSyncId);
        Assert.NotNull(pos);
        Assert.True(pos.BuiltIn);

        using HttpResponseMessage installRes = await owner.PostAsJsonAsync("/api/admin/plugins/import", new ImportPluginManifestRequest
        {
            CatalogId = BuiltInPluginCatalog.PosSyncId,
        });
        Assert.Equal(HttpStatusCode.Created, installRes.StatusCode);
        PluginCredentialsDto installed = (await installRes.Content.ReadFromJsonAsync<PluginCredentialsDto>(JsonOptions))!;
        Assert.Equal(BuiltInPluginCatalog.PosSyncId, installed.Plugin.ManifestId);
        Assert.False(installed.Plugin.Enabled);

        // The agent reads its settings from /self and reads and moves bookings with its own key.
        using HttpClient agent = CreateApiKeyClient(installed.ApiKey);
        PluginSelfDto self = (await agent.GetFromJsonAsync<PluginSelfDto>("/api/plugins/v1/self", JsonOptions))!;
        Assert.False(self.Enabled);
        Assert.True(self.Config!["seatOnCheckOpen"].GetBoolean());
        Assert.False(self.Config!["dryRun"].GetBoolean());
        Assert.Equal(HttpStatusCode.OK, (await agent.GetAsync("/api/Admin/bookings")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await agent.PostAsJsonAsync("/api/Admin/bookings/999999/status", new { status = "Seated" })).StatusCode);
    }

    [Fact]
    public async Task PluginCatalog_ListsOutboundWebhook_AndInstallsItDisabled()
    {
        using HttpClient owner = factory.CreateAuthenticatedClient();

        List<PluginCatalogItemDto> catalog = (await owner.GetFromJsonAsync<List<PluginCatalogItemDto>>("/api/admin/plugins/catalog", JsonOptions))!;
        PluginCatalogItemDto? webhook = catalog.FirstOrDefault(c => c.Manifest.Id == BuiltInPluginCatalog.OutboundWebhookId);
        Assert.NotNull(webhook);
        Assert.True(webhook.BuiltIn);
        Assert.Equal("webhook", webhook.Manifest.Transport);

        // Missing webhookUrl is rejected.
        using HttpResponseMessage missingUrlRes = await owner.PostAsJsonAsync("/api/admin/plugins/import", new ImportPluginManifestRequest
        {
            CatalogId = BuiltInPluginCatalog.OutboundWebhookId,
        });
        Assert.Equal(HttpStatusCode.BadRequest, missingUrlRes.StatusCode);

        // Installing with a valid HTTPS webhookUrl succeeds, starts disabled, issues a signing secret, and excludes guest PII by default.
        using HttpResponseMessage installRes = await owner.PostAsJsonAsync("/api/admin/plugins/import", new ImportPluginManifestRequest
        {
            CatalogId = BuiltInPluginCatalog.OutboundWebhookId,
            WebhookUrl = "https://hooks.example.com/openresto-events",
        });
        Assert.Equal(HttpStatusCode.Created, installRes.StatusCode);
        PluginCredentialsDto installed = (await installRes.Content.ReadFromJsonAsync<PluginCredentialsDto>(JsonOptions))!;
        Assert.Equal(BuiltInPluginCatalog.OutboundWebhookId, installed.Plugin.ManifestId);
        Assert.Equal("webhook", installed.Plugin.Transport);
        Assert.False(installed.Plugin.Enabled);
        Assert.StartsWith(PluginWebhookSignature.SecretPrefix, installed.WebhookSecret);
        Assert.DoesNotContain(installed.Plugin.Scopes, s => s.Resource == ApiKeyScopes.Guests);
        Assert.Equal(PluginEventTypes.SubscribableOrdered, installed.Plugin.Events);
    }

    [Fact]
    public async Task PluginCatalog_AndManifestImportExport_WorkEndToEnd()
    {
        using HttpClient owner = factory.CreateAuthenticatedClient();

        // 1. Catalog exposes the OOB Receipt Printer plugin.
        List<PluginCatalogItemDto> catalog = (await owner.GetFromJsonAsync<List<PluginCatalogItemDto>>("/api/admin/plugins/catalog", JsonOptions))!;
        PluginCatalogItemDto? printerItem = catalog.FirstOrDefault(c => c.Manifest.Id == BuiltInPluginCatalog.ReceiptPrinterId);
        Assert.NotNull(printerItem);
        Assert.True(printerItem.BuiltIn);
        int initialInstalled = printerItem.InstalledCount;

        // 2. Install OOB Receipt Printer from catalog with custom config.
        using HttpResponseMessage installRes = await owner.PostAsJsonAsync("/api/admin/plugins/import", new ImportPluginManifestRequest
        {
            CatalogId = BuiltInPluginCatalog.ReceiptPrinterId,
            Config = new Dictionary<string, JsonElement>
            {
                ["printerAlias"] = JsonSerializer.SerializeToElement("kitchen"),
                ["receiptLocale"] = JsonSerializer.SerializeToElement("nl"),
                ["includeSpecialRequests"] = JsonSerializer.SerializeToElement(false),
            },
        });
        Assert.Equal(HttpStatusCode.Created, installRes.StatusCode);
        PluginCredentialsDto installed = (await installRes.Content.ReadFromJsonAsync<PluginCredentialsDto>(JsonOptions))!;
        Assert.Equal(BuiltInPluginCatalog.ReceiptPrinterId, installed.Plugin.ManifestId);
        Assert.NotNull(installed.Plugin.Manifest);
        Assert.Equal("kitchen", installed.Plugin.Config!["printerAlias"].GetString());
        Assert.Equal("nl", installed.Plugin.Config!["receiptLocale"].GetString());

        // Agent receives the configured printer settings via /api/plugins/v1/self.
        using HttpClient agent = CreateApiKeyClient(installed.ApiKey);
        PluginSelfDto self = (await agent.GetFromJsonAsync<PluginSelfDto>("/api/plugins/v1/self", JsonOptions))!;
        Assert.Equal("kitchen", self.Config!["printerAlias"].GetString());
        Assert.Equal("nl", self.Config!["receiptLocale"].GetString());

        // Schema-enforced PATCH rejects invalid receiptLocale and accepts valid update.
        using HttpResponseMessage badPatch = await owner.PatchAsJsonAsync($"/api/admin/plugins/{installed.Plugin.Id}", new UpdatePluginRequest
        {
            Config = new Dictionary<string, JsonElement>
            {
                ["printerAlias"] = JsonSerializer.SerializeToElement("kitchen"),
                ["receiptLocale"] = JsonSerializer.SerializeToElement("invalid"),
            },
        });
        Assert.Equal(HttpStatusCode.BadRequest, badPatch.StatusCode);

        using HttpResponseMessage goodPatch = await owner.PatchAsJsonAsync($"/api/admin/plugins/{installed.Plugin.Id}", new UpdatePluginRequest
        {
            Config = new Dictionary<string, JsonElement>
            {
                ["printerAlias"] = JsonSerializer.SerializeToElement("bar"),
                ["receiptLocale"] = JsonSerializer.SerializeToElement("de"),
                ["includeSpecialRequests"] = JsonSerializer.SerializeToElement(true),
            },
        });
        goodPatch.EnsureSuccessStatusCode();
        PluginDto updated = (await goodPatch.Content.ReadFromJsonAsync<PluginDto>(JsonOptions))!;
        Assert.Equal("bar", updated.Config!["printerAlias"].GetString());

        // 3. Dry-run validate an external community manifest and import it with PII stripped.
        const string externalManifest = """
        {
          "schemaVersion": 1,
          "id": "slack-notifier",
          "name": "Slack Booking Alerts",
          "version": "1.2.0",
          "description": "Posts reservation alerts to a Slack channel webhook.",
          "author": "Community",
          "homepageUrl": "https://example.com/slack-plugin",
          "transport": "webhook",
          "events": ["booking.created", "booking.cancelled"],
          "scopes": [
            { "resource": "bookings", "access": "read" },
            { "resource": "guests", "access": "read" }
          ],
          "configSchema": [
            { "key": "channel", "label": "Channel", "type": "string", "required": true, "defaultValue": "#bookings" }
          ]
        }
        """;

        using HttpResponseMessage validateRes = await owner.PostAsJsonAsync("/api/admin/plugins/manifest/validate", new ValidatePluginManifestRequest
        {
            ManifestJson = externalManifest,
        });
        validateRes.EnsureSuccessStatusCode();
        ValidatePluginManifestResponse validated = (await validateRes.Content.ReadFromJsonAsync<ValidatePluginManifestResponse>(JsonOptions))!;
        Assert.True(validated.Valid);
        Assert.True(validated.IncludesGuestPii);
        Assert.NotEmpty(validated.Warnings);

        using HttpResponseMessage importExtRes = await owner.PostAsJsonAsync("/api/admin/plugins/import", new ImportPluginManifestRequest
        {
            ManifestJson = externalManifest,
            WebhookUrl = "https://hooks.example.com/slack",
            IncludeGuestPii = false,
        });
        Assert.Equal(HttpStatusCode.Created, importExtRes.StatusCode);
        PluginCredentialsDto extInstalled = (await importExtRes.Content.ReadFromJsonAsync<PluginCredentialsDto>(JsonOptions))!;
        Assert.Equal("slack-notifier", extInstalled.Plugin.ManifestId);
        Assert.DoesNotContain(extInstalled.Plugin.Scopes, s => s.Resource == ApiKeyScopes.Guests);
        Assert.Equal("#bookings", extInstalled.Plugin.Config!["channel"].GetString());

        // 4. Export manifest returns the stored manifest cleanly.
        PluginManifestDto exported = (await owner.GetFromJsonAsync<PluginManifestDto>($"/api/admin/plugins/{extInstalled.Plugin.Id}/manifest", JsonOptions))!;
        Assert.Equal("slack-notifier", exported.Id);
        Assert.Equal("1.2.0", exported.Version);

        // 5. Catalog installedCount reflects the installed OOB Receipt Printer.
        List<PluginCatalogItemDto> catalogAfter = (await owner.GetFromJsonAsync<List<PluginCatalogItemDto>>("/api/admin/plugins/catalog", JsonOptions))!;
        Assert.Equal(initialInstalled + 1, catalogAfter.Single(c => c.Manifest.Id == BuiltInPluginCatalog.ReceiptPrinterId).InstalledCount);
    }

    private async Task<int> CountAuditEntriesAsync(int pluginId)
        => (await GetPluginAuditActionsAsync(pluginId)).Count;

    private async Task<List<string>> GetPluginAuditActionsAsync(int pluginId)
    {
        using IServiceScope scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        string targetId = AuditTargets.IdOf(pluginId);
        return db.AdminAuditEntries
            .Where(e => e.TargetType == AuditTargets.Plugin && e.TargetId == targetId)
            .Select(e => e.Action)
            .ToList();
    }
}
