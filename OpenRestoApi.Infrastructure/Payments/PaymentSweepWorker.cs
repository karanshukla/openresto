using CustomAccessibility.Attributes;
using Microsoft.Extensions.Options;
using OpenRestoApi.Core.Application.Services;
using OpenRestoApi.Core.Application.Settings;

namespace OpenRestoApi.Infrastructure.Payments;

/// <summary>
/// Runs <see cref="BookingPaymentService.ExpireAbandonedAsync"/> every five minutes, the backstop
/// for a Checkout whose expiry webhook never arrived. Idle when Stripe is not configured.
/// Same shape as <c>WaitlistSweepWorker</c>.
/// </summary>
[OnlyAccessibleBy("OpenRestoApi.Extensions.ServiceCollectionExtensions")]
[ExternalAccessAllowed]
internal sealed class PaymentSweepWorker(
    IServiceScopeFactory scopeFactory,
    IOptions<StripeSettings> stripe,
    ILogger<PaymentSweepWorker> logger) : BackgroundService
{
    private static readonly TimeSpan StartupDelay = TimeSpan.FromMinutes(1);
    private static readonly TimeSpan Interval = TimeSpan.FromMinutes(5);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!stripe.Value.IsConfigured)
        {
            return;
        }

        try
        {
            await Task.Delay(StartupDelay, stoppingToken);

            using var timer = new PeriodicTimer(Interval);
            do
            {
                await RunPassAsync();
            }
            while (await timer.WaitForNextTickAsync(stoppingToken));
        }
        catch (OperationCanceledException)
        {
            // Shutdown, not a failure.
        }
    }

    private async Task RunPassAsync()
    {
        try
        {
            await using AsyncServiceScope scope = scopeFactory.CreateAsyncScope();
            await scope.ServiceProvider.GetRequiredService<BookingPaymentService>().ExpireAbandonedAsync();
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "[Payments] Abandoned checkout sweep failed.");
        }
    }
}
