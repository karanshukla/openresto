using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using OpenRestoApi.Core.Application.DTOs;
using OpenRestoApi.Core.Application.Exceptions;
using OpenRestoApi.Core.Application.Mappings;
using OpenRestoApi.Core.Application.Services;
using OpenRestoApi.Core.Application.Utilities;
using OpenRestoApi.Core.Domain;
using OpenRestoApi.Infrastructure.Cap;
using OpenRestoApi.Infrastructure.Holds;
using OpenRestoApi.Infrastructure.Persistence;
using OpenRestoApi.Infrastructure.Persistence.Repositories;
using OpenRestoApi.Tests.Holds;

namespace OpenRestoApi.Tests.Services;

public partial class BookingServiceTests
{
    private static (AppDbContext Db, BookingService Service, BrandService Brand, CapService Cap, int RestaurantId, int TableId, int SectionId)
        CreateCaptchaBookingFixture(bool captchaEnabled)
    {
        DbContextOptions<AppDbContext> options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options;
        AppDbContext db = new(options);

        Restaurant restaurant = new()
        {
            Name = "Cap Bistro",
            Timezone = "UTC",
            OpenTime = "09:00",
            CloseTime = "23:00",
            OpenDays = "1,2,3,4,5,6,7",
            BookingSlotIntervalMinutes = 30,
        };
        Section section = new() { Name = "Main", Restaurant = restaurant };
        Table table = new() { Name = "T1", Seats = 4, Section = section };
        db.Restaurants.Add(restaurant);
        db.Sections.Add(section);
        db.Tables.Add(table);
        db.BrandSettings.Add(new BrandSettings
        {
            AppName = "Cap Bistro",
            PrimaryColor = "#c2562b",
            BookingCaptchaEnabled = captchaEnabled,
        });
        db.SaveChanges();

        FakeClock clock = new(new DateTime(2026, 6, 1, 12, 0, 0, DateTimeKind.Utc));
        CapService cap = new(clock, challengeCount: 2, challengeSize: 16, challengeDifficulty: 2);
        BrandSettingsRepository brandRepo = new(db);
        HoldService holdService = new(clock);
        BookingRepository bookingRepo = new(db);
        TableRepository tableRepo = new(db);
        RestaurantRepository restaurantRepo = new(db);
        TableGroupRepository groupRepo = new(db);
        TableAutoAssigner autoAssigner = new(bookingRepo, holdService);

        BookingService bookingService = new(
            bookingRepo,
            tableRepo,
            restaurantRepo,
            holdService,
            new BookingMapper(),
            autoAssigner,
            groupRepo,
            brandSettingsRepository: brandRepo,
            capService: cap);

        BrandService brandService = new(brandRepo, new ConfigurationBuilder().Build());

        return (db, bookingService, brandService, cap, restaurant.Id, table.Id, section.Id);
    }

    private static string MintCapToken(CapService cap)
    {
        CapChallengeResponse challenge = cap.CreateChallenge();
        List<long> solutions = [];
        for (int i = 1; i <= challenge.Challenge.C; i++)
        {
            long nonce = 0;
            while (!CapProofOfWork.VerifySolution(
                challenge.Token, i, challenge.Challenge.S, challenge.Challenge.D, nonce))
            {
                nonce++;
            }
            solutions.Add(nonce);
        }
        CapRedeemResponse redeemed = cap.RedeemChallenge(challenge.Token, solutions);
        Assert.True(redeemed.Success);
        return redeemed.Token!;
    }

    private static BookingDto FutureBookingDto(int restaurantId, int sectionId, int tableId, string? capToken = null) => new()
    {
        RestaurantId = restaurantId,
        SectionId = sectionId,
        TableId = tableId,
        Date = DateTime.UtcNow.Date.AddDays(5).AddHours(18),
        CustomerEmail = "guest@example.com",
        CustomerName = "Alex Guest",
        Seats = 2,
        CapToken = capToken,
    };

    [Fact]
    public async Task CreateBookingAsync_AllowsBookingWithoutCapToken_WhenCaptchaDisabled()
    {
        (AppDbContext db, BookingService svc, _, _, int rId, int tId, int sId) =
            CreateCaptchaBookingFixture(captchaEnabled: false);
        await using (db)
        {
            BookingDto created = await svc.CreateBookingAsync(FutureBookingDto(rId, sId, tId, capToken: null));
            Assert.NotNull(created.BookingRef);
        }
    }

    [Fact]
    public async Task CreateBookingAsync_RejectsMissingCapToken_WhenCaptchaEnabled()
    {
        (AppDbContext db, BookingService svc, _, _, int rId, int tId, int sId) =
            CreateCaptchaBookingFixture(captchaEnabled: true);
        await using (db)
        {
            ValidationException ex = await Assert.ThrowsAsync<ValidationException>(() =>
                svc.CreateBookingAsync(FutureBookingDto(rId, sId, tId, capToken: null)));
            Assert.Equal(ErrorCodes.BookingCaptchaRequired, ex.Code);
        }
    }

    [Fact]
    public async Task CreateBookingAsync_RejectsInvalidCapToken_WhenCaptchaEnabled()
    {
        (AppDbContext db, BookingService svc, _, _, int rId, int tId, int sId) =
            CreateCaptchaBookingFixture(captchaEnabled: true);
        await using (db)
        {
            ValidationException ex = await Assert.ThrowsAsync<ValidationException>(() =>
                svc.CreateBookingAsync(FutureBookingDto(rId, sId, tId, capToken: "bogus:token")));
            Assert.Equal(ErrorCodes.BookingCaptchaInvalid, ex.Code);
        }
    }

    [Fact]
    public async Task CreateBookingAsync_AcceptsValidCapTokenOnce_WhenCaptchaEnabled()
    {
        (AppDbContext db, BookingService svc, _, CapService cap, int rId, int tId, int sId) =
            CreateCaptchaBookingFixture(captchaEnabled: true);
        await using (db)
        {
            string token = MintCapToken(cap);
            BookingDto created = await svc.CreateBookingAsync(FutureBookingDto(rId, sId, tId, capToken: token));
            Assert.NotNull(created.BookingRef);

            // Reusing the same token must fail.
            BookingDto replay = FutureBookingDto(rId, sId, tId, capToken: token);
            replay.Date = replay.Date.AddDays(1);
            ValidationException ex = await Assert.ThrowsAsync<ValidationException>(() =>
                svc.CreateBookingAsync(replay));
            Assert.Equal(ErrorCodes.BookingCaptchaInvalid, ex.Code);
        }
    }

    [Fact]
    public async Task BrandService_SaveAsync_TogglesBookingCaptchaEnabledAndPreservesWhenNull()
    {
        (AppDbContext db, _, BrandService brand, _, _, _, _) =
            CreateCaptchaBookingFixture(captchaEnabled: false);
        await using (db)
        {
            Assert.False((await brand.GetAsync()).BookingCaptchaEnabled);

            await brand.SaveAsync(null, null, null, bookingCaptchaEnabled: true);
            Assert.True((await brand.GetAsync()).BookingCaptchaEnabled);

            // Null leaves the stored value unchanged.
            await brand.SaveAsync("Updated Name", null, null, bookingCaptchaEnabled: null);
            BrandSettings after = await brand.GetAsync();
            Assert.Equal("Updated Name", after.AppName);
            Assert.True(after.BookingCaptchaEnabled);

            await brand.SaveAsync(null, null, null, bookingCaptchaEnabled: false);
            Assert.False((await brand.GetAsync()).BookingCaptchaEnabled);
        }
    }
}
