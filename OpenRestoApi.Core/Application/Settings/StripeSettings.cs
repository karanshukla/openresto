namespace OpenRestoApi.Core.Application.Settings;

/// <summary>
/// The restaurant's own Stripe account. Unset, no location asks for a card or deposit and every
/// booking path behaves as if payments did not exist.
/// </summary>
public class StripeSettings
{
    public string SecretKey { get; set; } = string.Empty;
    public string WebhookSecret { get; set; } = string.Empty;

    public bool IsConfigured =>
        !string.IsNullOrWhiteSpace(SecretKey) &&
        !string.IsNullOrWhiteSpace(WebhookSecret);
}
