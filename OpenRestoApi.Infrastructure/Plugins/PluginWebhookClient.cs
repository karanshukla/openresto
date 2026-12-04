using System.Text;
using CustomAccessibility.Attributes;
using OpenRestoApi.Core.Application.Interfaces;
using OpenRestoApi.Core.Application.Utilities;

namespace OpenRestoApi.Infrastructure.Plugins;

[OnlyAccessibleBy("OpenRestoApi.Extensions.ServiceCollectionExtensions")]
[OnlyAccessibleBy("OpenRestoApi.Tests.*")]
[ExternalAccessAllowed]
internal sealed class PluginWebhookClient(IHttpClientFactory httpClientFactory) : IPluginWebhookClient
{
    public async Task<PluginWebhookSendResult> SendAsync(
        string webhookUrl,
        string eventType,
        string deliveryRef,
        string signatureHeader,
        string payloadJson,
        CancellationToken cancellationToken = default)
    {
        HttpClient client = httpClientFactory.CreateClient(PluginWebhookConnector.HttpClientName);
        using var request = new HttpRequestMessage(HttpMethod.Post, webhookUrl)
        {
            Content = new StringContent(payloadJson, Encoding.UTF8, "application/json"),
        };
        request.Headers.TryAddWithoutValidation(PluginWebhookSignature.SignatureHeader, signatureHeader);
        request.Headers.TryAddWithoutValidation(PluginWebhookSignature.EventHeader, eventType);
        request.Headers.TryAddWithoutValidation(PluginWebhookSignature.DeliveryHeader, deliveryRef);

        try
        {
            using HttpResponseMessage response = await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, cancellationToken);
            int code = (int)response.StatusCode;
            return response.IsSuccessStatusCode
                ? new PluginWebhookSendResult(true, code, null)
                : new PluginWebhookSendResult(false, code, $"http_{code}");
        }
        catch (HttpRequestException ex) when (string.Equals(ex.Message, PluginWebhookConnector.PrivateAddressError, StringComparison.Ordinal))
        {
            return new PluginWebhookSendResult(false, null, PluginWebhookConnector.PrivateAddressError);
        }
        catch (TaskCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            return new PluginWebhookSendResult(false, null, "timeout");
        }
        catch (HttpRequestException)
        {
            return new PluginWebhookSendResult(false, null, "connection_error");
        }
    }
}
