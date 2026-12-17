using System.Text.Json;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using OpenRestoApi.Core.Application.DTOs;
using OpenRestoApi.Core.Application.Interfaces;
using OpenRestoApi.Core.Application.Services;
using OpenRestoApi.Core.Application.Settings;
using OpenRestoApi.Core.Application.Utilities;
using OpenRestoApi.Core.Domain;
using OpenRestoApi.Infrastructure.Persistence.Repositories;
using OpenRestoApi.Tests.TestInfrastructure;

namespace OpenRestoApi.Tests.Services;

public sealed class PluginServicesTests
{
    private sealed class FakeClock(DateTime utcNow) : ISystemClock
    {
        public DateTime UtcNow { get; set; } = utcNow;
    }

    private sealed class PassThroughProtector : IPluginSecretProtector
    {
        public string Encrypt(string plainText) => $"enc:{plainText}";
        public string Decrypt(string cipherText) => cipherText.StartsWith("enc:", StringComparison.Ordinal) ? cipherText[4..] : cipherText;
    }

    [Fact]
    public void WebhookSignature_SignsAndVerifiesValidPayload_AndRejectsTamperedOrExpired()
    {
        string secret = PluginWebhookSignature.GenerateSecret();
        Assert.StartsWith(PluginWebhookSignature.SecretPrefix, secret);

        long now = 1_760_000_000;
        string payload = """{"version":"1","type":"booking.created"}""";
        string header = PluginWebhookSignature.ComputeHeader(secret, now, payload);

        Assert.True(PluginWebhookSignature.VerifyHeader(secret, header, payload, now + 60));
        Assert.False(PluginWebhookSignature.VerifyHeader(secret, header, payload + " ", now + 60));
        Assert.False(PluginWebhookSignature.VerifyHeader(secret, header, payload, now + 600));
        Assert.False(PluginWebhookSignature.VerifyHeader("whsec_wrong", header, payload, now));
    }

    [Fact]
    public void WebhookUrlValidator_RequiresPublicHttpsByDefault_AndHonorsEnvPrivateAllowlist()
    {
        var defaults = new PluginSettings();

        Assert.True(PluginWebhookUrlValidator.TryValidate("https://hooks.example.com/openresto", defaults, out string normalized));
        Assert.Equal("https://hooks.example.com/openresto", normalized);

        Assert.False(PluginWebhookUrlValidator.TryValidate("http://hooks.example.com/openresto", defaults, out _));
        Assert.False(PluginWebhookUrlValidator.TryValidate("https://localhost/hook", defaults, out _));
        Assert.False(PluginWebhookUrlValidator.TryValidate("https://192.168.1.50/hook", defaults, out _));
        Assert.False(PluginWebhookUrlValidator.TryValidate("https://169.254.169.254/latest/meta-data", defaults, out _));
        Assert.False(PluginWebhookUrlValidator.TryValidate("https://user:pass@hooks.example.com/hook", defaults, out _));

        var allowlisted = new PluginSettings { AllowedPrivateHosts = "pos-sidecar, 192.168.1.50" };
        Assert.True(PluginWebhookUrlValidator.TryValidate("http://pos-sidecar:3000/hook", allowlisted, out _));
        Assert.True(PluginWebhookUrlValidator.TryValidate("http://192.168.1.50:9000/hook", allowlisted, out _));
        Assert.False(PluginWebhookUrlValidator.TryValidate("http://10.0.0.5/hook", allowlisted, out _));
    }

    [Fact]
    public void NormalizeReason_AcceptsShortMachineCodes_AndDropsArbitraryStrings()
    {
        Assert.Equal("printer_unreachable", PluginPolicy.NormalizeReason(" Printer_Unreachable "));
        Assert.Null(PluginPolicy.NormalizeReason("Failed for Jane Doe (jane@example.com)"));
        Assert.Null(PluginPolicy.NormalizeReason("line1\nline2"));
        Assert.Null(PluginPolicy.NormalizeReason("   "));
    }

    [Fact]
    public void PayloadBuilder_GatesGuestIdentityOnGuestsReadScope()
    {
        var restaurant = new Restaurant { Id = 1, Name = "Bistro", Timezone = "Europe/Amsterdam" };
        var booking = new Booking
        {
            Id = 7,
            BookingRef = "OR-123456",
            RestaurantId = 1,
            Seats = 4,
            Date = new DateTime(2026, 12, 5, 18, 0, 0, DateTimeKind.Utc),
            CustomerName = "Jane Doe",
            CustomerEmail = "jane@example.com",
            SpecialRequests = "Nut allergy",
            Status = BookingStatus.Booked,
        };

        var pluginWithoutGuests = new Plugin
        {
            ApiKey = new AdminApiKey
            {
                ScopesJson = ApiKeyScopeDto.Serialize([new ApiKeyScopeDto { Resource = ApiKeyScopes.Bookings, Access = ApiKeyScopes.Read }]),
            },
        };
        var pluginWithGuests = new Plugin
        {
            ApiKey = new AdminApiKey
            {
                ScopesJson = ApiKeyScopeDto.Serialize([
                    new ApiKeyScopeDto { Resource = ApiKeyScopes.Bookings, Access = ApiKeyScopes.Read },
                    new ApiKeyScopeDto { Resource = ApiKeyScopes.Guests, Access = ApiKeyScopes.Read },
                ]),
            },
        };

        Assert.False(PluginEventPayloadBuilder.PluginCanReadGuests(pluginWithoutGuests));
        Assert.True(PluginEventPayloadBuilder.PluginCanReadGuests(pluginWithGuests));

        string redactedJson = PluginEventPayloadBuilder.BuildBookingPayload(
            PluginEventTypes.BookingCreated, booking, restaurant, includeGuestIdentity: false, DateTime.UtcNow);
        using (JsonDocument doc = JsonDocument.Parse(redactedJson))
        {
            JsonElement data = doc.RootElement.GetProperty("data");
            Assert.Equal("OR-123456", data.GetProperty("bookingRef").GetString());
            Assert.False(data.TryGetProperty("customerName", out _));
            Assert.False(data.TryGetProperty("customerEmail", out _));
            Assert.False(data.TryGetProperty("specialRequests", out _));
        }

        string fullJson = PluginEventPayloadBuilder.BuildBookingPayload(
            PluginEventTypes.BookingCreated, booking, restaurant, includeGuestIdentity: true, DateTime.UtcNow);
        using (JsonDocument doc = JsonDocument.Parse(fullJson))
        {
            JsonElement data = doc.RootElement.GetProperty("data");
            Assert.Equal("Jane Doe", data.GetProperty("customerName").GetString());
            Assert.Equal("Nut allergy", data.GetProperty("specialRequests").GetString());
            Assert.Equal(JsonValueKind.Null, data.GetProperty("cancelledAt").ValueKind);
        }
    }

    [Fact]
    public void PayloadBuilder_IncludesCancelledAtAsUtc_WhenCancelled()
    {
        var restaurant = new Restaurant { Id = 1, Name = "Bistro", Timezone = "Europe/Amsterdam" };
        var cancelledUnspecified = new DateTime(2026, 12, 5, 16, 30, 0, DateTimeKind.Unspecified);
        var booking = new Booking
        {
            Id = 8,
            BookingRef = "OR-654321",
            RestaurantId = 1,
            Seats = 2,
            Date = new DateTime(2026, 12, 5, 18, 0, 0, DateTimeKind.Utc),
            Status = BookingStatus.Booked,
            IsCancelled = true,
            CancelledAt = cancelledUnspecified,
        };

        string json = PluginEventPayloadBuilder.BuildBookingPayload(
            PluginEventTypes.BookingCancelled, booking, restaurant, includeGuestIdentity: false, DateTime.UtcNow);
        using JsonDocument doc = JsonDocument.Parse(json);
        JsonElement data = doc.RootElement.GetProperty("data");
        Assert.True(data.GetProperty("isCancelled").GetBoolean());
        Assert.Equal("2026-12-05T16:30:00Z", data.GetProperty("cancelledAt").GetString());
    }

    [Fact]
    public async Task WebhookDispatch_SignsPayload_ScrubsPiiOnSuccess_AndRecordsAudit()
    {
        using var db = TestDbFactory.Create(nameof(WebhookDispatch_SignsPayload_ScrubsPiiOnSuccess_AndRecordsAudit));
        var now = new DateTime(2026, 12, 4, 12, 0, 0, DateTimeKind.Utc);
        var clock = new FakeClock(now);
        var protector = new PassThroughProtector();

        var plugin = new Plugin
        {
            Name = "POS Sync",
            Slug = "pos-sync",
            Transport = PluginTransport.Webhook,
            EventsJson = """["booking.created"]""",
            WebhookUrl = "https://pos.example.com/hook",
            EncryptedWebhookSecret = protector.Encrypt("whsec_testsecret"),
            Enabled = true,
            CreatedAt = now,
            UpdatedAt = now,
        };
        db.Plugins.Add(plugin);
        await db.SaveChangesAsync();

        var delivery = new PluginDelivery
        {
            DeliveryRef = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
            PluginId = plugin.Id,
            EventType = PluginEventTypes.BookingCreated,
            TargetType = AuditTargets.Booking,
            TargetId = "42",
            TargetRef = "OR-424242",
            PayloadJson = """{"version":"1","data":{"customerName":"Secret Guest"}}""",
            Status = PluginDeliveryStatus.Queued,
            CreatedAt = now,
            AvailableAt = now,
        };
        db.PluginDeliveries.Add(delivery);
        await db.SaveChangesAsync();

        string? capturedSig = null;
        string? capturedPayload = null;
        var client = new Mock<IPluginWebhookClient>();
        client.Setup(c => c.SendAsync(
                plugin.WebhookUrl,
                PluginEventTypes.BookingCreated,
                delivery.DeliveryRef,
                It.IsAny<string>(),
                It.IsAny<string>(),
                It.IsAny<CancellationToken>()))
            .Callback<string, string, string, string, string, CancellationToken>((_, _, _, sig, body, _) =>
            {
                capturedSig = sig;
                capturedPayload = body;
            })
            .ReturnsAsync(new PluginWebhookSendResult(true, 200, null));

        var auditWriter = new Mock<IPluginAuditWriter>();
        var dispatch = new PluginWebhookDispatchService(
            new PluginDeliveryRepository(db),
            new PluginRepository(db),
            protector,
            client.Object,
            auditWriter.Object,
            clock,
            NullLogger<PluginWebhookDispatchService>.Instance);

        int processed = await dispatch.DispatchDueAsync();

        Assert.Equal(1, processed);
        Assert.NotNull(capturedSig);
        long unixNow = new DateTimeOffset(now, TimeSpan.Zero).ToUnixTimeSeconds();
        Assert.True(PluginWebhookSignature.VerifyHeader("whsec_testsecret", capturedSig, capturedPayload!, unixNow));

        PluginDelivery updated = db.PluginDeliveries.Single();
        Assert.Equal(PluginDeliveryStatus.Sent, updated.Status);
        Assert.Equal(PluginPolicy.ScrubbedPayload, updated.PayloadJson);
        Assert.Equal(now, updated.CompletedAt);

        auditWriter.Verify(a => a.RecordAsync(
            AuditActions.PluginDeliverySent,
            plugin.Id,
            "POS Sync",
            "pos-sync",
            null,
            "POS Sync · OR-424242",
            It.IsAny<string>(),
            200,
            It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task WebhookDispatch_RetriesThenFailsAndTripsCircuitBreaker()
    {
        using var db = TestDbFactory.Create(nameof(WebhookDispatch_RetriesThenFailsAndTripsCircuitBreaker));
        var now = new DateTime(2026, 12, 4, 12, 0, 0, DateTimeKind.Utc);
        var clock = new FakeClock(now);
        var protector = new PassThroughProtector();

        var plugin = new Plugin
        {
            Name = "Flaky Hook",
            Slug = "flaky-hook",
            Transport = PluginTransport.Webhook,
            EventsJson = """["booking.created"]""",
            WebhookUrl = "https://flaky.example.com/hook",
            EncryptedWebhookSecret = protector.Encrypt("whsec_flaky"),
            Enabled = true,
            ConsecutiveFailures = PluginPolicy.MaxConsecutiveFailures - 1,
            CreatedAt = now,
            UpdatedAt = now,
        };
        db.Plugins.Add(plugin);
        await db.SaveChangesAsync();

        var delivery = new PluginDelivery
        {
            DeliveryRef = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
            PluginId = plugin.Id,
            EventType = PluginEventTypes.BookingCreated,
            TargetRef = "OR-999999",
            PayloadJson = """{"version":"1","data":{"customerName":"Guest"}}""",
            Status = PluginDeliveryStatus.Queued,
            Attempts = PluginPolicy.WebhookMaxAttempts - 1,
            CreatedAt = now,
            AvailableAt = now,
        };
        db.PluginDeliveries.Add(delivery);
        await db.SaveChangesAsync();

        var client = new Mock<IPluginWebhookClient>();
        client.Setup(c => c.SendAsync(
                It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(),
                It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .ReturnsAsync(new PluginWebhookSendResult(false, 502, "http_502"));

        var auditWriter = new Mock<IPluginAuditWriter>();
        var dispatch = new PluginWebhookDispatchService(
            new PluginDeliveryRepository(db),
            new PluginRepository(db),
            protector,
            client.Object,
            auditWriter.Object,
            clock,
            NullLogger<PluginWebhookDispatchService>.Instance);

        await dispatch.DispatchDueAsync();

        PluginDelivery failedDelivery = db.PluginDeliveries.Single();
        Assert.Equal(PluginDeliveryStatus.Failed, failedDelivery.Status);
        Assert.Equal("http_502", failedDelivery.Reason);
        Assert.Equal(PluginPolicy.ScrubbedPayload, failedDelivery.PayloadJson);

        Plugin pausedPlugin = db.Plugins.Single();
        Assert.False(pausedPlugin.Enabled);
        Assert.Equal(now, pausedPlugin.AutoPausedAt);

        auditWriter.Verify(a => a.RecordAsync(
            AuditActions.PluginDeliveryFailed, plugin.Id, It.IsAny<string>(), It.IsAny<string>(),
            It.IsAny<int?>(), It.IsAny<string?>(), It.IsAny<string>(), 502, It.IsAny<CancellationToken>()), Times.Once);
        auditWriter.Verify(a => a.RecordAsync(
            AuditActions.PluginAutoPaused, plugin.Id, It.IsAny<string>(), It.IsAny<string>(),
            It.IsAny<int?>(), It.IsAny<string?>(), It.IsAny<string>(), 502, It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task RetentionService_ExpiresOldPendingAndPurgesOldTerminalDeliveries()
    {
        using var db = TestDbFactory.Create(nameof(RetentionService_ExpiresOldPendingAndPurgesOldTerminalDeliveries));
        var now = new DateTime(2026, 12, 31, 12, 0, 0, DateTimeKind.Utc);
        var clock = new FakeClock(now);

        var plugin = new Plugin
        {
            Name = "Bridge",
            Slug = "bridge",
            Transport = PluginTransport.Pull,
            EventsJson = """["booking.created"]""",
            Enabled = true,
            CreatedAt = now.AddDays(-40),
            UpdatedAt = now.AddDays(-40),
        };
        db.Plugins.Add(plugin);
        await db.SaveChangesAsync();

        db.PluginDeliveries.AddRange(
            new PluginDelivery
            {
                DeliveryRef = "11111111111111111111111111111111",
                PluginId = plugin.Id,
                EventType = PluginEventTypes.BookingCreated,
                PayloadJson = """{"secret":"pii"}""",
                Status = PluginDeliveryStatus.Queued,
                CreatedAt = now.AddDays(-8),
                AvailableAt = now.AddDays(-8),
            },
            new PluginDelivery
            {
                DeliveryRef = "22222222222222222222222222222222",
                PluginId = plugin.Id,
                EventType = PluginEventTypes.BookingCreated,
                PayloadJson = PluginPolicy.ScrubbedPayload,
                Status = PluginDeliveryStatus.Sent,
                CreatedAt = now.AddDays(-35),
                AvailableAt = now.AddDays(-35),
                CompletedAt = now.AddDays(-35),
            });
        await db.SaveChangesAsync();

        var auditWriter = new Mock<IPluginAuditWriter>();
        var retention = new PluginRetentionService(new PluginDeliveryRepository(db), auditWriter.Object, clock);

        (int expiredCount, int purgedCount) = await retention.RunPassAsync();

        Assert.Equal(1, expiredCount);
        Assert.Equal(1, purgedCount);

        PluginDelivery remaining = db.PluginDeliveries.Single();
        Assert.Equal("11111111111111111111111111111111", remaining.DeliveryRef);
        Assert.Equal(PluginDeliveryStatus.Uncertain, remaining.Status);
        Assert.Equal(PluginPolicy.ReasonExpired, remaining.Reason);
        Assert.Equal(PluginPolicy.ScrubbedPayload, remaining.PayloadJson);

        auditWriter.Verify(a => a.RecordAsync(
            AuditActions.PluginDeliveryExpired, plugin.Id, "Bridge", "bridge",
            null, "Bridge", It.IsAny<string>(), 408, It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public void BuiltInCatalog_ContainsValidReceiptPrinterManifest()
    {
        Assert.NotEmpty(BuiltInPluginCatalog.All);
        (string Category, PluginManifestDto Manifest)? printer = BuiltInPluginCatalog.FindById(BuiltInPluginCatalog.ReceiptPrinterId);
        Assert.NotNull(printer);
        Assert.Equal("hardware", printer.Value.Category);

        ValidatePluginManifestResponse result = PluginManifestValidator.ValidateManifest(printer.Value.Manifest);
        Assert.True(result.Valid, string.Join("; ", result.Errors));
        Assert.True(result.IncludesGuestPii);
        Assert.Equal("pull", result.Manifest!.Transport);
        Assert.Contains(result.Manifest.ConfigSchema, f => f.Key == "printerAlias");
        Assert.Contains(result.Manifest.ConfigSchema, f => f.Key == "receiptLocale");
    }

    [Fact]
    public void BuiltInCatalog_ContainsValidPosSyncManifest_WithoutGuestAccess()
    {
        (string Category, PluginManifestDto Manifest)? pos = BuiltInPluginCatalog.FindById(BuiltInPluginCatalog.PosSyncId);
        Assert.NotNull(pos);
        Assert.Equal("pos", pos.Value.Category);

        ValidatePluginManifestResponse result = PluginManifestValidator.ValidateManifest(pos.Value.Manifest);
        Assert.True(result.Valid, string.Join("; ", result.Errors));
        Assert.False(result.IncludesGuestPii);
        Assert.Equal("pull", result.Manifest!.Transport);
        Assert.Contains(result.Manifest.Scopes, s => s.Resource == ApiKeyScopes.Bookings && s.Access == ApiKeyScopes.Write);

        Dictionary<string, JsonElement>? defaults = PluginManifestValidator.ValidateAndNormalizeConfig(
            pos.Value.Manifest, null, applyDefaults: true);
        Assert.NotNull(defaults);
        Assert.True(defaults["seatOnCheckOpen"].GetBoolean());
        Assert.True(defaults["finishOnCheckPaid"].GetBoolean());
        Assert.Equal(30, defaults["matchWindowMinutes"].GetInt32());
        Assert.False(defaults["dryRun"].GetBoolean());
    }

    [Fact]
    public void BuiltInCatalog_ContainsValidOutboundWebhookManifest_WithoutGuestAccess()
    {
        (string Category, PluginManifestDto Manifest)? webhook = BuiltInPluginCatalog.FindById(BuiltInPluginCatalog.OutboundWebhookId);
        Assert.NotNull(webhook);
        Assert.Equal("webhooks", webhook.Value.Category);

        ValidatePluginManifestResponse result = PluginManifestValidator.ValidateManifest(webhook.Value.Manifest);
        Assert.True(result.Valid, string.Join("; ", result.Errors));
        Assert.False(result.IncludesGuestPii);
        Assert.Equal("webhook", result.Manifest!.Transport);
        Assert.Equal(PluginEventTypes.SubscribableOrdered, result.Manifest.Events);
        Assert.Empty(result.Manifest.ConfigSchema);
    }

    /// <summary>
    /// The catalog entry and plugins/pos-sync/openresto-plugin.json describe the same plugin: one
    /// is what the admin installs, the other is what the agent's README and Import manifest use.
    /// </summary>
    [Fact]
    public void BuiltInCatalog_PosSync_MatchesTheShippedManifest()
    {
        DirectoryInfo? dir = new(AppContext.BaseDirectory);
        while (dir is not null && !File.Exists(Path.Combine(dir.FullName, "openresto.sln")))
        {
            dir = dir.Parent;
        }
        Assert.NotNull(dir);
        string json = File.ReadAllText(Path.Combine(dir.FullName, "plugins", "pos-sync", "openresto-plugin.json"));

        ValidatePluginManifestResponse shipped = PluginManifestValidator.ParseAndValidate(json);
        Assert.True(shipped.Valid, string.Join("; ", shipped.Errors));
        PluginManifestDto catalog = BuiltInPluginCatalog.FindById(BuiltInPluginCatalog.PosSyncId)!.Value.Manifest;
        PluginManifestDto file = shipped.Manifest!;

        Assert.Equal(PluginManifestValidator.Serialize(catalog), PluginManifestValidator.Serialize(file));
    }

    [Fact]
    public void ManifestValidator_RejectsInvalidManifestsAndEnforcesConfigSchema()
    {
        ValidatePluginManifestResponse badVersion = PluginManifestValidator.ParseAndValidate(
            """{"schemaVersion":99,"id":"bad","name":"Bad","transport":"ftp","events":[],"homepageUrl":"javascript:alert(1)"}""");
        Assert.False(badVersion.Valid);
        Assert.Contains(badVersion.Errors, e => e.Contains("schemaVersion"));
        Assert.Contains(badVersion.Errors, e => e.Contains("transport"));
        Assert.Contains(badVersion.Errors, e => e.Contains("homepageUrl"));

        PluginManifestDto printerManifest = BuiltInPluginCatalog.FindById(BuiltInPluginCatalog.ReceiptPrinterId)!.Value.Manifest;

        Dictionary<string, JsonElement>? defaults = PluginManifestValidator.ValidateAndNormalizeConfig(
            printerManifest, null, applyDefaults: true);
        Assert.NotNull(defaults);
        Assert.Equal("bar", defaults["printerAlias"].GetString());
        Assert.Equal("en", defaults["receiptLocale"].GetString());
        Assert.True(defaults["includeSpecialRequests"].GetBoolean());

        Assert.Throws<OpenRestoApi.Core.Application.Exceptions.ValidationException>(() =>
            PluginManifestValidator.ValidateAndNormalizeConfig(
                printerManifest,
                new Dictionary<string, JsonElement>
                {
                    ["printerAlias"] = JsonSerializer.SerializeToElement("bad alias with spaces!"),
                    ["receiptLocale"] = JsonSerializer.SerializeToElement("en"),
                },
                applyDefaults: false));

        Assert.Throws<OpenRestoApi.Core.Application.Exceptions.ValidationException>(() =>
            PluginManifestValidator.ValidateAndNormalizeConfig(
                printerManifest,
                new Dictionary<string, JsonElement>
                {
                    ["printerAlias"] = JsonSerializer.SerializeToElement("bar"),
                    ["receiptLocale"] = JsonSerializer.SerializeToElement("zz"),
                },
                applyDefaults: false));
    }
}
