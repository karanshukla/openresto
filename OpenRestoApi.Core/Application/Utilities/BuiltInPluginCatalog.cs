using System.Text.Json;
using OpenRestoApi.Core.Application.DTOs;

namespace OpenRestoApi.Core.Application.Utilities;

/// <summary>
/// Out-of-the-box official plugins shipped with OpenResto. Every entry uses the exact same
/// <see cref="PluginManifestDto"/> format as externally imported community plugins so core
/// remains hardware- and integration-agnostic.
/// </summary>
public static class BuiltInPluginCatalog
{
    public const string ReceiptPrinterId = "receipt-printer";
    public const string PosSyncId = "pos-sync";
    public const string OutboundWebhookId = "outbound-webhook";

    private static readonly IReadOnlyList<(string Category, PluginManifestDto Manifest)> Entries =
    [
        (
            "hardware",
            new PluginManifestDto
            {
                SchemaVersion = PluginManifestValidator.SupportedSchemaVersion,
                Id = ReceiptPrinterId,
                Name = "Receipt Printer",
                Version = "1.0.0",
                Description = "Prints reservation tickets (new, updated, cancelled, and test) to local ESC/POS thermal printers via an outbound HTTPS pull agent.",
                Author = "OpenResto",
                HomepageUrl = "https://github.com/karanshukla/openresto/tree/main/plugins/receipt-printer",
                Transport = "pull",
                Events =
                [
                    PluginEventTypes.BookingCreated,
                    PluginEventTypes.BookingUpdated,
                    PluginEventTypes.BookingCancelled,
                ],
                Scopes =
                [
                    new ApiKeyScopeDto { Resource = ApiKeyScopes.Bookings, Access = ApiKeyScopes.Read },
                    new ApiKeyScopeDto { Resource = ApiKeyScopes.Guests, Access = ApiKeyScopes.Read },
                ],
                ConfigSchema =
                [
                    new PluginConfigFieldDto
                    {
                        Key = "printerAlias",
                        Label = "Printer alias",
                        Type = "string",
                        Required = true,
                        DefaultValue = JsonSerializer.SerializeToElement("bar"),
                        Placeholder = "bar",
                        Pattern = "^[A-Za-z0-9_-]{1,64}$",
                        HelpText = "Local alias mapped to a TCP printer address in the print agent's config.json (e.g. bar, kitchen).",
                    },
                    new PluginConfigFieldDto
                    {
                        Key = "receiptLocale",
                        Label = "Receipt language",
                        Type = "select",
                        Required = true,
                        DefaultValue = JsonSerializer.SerializeToElement("en"),
                        Options = ["en", "nl", "de", "fr", "es"],
                        HelpText = "Language used for headings and labels on printed reservation receipts.",
                    },
                    new PluginConfigFieldDto
                    {
                        Key = "includeSpecialRequests",
                        Label = "Include special requests",
                        Type = "boolean",
                        Required = false,
                        DefaultValue = JsonSerializer.SerializeToElement(true),
                        HelpText = "Print guest dietary notes and special requests on the ticket when guest access is enabled.",
                    },
                ],
                SetupSteps =
                [
                    "Save the one-time API key to a root-only file (mode 0600) on the host running openresto-print-agent.",
                    "Configure config.json with your OpenResto HTTPS origin and map the printer alias to your local ESC/POS printer (host:9100).",
                    "Start openresto-print-agent and verify the status indicator turns Online in OpenResto.",
                    "Click Test to print a sample receipt and check physical paper output before enabling automatic printing.",
                ],
            }
        ),
        (
            "pos",
            new PluginManifestDto
            {
                SchemaVersion = PluginManifestValidator.SupportedSchemaVersion,
                Id = PosSyncId,
                Name = "POS Sync (Square / Toast)",
                Version = "0.1.0",
                Description = "Marks bookings Seated when a check opens on their table in Square or Toast, and Finished when it is paid. Read-only on the POS; an outbound pull agent on your side holds the POS credentials.",
                Author = "OpenResto",
                HomepageUrl = "https://github.com/karanshukla/openresto/tree/main/plugins/pos-sync",
                Transport = "pull",
                Events = [PluginEventTypes.BookingStatusChanged],
                Scopes =
                [
                    new ApiKeyScopeDto { Resource = ApiKeyScopes.Bookings, Access = ApiKeyScopes.Read },
                    new ApiKeyScopeDto { Resource = ApiKeyScopes.Bookings, Access = ApiKeyScopes.Write },
                ],
                ConfigSchema =
                [
                    new PluginConfigFieldDto
                    {
                        Key = "seatOnCheckOpen",
                        Label = "Seat when a check opens",
                        Type = "boolean",
                        DefaultValue = JsonSerializer.SerializeToElement(true),
                        HelpText = "A check opened on a mapped table marks that table's due booking Seated.",
                    },
                    new PluginConfigFieldDto
                    {
                        Key = "finishOnCheckPaid",
                        Label = "Finish when the check is paid",
                        Type = "boolean",
                        DefaultValue = JsonSerializer.SerializeToElement(true),
                        HelpText = "Paying the last open check for a booking marks it Finished, which frees the table.",
                    },
                    new PluginConfigFieldDto
                    {
                        Key = "matchWindowMinutes",
                        Label = "Early check window (minutes)",
                        Type = "number",
                        DefaultValue = JsonSerializer.SerializeToElement(30),
                        HelpText = "How long before a booking's start a check on its table still counts as that party's (0-180).",
                    },
                    new PluginConfigFieldDto
                    {
                        Key = "dryRun",
                        Label = "Dry run",
                        Type = "boolean",
                        DefaultValue = JsonSerializer.SerializeToElement(false),
                        HelpText = "Log what the agent would change without changing any booking. Use it to check your table mapping.",
                    },
                ],
                SetupSteps =
                [
                    "Install this plugin for one location. The agent only acts on that location's bookings.",
                    "Save the one-time API key to a root-only file (mode 0600) on the machine that will run openresto-pos-agent.",
                    "Create a Square personal access token, or Toast Standard API Access credentials, and save the secret to its own root-only file.",
                    "Copy config.example.json, set vendor, your OpenResto origin, the POS ids and the table mapping, then start openresto-pos-agent.",
                    "Run openresto-pos-agent --check to see which POS tables map to which OpenResto tables.",
                    "Turn on Dry run and Enable the plugin, open and pay a test check, and check the agent log names the right booking.",
                    "Turn Dry run off.",
                ],
            }
        ),
        (
            "webhooks",
            new PluginManifestDto
            {
                SchemaVersion = PluginManifestValidator.SupportedSchemaVersion,
                Id = OutboundWebhookId,
                Name = "Outbound Webhook",
                Version = "1.0.0",
                Description = "Pushes HMAC-SHA256 signed booking and waitlist events to any HTTPS endpoint (n8n, Zapier, Make, POS middleware, or a custom service).",
                Author = "OpenResto",
                HomepageUrl = "https://github.com/karanshukla/openresto/tree/main/plugins",
                Transport = "webhook",
                Events = [.. PluginEventTypes.SubscribableOrdered],
                Scopes =
                [
                    new ApiKeyScopeDto { Resource = ApiKeyScopes.Bookings, Access = ApiKeyScopes.Read },
                ],
                ConfigSchema = [],
                SetupSteps =
                [
                    "Save the one-time webhook signing secret (whsec_...) in your receiver.",
                    "Verify X-OpenResto-Signature (t=<unix>,v1=<hex>) as HMAC-SHA256 over \"<unix>.<raw-body>\" and deduplicate on X-OpenResto-Delivery.",
                    "Use Configure to narrow the subscribed events if you only need a subset.",
                    "Click Test to send a signed plugin.test event and confirm a 2xx response before enabling live deliveries.",
                ],
            }
        ),
    ];

    public static IReadOnlyList<(string Category, PluginManifestDto Manifest)> All => Entries;

    public static (string Category, PluginManifestDto Manifest)? FindById(string? catalogId)
    {
        if (string.IsNullOrWhiteSpace(catalogId)) return null;
        string normalized = catalogId.Trim().ToLowerInvariant();
        foreach ((string category, PluginManifestDto manifest) in Entries)
        {
            if (string.Equals(manifest.Id, normalized, StringComparison.Ordinal))
            {
                return (category, manifest);
            }
        }
        return null;
    }
}
