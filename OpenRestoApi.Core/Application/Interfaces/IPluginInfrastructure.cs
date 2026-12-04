namespace OpenRestoApi.Core.Application.Interfaces;

/// <summary>DataProtection wrapper for encrypting plugin webhook signing secrets at rest.</summary>
public interface IPluginSecretProtector
{
    string Encrypt(string plainText);
    string Decrypt(string cipherText);
}

public sealed record PluginWebhookSendResult(bool Success, int? StatusCode, string? ErrorReason);

/// <summary>Outbound HTTP sender for signed plugin webhooks, guarded against SSRF.</summary>
public interface IPluginWebhookClient
{
    Task<PluginWebhookSendResult> SendAsync(
        string webhookUrl,
        string eventType,
        string deliveryRef,
        string signatureHeader,
        string payloadJson,
        CancellationToken cancellationToken = default);
}

/// <summary>
/// Writes background plugin outcomes (webhook delivery failures, circuit-breaker pauses, expired
/// jobs) to the append-only admin activity log outside an HTTP request context.
/// </summary>
public interface IPluginAuditWriter
{
    Task RecordAsync(
        string action,
        int pluginId,
        string pluginName,
        string pluginSlug,
        int? restaurantId,
        string? targetLabel,
        string summary,
        int statusCode,
        CancellationToken cancellationToken = default);
}

public sealed class NullPluginAuditWriter : IPluginAuditWriter
{
    public static readonly IPluginAuditWriter Instance = new NullPluginAuditWriter();
    private NullPluginAuditWriter() { }

    public Task RecordAsync(
        string action,
        int pluginId,
        string pluginName,
        string pluginSlug,
        int? restaurantId,
        string? targetLabel,
        string summary,
        int statusCode,
        CancellationToken cancellationToken = default) => Task.CompletedTask;
}
