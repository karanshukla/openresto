namespace OpenRestoApi.Core.Application.Settings;

/// <summary>
/// Operator-only server configuration for plugins (<c>Plugins:*</c> / <c>PLUGINS__*</c>).
/// Never editable from the web UI so a compromised admin account cannot open internal network
/// hosts to outbound webhook SSRF.
/// </summary>
public sealed class PluginSettings
{
    /// <summary>
    /// Comma-separated hostnames or IP literals (e.g. <c>pos-sidecar,192.168.1.50</c>) that
    /// outbound webhook plugins are permitted to reach on a private network or plain HTTP.
    /// </summary>
    public string? AllowedPrivateHosts { get; set; }

    public HashSet<string> ParsedAllowedPrivateHosts()
    {
        if (string.IsNullOrWhiteSpace(AllowedPrivateHosts))
        {
            return new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        }

        return AllowedPrivateHosts
            .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Select(h => h.Trim('[', ']'))
            .Where(h => h.Length > 0)
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
    }

    public bool IsAllowedPrivateHost(string? host)
    {
        if (string.IsNullOrWhiteSpace(host)) return false;
        return ParsedAllowedPrivateHosts().Contains(host.Trim('[', ']'));
    }
}
