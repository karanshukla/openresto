using System.Net;
using System.Net.Sockets;
using CustomAccessibility.Attributes;
using Microsoft.Extensions.Options;
using OpenRestoApi.Core.Application.Settings;
using OpenRestoApi.Core.Application.Utilities;

namespace OpenRestoApi.Infrastructure.Plugins;

/// <summary>
/// SSRF-hardened connect callback for outbound plugin webhooks. Resolves DNS once and refuses any
/// non-public IP unless the target host is explicitly listed in operator-configured
/// <see cref="PluginSettings.AllowedPrivateHosts"/> (env-only). Never follows redirects or proxies.
/// </summary>
[OnlyAccessibleBy("OpenRestoApi.Extensions.ServiceCollectionExtensions")]
[OnlyAccessibleBy("OpenRestoApi.Infrastructure.Plugins.*")]
[OnlyAccessibleBy("OpenRestoApi.Tests.*")]
[ExternalAccessAllowed]
internal sealed class PluginWebhookConnector(
    IOptions<PluginSettings> settings,
    Func<string, CancellationToken, Task<IPAddress[]>>? resolve = null)
{
    public const string HttpClientName = "plugin-webhook";
    public const string PrivateAddressError = "private_network_blocked";

    private readonly PluginSettings _settings = settings.Value;
    private readonly Func<string, CancellationToken, Task<IPAddress[]>> _resolve =
        resolve ?? Dns.GetHostAddressesAsync;

    public SocketsHttpHandler CreateHandler() => new()
    {
        ConnectCallback = ConnectAsync,
        UseProxy = false,
        AllowAutoRedirect = false,
    };

    private async ValueTask<Stream> ConnectAsync(SocketsHttpConnectionContext context, CancellationToken cancellationToken)
    {
        string host = context.DnsEndPoint.Host.Trim('[', ']');
        bool allowPrivate = _settings.IsAllowedPrivateHost(host);

        IPAddress[] addresses = IPAddress.TryParse(host, out IPAddress? literal)
            ? [literal]
            : await _resolve(host, cancellationToken);

        if (addresses.Length == 0 || (!allowPrivate && addresses.Any(a => !PublicAddress.IsPublic(a))))
        {
            throw new HttpRequestException(PrivateAddressError);
        }

        var socket = new Socket(SocketType.Stream, ProtocolType.Tcp) { NoDelay = true };
        try
        {
            await socket.ConnectAsync(addresses, context.DnsEndPoint.Port, cancellationToken);
            return new NetworkStream(socket, ownsSocket: true);
        }
        catch
        {
            socket.Dispose();
            throw;
        }
    }
}
