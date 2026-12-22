using OpenRestoApi.Core.Domain;

namespace OpenRestoApi.Tests.Domain;

public class SittingOverrunTests
{
    private static readonly DateTime Start = new(2026, 11, 5, 18, 0, 0, DateTimeKind.Utc);

    private static Booking OnTable(int id, int startsAfter, int tableId = 1) => new()
    {
        Id = id,
        TableId = tableId,
        Date = Start.AddMinutes(startsAfter),
        EndTime = Start.AddMinutes(startsAfter + 60),
    };

    private static Booking OnGroup(int id, int startsAfter, params int[] members)
    {
        Booking booking = OnTable(id, startsAfter);
        booking.TableId = null;
        booking.TableGroupId = 9;
        booking.TableGroup = new TableGroup { Id = 9 };
        foreach (int tableId in members)
        {
            booking.TableGroup.Members.Add(new TableGroupMembership { TableGroupId = 9, TableId = tableId });
        }

        return booking;
    }

    [Fact]
    public void NextOn_FindsABookingStartingBeforeTheSittingEnds()
        => Assert.Equal(2, SittingOverrun.NextOn(OnTable(1, 0), [OnTable(2, 59)])!.Id);

    [Fact]
    public void NextOn_IgnoresABookingStartingAsTheSittingEnds()
        => Assert.Null(SittingOverrun.NextOn(OnTable(1, 0), [OnTable(2, 60)]));

    [Fact]
    public void NextOn_IgnoresAnotherTable()
        => Assert.Null(SittingOverrun.NextOn(OnTable(1, 0), [OnTable(2, 30, tableId: 2)]));

    [Fact]
    public void NextOn_PicksTheEarliest()
        => Assert.Equal(3, SittingOverrun.NextOn(OnTable(1, 0), [OnTable(2, 40), OnTable(3, 20)])!.Id);

    [Fact]
    public void NextOn_SeesAGroupBookingThatNeedsTheTable()
        => Assert.Equal(2, SittingOverrun.NextOn(OnTable(1, 0), [OnGroup(2, 30, 1, 2)])!.Id);

    [Fact]
    public void NextOn_SeesAMembersBooking_ForAGroupSitting()
        => Assert.Equal(2, SittingOverrun.NextOn(OnGroup(1, 0, 1, 2), [OnTable(2, 30, tableId: 2)])!.Id);

    [Fact]
    public void NextOn_IgnoresAPartyThatIsNotComing()
    {
        Booking cancelled = OnTable(2, 30);
        cancelled.IsCancelled = true;
        Booking noShow = OnTable(3, 30);
        noShow.Status = BookingStatus.NoShow;

        Assert.Null(SittingOverrun.NextOn(OnTable(1, 0), [cancelled, noShow]));
    }
}
