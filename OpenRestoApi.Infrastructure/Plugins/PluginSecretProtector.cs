using CustomAccessibility.Attributes;
using Microsoft.AspNetCore.DataProtection;
using OpenRestoApi.Core.Application.Interfaces;

namespace OpenRestoApi.Infrastructure.Plugins;

[OnlyAccessibleBy("OpenRestoApi.Extensions.ServiceCollectionExtensions")]
[OnlyAccessibleBy("OpenRestoApi.Tests.*")]
[ExternalAccessAllowed]
internal sealed class PluginSecretProtector(IDataProtectionProvider provider) : IPluginSecretProtector
{
    private const string Purpose = "Plugin.WebhookSecret";
    private readonly IDataProtector _protector = provider.CreateProtector(Purpose);

    public string Encrypt(string plainText) => _protector.Protect(plainText);

    public string Decrypt(string cipherText) => _protector.Unprotect(cipherText);
}
