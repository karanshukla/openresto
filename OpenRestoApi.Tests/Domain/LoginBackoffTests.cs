using OpenRestoApi.Core.Domain;

namespace OpenRestoApi.Tests.Domain;

public class LoginBackoffTests
{
    [Fact]
    public void LockFor_StartsAtTheFirstLockOnTheLastFreeAttempt()
        => Assert.Equal(LoginBackoff.FirstLock, LoginBackoff.LockFor(LoginBackoff.FreeAttempts));

    [Theory]
    [InlineData(LoginBackoff.FreeAttempts + 1, 2)]
    [InlineData(LoginBackoff.FreeAttempts + 3, 8)]
    [InlineData(LoginBackoff.FreeAttempts + 4, 15)]
    [InlineData(1_000, 15)]
    public void LockFor_DoublesAndStopsAtTheLongestLock(int failedAttempts, int minutes)
        => Assert.Equal(TimeSpan.FromMinutes(minutes), LoginBackoff.LockFor(failedAttempts));
}
