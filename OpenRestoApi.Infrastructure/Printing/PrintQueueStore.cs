using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.Data.Sqlite;
using OpenRestoApi.Core.Domain;

namespace OpenRestoApi.Infrastructure.Printing;

// Internal, narrowly scoped protocol; never accepts a printer network address or raw printer commands.
public sealed partial class PrintQueueStore(SqliteConnection connection)
{
    public sealed record Registration(string AgentId, string Token);
    public sealed record Claim(string Id, string Lease, string Printer, string Text);
    public sealed record ClaimResult(bool Authorized, Claim? Job);
    public sealed record AgentStatus(string AgentId, string Printer, string Locale, bool Enabled, long? LastSeen);
    public sealed record JobStatus(string Id, string AgentId, string Kind, string Status, int Attempts, string? Reason, long CreatedAt, string BookingRef, bool CanReprint);

    [GeneratedRegex("^[A-Za-z0-9_-]{1,64}$", RegexOptions.CultureInvariant)]
    private static partial Regex AliasPattern();

    public static bool ValidAlias(string? alias) => alias is not null && AliasPattern().IsMatch(alias);
    public static bool ValidLocale(string? locale) => locale is "nl" or "en" or "fr" or "de" or "es";
    private static long Now => DateTimeOffset.UtcNow.ToUnixTimeSeconds();
    private static string RandomId(int bytes = 16) => Convert.ToHexString(RandomNumberGenerator.GetBytes(bytes)).ToLowerInvariant();
    private static string Hash(string token) => Convert.ToHexString(SHA256.HashData(Encoding.ASCII.GetBytes(token)));

    private SqliteCommand Command(SqliteTransaction transaction, string sql, params (string Name, object? Value)[] parameters)
    {
        SqliteCommand cmd = connection.CreateCommand();
        cmd.Transaction = transaction;
        cmd.CommandTimeout = 5;
        cmd.CommandText = sql;
        foreach ((string name, object? value) in parameters)
        {
            cmd.Parameters.AddWithValue(name, value ?? DBNull.Value);
        }
        return cmd;
    }

    private string? Authenticate(SqliteTransaction tx, string? token)
    {
        if (token is null || token.Length != 64 || !token.All(char.IsAsciiHexDigit))
        {
            return null;
        }
        using SqliteCommand cmd = Command(tx, """
            SELECT a.Id FROM PrintAgents a JOIN Restaurants r ON r.Id=a.RestaurantId
            WHERE a.TokenHash=$hash AND a.Active=1 AND r.IsArchived=0
            """, ("$hash", Hash(token)));
        return cmd.ExecuteScalar() as string;
    }

    // A replacement is a new identity. Existing jobs stay with the old agent; no silent replay.
    // Registration is disabled by default, so pairing does not suddenly print live reservations.
    public Registration? Register(int restaurantId, string printer, string locale, bool replace = true)
    {
        if (!ValidAlias(printer) || !ValidLocale(locale))
        {
            throw new ArgumentException("Invalid printer alias or locale.");
        }
        using SqliteTransaction tx = connection.BeginTransaction(deferred: false);
        using (SqliteCommand exists = Command(tx, "SELECT Id FROM Restaurants WHERE Id=$id AND IsArchived=0", ("$id", restaurantId)))
        {
            if (exists.ExecuteScalar() is null)
            {
                return null;
            }
        }
        if (!replace)
        {
            using SqliteCommand active = Command(tx, "SELECT 1 FROM PrintAgents WHERE RestaurantId=$id AND Active=1", ("$id", restaurantId));
            if (active.ExecuteScalar() is not null)
            {
                throw new InvalidOperationException("An active print agent already exists.");
            }
        }
        RetireJobs(tx, restaurantId);
        string id = RandomId();
        string token = RandomId(32);
        using (SqliteCommand deactivate = Command(tx, "UPDATE PrintAgents SET Active=0, Enabled=0 WHERE RestaurantId=$id AND Active=1", ("$id", restaurantId)))
        {
            deactivate.ExecuteNonQuery();
        }
        using (SqliteCommand create = Command(tx, """
            INSERT INTO PrintAgents(Id,RestaurantId,TokenHash,Printer,Locale) VALUES ($id,$restaurant,$hash,$printer,$locale)
            """, ("$id", id), ("$restaurant", restaurantId), ("$hash", Hash(token)), ("$printer", printer), ("$locale", locale)))
        {
            create.ExecuteNonQuery();
        }
        tx.Commit();
        return new Registration(id, token);
    }

    public bool SetEnabled(int restaurantId, bool enabled)
    {
        using SqliteTransaction tx = connection.BeginTransaction(deferred: false);
        using SqliteCommand cmd = Command(tx, "UPDATE PrintAgents SET Enabled=$enabled WHERE RestaurantId=$id AND Active=1", ("$enabled", enabled), ("$id", restaurantId));
        bool found = cmd.ExecuteNonQuery() == 1;
        tx.Commit();
        return found;
    }

    private void RetireJobs(SqliteTransaction tx, int restaurantId)
    {
        using SqliteCommand cmd = Command(tx, """
            UPDATE PrintJobs SET Status='uncertain', Reason='agent_revoked', CompletedAt=$now,
                CustomerName='', SpecialRequests='', LeaseUntil=NULL
            WHERE RestaurantId=$id AND Status IN ('queued','leased')
              AND AgentId IN (SELECT Id FROM PrintAgents WHERE RestaurantId=$id AND Active=1)
            """, ("$id", restaurantId), ("$now", Now));
        cmd.ExecuteNonQuery();
    }

    public bool Revoke(int restaurantId)
    {
        using SqliteTransaction tx = connection.BeginTransaction(deferred: false);
        RetireJobs(tx, restaurantId);
        using SqliteCommand cmd = Command(tx, "UPDATE PrintAgents SET Active=0, Enabled=0 WHERE RestaurantId=$id AND Active=1", ("$id", restaurantId));
        bool found = cmd.ExecuteNonQuery() == 1;
        tx.Commit();
        return found;
    }

    public bool QueueTest(int restaurantId)
    {
        using SqliteTransaction tx = connection.BeginTransaction(deferred: false);
        using SqliteCommand cmd = Command(tx, """
            INSERT INTO PrintJobs(Id,AgentId,RestaurantId,Kind,BookingRef,CustomerName,Seats,Timezone,RestaurantName,Printer,Locale,CreatedAt,AvailableAt)
            SELECT $job,a.Id,a.RestaurantId,'test','','',0,r.Timezone,r.Name,a.Printer,a.Locale,$now,$now
            FROM PrintAgents a JOIN Restaurants r ON r.Id=a.RestaurantId
            WHERE a.RestaurantId=$id AND a.Active=1 AND r.IsArchived=0
            """, ("$job", RandomId()), ("$now", Now), ("$id", restaurantId));
        bool found = cmd.ExecuteNonQuery() == 1;
        tx.Commit();
        return found;
    }

    // Reprint the CURRENT reservation, never a stale historical snapshot. Terminal
    // jobs have already had their guest name and notes erased. A fresh job ID
    // and explicit marking distinguish operator reprints from automatic retries.
    public bool QueueReprint(int restaurantId, string jobId)
    {
        if (jobId.Length != 32 || !jobId.All(char.IsAsciiHexDigit)) return false;
        using SqliteTransaction tx = connection.BeginTransaction(deferred: false);
        long now = Now;
        using SqliteCommand cmd = Command(tx, """
            INSERT INTO PrintJobs(Id,AgentId,RestaurantId,Kind,BookingRef,CustomerName,SpecialRequests,Seats,BookingDate,Timezone,RestaurantName,Printer,Locale,CreatedAt,AvailableAt,ReprintOf)
            SELECT $new,a.Id,a.RestaurantId,CASE WHEN b.IsCancelled=1 THEN 'cancelled' ELSE 'changed' END,
                b.BookingRef,substr(coalesce(b.CustomerName,''),1,200),substr(coalesce(b.SpecialRequests,''),1,500),
                b.Seats,b.Date,r.Timezone,r.Name,a.Printer,a.Locale,$now,$now,j.Id
            FROM PrintJobs j JOIN PrintAgents a ON a.RestaurantId=j.RestaurantId
            JOIN Restaurants r ON r.Id=a.RestaurantId
            JOIN Bookings b ON b.RestaurantId=j.RestaurantId AND b.BookingRef=j.BookingRef
            WHERE j.Id=$old AND j.RestaurantId=$restaurant AND j.Status IN ('sent','uncertain')
                AND j.Kind<>'test' AND a.Active=1 AND r.IsArchived=0
                AND NOT EXISTS (SELECT 1 FROM PrintJobs p WHERE p.ReprintOf=j.Id AND p.Status IN ('queued','leased'))
            LIMIT 1
            """, ("$new", RandomId()), ("$now", now), ("$old", jobId), ("$restaurant", restaurantId));
        bool found = cmd.ExecuteNonQuery() == 1;
        tx.Commit();
        return found;
    }

    public AgentStatus? GetAgent(int restaurantId)
    {
        using SqliteTransaction tx = connection.BeginTransaction();
        using SqliteCommand cmd = Command(tx, "SELECT Id,Printer,Locale,Enabled,LastSeen FROM PrintAgents WHERE RestaurantId=$id AND Active=1", ("$id", restaurantId));
        using SqliteDataReader r = cmd.ExecuteReader();
        return r.Read() ? new AgentStatus(r.GetString(0),r.GetString(1),r.GetString(2),r.GetBoolean(3),r.IsDBNull(4) ? null : r.GetInt64(4)) : null;
    }

    public sealed record JobPage(IReadOnlyList<JobStatus> Jobs, long? NextBefore);
    public sealed record JobCounts(long Pending, long Problems);

    public JobCounts GetJobCounts(int restaurantId)
    {
        using SqliteTransaction tx = connection.BeginTransaction(deferred: true);
        using SqliteCommand cmd = Command(tx, """
            SELECT count(CASE WHEN Status IN ('queued','leased') THEN 1 END),
                count(CASE WHEN Status='uncertain' OR (Status IN ('queued','leased') AND Reason IS NOT NULL) THEN 1 END)
            FROM PrintJobs WHERE RestaurantId=$id
            """, ("$id", restaurantId));
        using SqliteDataReader r = cmd.ExecuteReader();
        r.Read();
        return new JobCounts(r.GetInt64(0), r.GetInt64(1));
    }

    public IReadOnlyList<JobStatus> GetJobs(int restaurantId, int limit = 100)
        => GetJobPage(restaurantId, null, limit, false).Jobs;

    public JobPage GetJobPage(int restaurantId, long? before, int limit, bool problems)
    {
        limit = Math.Clamp(limit, 1, 100);
        using SqliteTransaction tx = connection.BeginTransaction(deferred: true);
        using SqliteCommand cmd = Command(tx, """
            SELECT j.Id,j.AgentId,j.Kind,j.Status,j.Attempts,j.Reason,j.CreatedAt,j.BookingRef,
                (j.Status IN ('sent','uncertain') AND j.Kind<>'test' AND EXISTS (
                    SELECT 1 FROM Bookings b WHERE b.RestaurantId=j.RestaurantId AND b.BookingRef=j.BookingRef)),
                j.Sequence
            FROM PrintJobs j WHERE j.RestaurantId=$id AND ($before IS NULL OR j.Sequence<$before)
                AND ($problems=0 OR j.Status='uncertain' OR (j.Status IN ('queued','leased') AND j.Reason IS NOT NULL))
            ORDER BY j.Sequence DESC LIMIT $limit
            """, ("$id", restaurantId), ("$before", before), ("$limit", limit+1), ("$problems", problems ? 1 : 0));
        using SqliteDataReader r = cmd.ExecuteReader();
        var jobs = new List<JobStatus>();
        long? last = null;
        while (r.Read())
        {
            if (jobs.Count == limit) return new JobPage(jobs, last);
            jobs.Add(new JobStatus(r.GetString(0),r.GetString(1),r.GetString(2),r.GetString(3),r.GetInt32(4),r.IsDBNull(5) ? null : r.GetString(5),r.GetInt64(6),r.GetString(7),r.GetBoolean(8)));
            last = r.GetInt64(9);
        }
        return new JobPage(jobs, null);
    }

    // Run even when an agent has been offline for weeks. Expiration is visible;
    // delete terminal history after 30 days, without replaying it.
    public void Prune()
    {
        using SqliteTransaction tx = connection.BeginTransaction(deferred: false);
        long now = Now;
        using (SqliteCommand expire = Command(tx, """
            UPDATE PrintJobs SET Status='uncertain', Reason='expired', CompletedAt=$now,
                CustomerName='', SpecialRequests='', LeaseUntil=NULL
            WHERE Status IN ('queued','leased') AND CreatedAt<$cutoff
                AND (Status='queued' OR LeaseUntil<=$now)
            """, ("$now", now), ("$cutoff", now-7*86400)))
        {
            expire.ExecuteNonQuery();
        }
        using (SqliteCommand delete = Command(tx, """
            DELETE FROM PrintJobs WHERE Status IN ('sent','uncertain') AND CompletedAt<$cutoff
            """, ("$cutoff", now-30*86400)))
        {
            delete.ExecuteNonQuery();
        }
        using (SqliteCommand retired = Command(tx, """
            DELETE FROM PrintAgents WHERE Active=0 AND NOT EXISTS
                (SELECT 1 FROM PrintJobs j WHERE j.AgentId=PrintAgents.Id)
            """))
        {
            retired.ExecuteNonQuery();
        }
        tx.Commit();
    }

    public ClaimResult ClaimNext(string? token)
    {
        if (token is null || token.Length != 64 || !token.All(char.IsAsciiHexDigit)) return new ClaimResult(false, null);
        using SqliteTransaction tx = connection.BeginTransaction(deferred: false);
        string? agent = Authenticate(tx, token);
        if (agent is null)
        {
            return new ClaimResult(false, null);
        }
        long now = Now;
        using (SqliteCommand heartbeat = Command(tx, "UPDATE PrintAgents SET LastSeen=$now WHERE Id=$agent AND (LastSeen IS NULL OR LastSeen<$now-15)", ("$now", now), ("$agent", agent)))
        {
            heartbeat.ExecuteNonQuery();
        }
        // Do not silently print very old jobs after a long outage. Retain a visible outcome.
        using (SqliteCommand expire = Command(tx, """
            UPDATE PrintJobs SET Status='uncertain', Reason='expired', CompletedAt=$now,
                CustomerName='', SpecialRequests='', LeaseUntil=NULL
            WHERE AgentId=$agent AND Status IN ('queued','leased') AND CreatedAt<$cutoff
              AND (Status='queued' OR LeaseUntil<=$now)
            """, ("$now", now), ("$agent", agent), ("$cutoff", now-7*86400)))
        {
            expire.ExecuteNonQuery();
        }
        string lease = RandomId(32);
        Claim? job = null;
        // An unexpired lease blocks any other job. An expired lease is reclaimed only by
        // the same agent, before any queued job. Pausing new alerts does not discard old jobs.
        using (SqliteCommand cmd = Command(tx, """
            UPDATE PrintJobs SET Status='leased', Lease=$lease, LeaseUntil=$until, Attempts=Attempts+1
            WHERE Id=(
                SELECT Id FROM PrintJobs
                WHERE AgentId=$agent AND Status IN ('leased','queued')
                ORDER BY CASE WHEN Status='leased' THEN 0 ELSE 1 END, Sequence LIMIT 1
            ) AND ((Status='leased' AND LeaseUntil<=$now) OR (Status='queued' AND AvailableAt<=$now))
            AND NOT EXISTS (SELECT 1 FROM PrintJobs WHERE AgentId=$agent AND Status='leased' AND LeaseUntil>$now)
            RETURNING Id,Printer,Kind,BookingRef,CustomerName,Seats,BookingDate,Timezone,RestaurantName,Locale,SpecialRequests,ReprintOf
            """, ("$lease", lease), ("$until", now+120), ("$agent", agent), ("$now", now)))
        using (SqliteDataReader r = cmd.ExecuteReader())
        {
            if (r.Read())
            {
                job = new Claim(r.GetString(0), lease, r.GetString(1),
                    Receipt(r.GetString(2),r.GetString(3),r.GetString(4),r.GetInt32(5),r.IsDBNull(6) ? null : r.GetString(6),r.GetString(7),r.GetString(8),r.GetString(9),r.GetString(10),!r.IsDBNull(11)));
            }
        }
        tx.Commit();
        return new ClaimResult(true, job);
    }

    public enum ResultCode { Accepted, Unauthorized, Conflict, Invalid }

    public ResultCode Complete(string? token, string? id, string? lease, string? status, string? reason)
    {
        if (id is null || id.Length != 32 || !id.All(char.IsAsciiHexDigit) ||
            lease is null || lease.Length != 64 || !lease.All(char.IsAsciiHexDigit) ||
            status is not ("sent" or "retry" or "uncertain"))
        {
            return ResultCode.Invalid;
        }
        // Never accept arbitrary error strings: they could contain guest data or secrets.
        reason = reason switch
        {
            "unknown_printer" or "printer_unreachable" or "printer_deadline_failed" or "journal_write_failed" or
            "interrupted_previous_attempt" or "journal_unreadable" or "invalid_receipt" or
            "printer_write_interrupted" or "journal_commit_failed" => reason,
            _ => null,
        };
        using SqliteTransaction tx = connection.BeginTransaction(deferred: false);
        string? agent = Authenticate(tx, token);
        if (agent is null)
        {
            return ResultCode.Unauthorized;
        }
        long now = Now;
        using SqliteCommand cmd = Command(tx, """
            UPDATE PrintJobs
            SET Status=CASE WHEN $status='retry' THEN 'queued' ELSE $status END,
                AvailableAt=$now+60, LeaseUntil=NULL, Reason=$reason,
                CompletedAt=CASE WHEN $status='retry' THEN NULL ELSE $now END,
                CustomerName=CASE WHEN $status IN ('sent','uncertain') THEN '' ELSE CustomerName END,
                SpecialRequests=CASE WHEN $status IN ('sent','uncertain') THEN '' ELSE SpecialRequests END
            WHERE Id=$id AND AgentId=$agent AND Lease=$lease AND Status='leased'
            """, ("$status", status), ("$now", now), ("$reason", reason), ("$id", id), ("$agent", agent), ("$lease", lease));
        bool accepted = cmd.ExecuteNonQuery() == 1;
        if (!accepted)
        {
            using SqliteCommand replay = Command(tx, """
                SELECT 1 FROM PrintJobs WHERE Id=$id AND AgentId=$agent AND Lease=$lease
                AND Status=CASE WHEN $status='retry' THEN 'queued' ELSE $status END
                """, ("$id", id), ("$agent", agent), ("$lease", lease), ("$status", status));
            accepted = replay.ExecuteScalar() is not null;
        }
        tx.Commit();
        return accepted ? ResultCode.Accepted : ResultCode.Conflict;
    }

    private static string Line(string s) => string.Concat(s.Where(c => !char.IsControl(c))).Trim();

    internal static string Receipt(string kind, string reference, string name, int seats, string? date, string timezone, string restaurant, string locale, string requests, bool reprint = false)
    {
        // UTC is stored in SQLite; print on the restaurant clock, never on the server's clock.
        string[] words = locale switch
        {
            "nl" => ["NIEUWE RESERVERING","GEANNULEERD","GEWIJZIGD","TESTBON","Gasten","Naam","Referentie"],
            "fr" => ["NOUVELLE RESERVATION","ANNULEE","MODIFIEE","TEST","Convives","Nom","Reference"],
            "de" => ["NEUE RESERVIERUNG","STORNIERT","GEAENDERT","TESTBON","Gaeste","Name","Referenz"],
            "es" => ["NUEVA RESERVA","CANCELADA","MODIFICADA","PRUEBA","Personas","Nombre","Referencia"],
            _ => ["NEW BOOKING","CANCELLED","CHANGED","TEST RECEIPT","Guests","Name","Reference"],
        };
        int heading = kind switch { "created" => 0, "cancelled" => 1, "changed" => 2, _ => 3 };
        if (kind == "test")
        {
            return $"{words[heading]}\n{Line(restaurant)}\nOpenResto Print Agent";
        }
        DateTime utc = DateTime.Parse(date ?? throw new InvalidOperationException("Missing booking date."), CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal | DateTimeStyles.AdjustToUniversal);
        DateTime local = TimeZoneHelper.ConvertUtcToLocal(utc, timezone);
        CultureInfo culture = CultureInfo.GetCultureInfo(ValidLocale(locale) ? locale : "en");
        string weekday = local.ToString("dddd", culture).ToUpper(culture);
        string notes = locale switch { "nl" => "Opmerking", "fr" => "Remarque", "de" => "Hinweis", "es" => "Nota", _ => "Note" };
        string receipt = string.Create(CultureInfo.InvariantCulture, $"{words[heading]}\n{Line(restaurant)}\n--------------------------------\n{weekday}\n{local:dd-MM-yyyy HH:mm}\n{words[4]}: {seats}\n{words[5]}: {Line(name)}\n{words[6]}: {Line(reference)}");
        string prefix = reprint ? (locale switch { "nl" => "HERDRUK", "fr" => "REIMPRESSION", "de" => "NACHDRUCK", "es" => "REIMPRESION", _ => "REPRINT" }) + "\n" : "";
        return prefix + (string.IsNullOrWhiteSpace(requests) ? receipt : $"{receipt}\n{notes}: {Line(requests)}");
    }
}
