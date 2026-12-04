using OpenRestoApi.Core.Application.Settings;

namespace OpenRestoApi.Core.Application.Utilities;

/// <summary>
/// Validates outbound webhook URLs before persistence. Requires HTTPS on a public host by default
/// (mirroring <c>PushEndpointValidator</c>) so an admin UI write cannot turn the server into an
/// SSRF proxy; self-hosters running a Docker sidecar or LAN receiver can opt specific hosts into
/// private/HTTP delivery solely through <see cref="PluginSettings.AllowedPrivateHosts"/>.
/// </summary>
public static class PluginWebhookUrlValidator
{
    public static bool TryValidate(string? rawUrl, PluginSettings? settings, out string normalizedUrl)
    {
        normalizedUrl = string.Empty;
        if (string.IsNullOrWhiteSpace(rawUrl)) return false;

        string trimmed = rawUrl.Trim();
        if (!Uri.TryCreate(trimmed, UriKind.Absolute, out Uri? uri)) return false;
        if (!string.IsNullOrEmpty(uri.UserInfo)) return false;

        bool isAllowlistedPrivate = settings is not null && settings.IsAllowedPrivateHost(uri.Host);

        if (isAllowlistedPrivate)
        {
            if (!UrlValidator.WebSchemes.Contains(uri.Scheme)) return false;
        }
        else
        {
            if (!string.Equals(uri.Scheme, "https", StringComparison.OrdinalIgnoreCase)) return false;
            if (!PublicAddress.IsPublicHost(uri)) return false;
        }

        normalizedUrl = uri.AbsoluteUri;
        return true;
    }
}
