namespace OpenRestoApi.Core.Domain;

/// <summary>
/// How long an account refuses sign-in after repeated wrong passwords. The lock starts short and
/// doubles, so guessing slows to a few tries an hour while someone failing on purpose to lock an
/// admin out only costs them minutes.
/// </summary>
/// <seealso>LoginBackoffTests.LockFor_StartsAtTheFirstLockOnTheLastFreeAttempt</seealso>
/// <seealso>LoginBackoffTests.LockFor_DoublesAndStopsAtTheLongestLock</seealso>
public static class LoginBackoff
{
    /// <summary>Wrong passwords allowed before the first lock.</summary>
    public const int FreeAttempts = 5;

    public static readonly TimeSpan FirstLock = TimeSpan.FromMinutes(1);
    public static readonly TimeSpan LongestLock = TimeSpan.FromMinutes(15);

    /// <summary>Doublings after which <see cref="FirstLock"/> has passed <see cref="LongestLock"/>.</summary>
    private const int _maxDoublings = 4;

    public static TimeSpan LockFor(int failedAttempts)
    {
        int doublings = Math.Clamp(failedAttempts - FreeAttempts, 0, _maxDoublings);
        TimeSpan lockFor = FirstLock * (1 << doublings);
        return lockFor < LongestLock ? lockFor : LongestLock;
    }
}
