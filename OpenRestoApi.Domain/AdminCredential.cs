namespace OpenRestoApi.Core.Domain;

/// <summary>
/// An admin user account: login email, hashed password, PVQ reset question, and role.
/// Historically a single-row table (one admin per instance); it now holds one row per user,
/// with <see cref="Role"/> deciding what each may do. The table name stays
/// <c>AdminCredentials</c> so the multi-user migration is purely additive.
/// </summary>
public class AdminCredential
{
    public int Id { get; set; }
    public string Email { get; set; } = null!;
    public string PasswordHash { get; set; } = null!;
    public string PasswordSalt { get; set; } = null!;

    // ── Identity & access ────────────────────────────────────────────────────
    /// <summary>Optional human name shown in the UI; falls back to <see cref="Email"/>.</summary>
    public string? DisplayName { get; set; }

    /// <summary>One of <see cref="UserRoles.Assignable"/>.</summary>
    public string Role { get; set; } = UserRoles.Owner;

    /// <summary>
    /// Deactivated users keep their row (so any future audit trail keeps resolving) but
    /// cannot log in.
    /// </summary>
    public bool IsActive { get; set; } = true;

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    /// <summary>
    /// Stamped into every token minted for this account. A token carrying an older value is
    /// refused, so raising it signs the account out everywhere.
    /// </summary>
    public int SessionVersion { get; set; }

    public void RevokeSessions() => SessionVersion++;

    // ── Sign-in backoff (see LoginBackoff) ──────────────────────────────────
    public int FailedLoginAttempts { get; set; }
    public DateTime? LoginLockedUntil { get; set; }

    public bool IsLoginLockedAt(DateTime nowUtc) => LoginLockedUntil > nowUtc;

    public void CountFailedLogin(DateTime nowUtc)
    {
        FailedLoginAttempts++;
        if (FailedLoginAttempts >= LoginBackoff.FreeAttempts)
        {
            LoginLockedUntil = nowUtc + LoginBackoff.LockFor(FailedLoginAttempts);
        }
    }

    public void ClearFailedLogins()
    {
        FailedLoginAttempts = 0;
        LoginLockedUntil = null;
    }

    // ── Personal Verification Question ──────────────────────────────────────
    public string? PvqQuestion { get; set; }
    public string? PvqAnswerHash { get; set; }
    public string? PvqAnswerSalt { get; set; }
    public int PvqFailedAttempts { get; set; }
    public DateTime? PvqLockedUntil { get; set; }

    // ── Password reset ───────────────────────────────────────────────────────
    public string? ResetToken { get; set; }
    public DateTime? ResetTokenExpiry { get; set; }
}
