namespace OpenRestoApi.Core.Domain;

/// <summary>
/// Whether a sitting runs on into the party due next on the same furniture. Staff may lengthen a
/// sitting past that point, because the guests really are still at the table, so this names the
/// overrun and never refuses it.
/// </summary>
/// <seealso>SittingOverrunTests.NextOn_FindsABookingStartingBeforeTheSittingEnds</seealso>
/// <seealso>SittingOverrunTests.NextOn_IgnoresABookingStartingAsTheSittingEnds</seealso>
/// <seealso>SittingOverrunTests.NextOn_SeesAGroupBookingThatNeedsTheTable</seealso>
public static class SittingOverrun
{
    /// <summary>
    /// The earliest booking in <paramref name="upcoming"/> due on any of the sitting's tables
    /// before it ends. Group bookings need their members loaded.
    /// </summary>
    public static Booking? NextOn(Booking sitting, IEnumerable<Booking> upcoming)
    {
        HashSet<int> tables = TablesOf(sitting);
        return upcoming
            .Where(next => next.Id != sitting.Id
                && !next.IsCancelled
                && !next.Status.HasEnded()
                && next.Date > sitting.Date
                && next.Date < sitting.EndTime
                && tables.Overlaps(TablesOf(next)))
            .MinBy(next => next.Date);
    }

    private static HashSet<int> TablesOf(Booking booking)
    {
        HashSet<int> tables = booking.TableGroup?.Members.Select(m => m.TableId).ToHashSet() ?? [];
        if (booking.TableId is int tableId)
        {
            tables.Add(tableId);
        }

        return tables;
    }
}
