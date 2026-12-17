using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata;
using OpenRestoApi.Core.Application.Utilities;
using OpenRestoApi.Core.Domain;

namespace OpenRestoApi.Infrastructure.Persistence;

public class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options)
{
    public DbSet<Restaurant> Restaurants { get; set; } = null!;
    public DbSet<Section> Sections { get; set; } = null!;
    public DbSet<Table> Tables { get; set; } = null!;
    public DbSet<TableGroup> TableGroups { get; set; } = null!;
    public DbSet<TableGroupMembership> TableGroupMemberships { get; set; } = null!;
    public DbSet<Booking> Bookings { get; set; } = null!;
    public DbSet<BookingPayment> BookingPayments { get; set; } = null!;
    public DbSet<AdminCredential> AdminCredentials { get; set; } = null!;
    public DbSet<EmailSettings> EmailSettings { get; set; } = null!;
    public DbSet<BrandSettings> BrandSettings { get; set; } = null!;
    public DbSet<RestaurantHighlight> Highlights { get; set; } = null!;
    public DbSet<SocialLink> SocialLinks { get; set; } = null!;
    public DbSet<EmailFailure> EmailFailures { get; set; } = null!;
    public DbSet<AdminNotification> AdminNotifications { get; set; } = null!;
    public DbSet<AdminPushSubscription> AdminPushSubscriptions { get; set; } = null!;
    public DbSet<GuestPushSubscription> GuestPushSubscriptions { get; set; } = null!;
    public DbSet<AdminAuditEntry> AdminAuditEntries { get; set; } = null!;
    public DbSet<AdminApiKey> AdminApiKeys { get; set; } = null!;
    public DbSet<NativeClientStat> NativeClientStats { get; set; } = null!;
    public DbSet<WaitlistEntry> WaitlistEntries { get; set; } = null!;
    public DbSet<Plugin> Plugins { get; set; } = null!;
    public DbSet<PluginDelivery> PluginDeliveries { get; set; } = null!;

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        // Force UTC for all DateTime properties
        var dateTimeConverter = new Microsoft.EntityFrameworkCore.Storage.ValueConversion.ValueConverter<DateTime, DateTime>(
            v => v.Kind == DateTimeKind.Utc ? v : v.ToUniversalTime(),
            v => DateTime.SpecifyKind(v, DateTimeKind.Utc));

        var nullableDateTimeConverter = new Microsoft.EntityFrameworkCore.Storage.ValueConversion.ValueConverter<DateTime?, DateTime?>(
            v => !v.HasValue ? v : (v.Value.Kind == DateTimeKind.Utc ? v : v.Value.ToUniversalTime()),
            v => !v.HasValue ? v : DateTime.SpecifyKind(v.Value, DateTimeKind.Utc));

        foreach (IMutableEntityType entityType in modelBuilder.Model.GetEntityTypes())
        {
            foreach (IMutableProperty property in entityType.GetProperties())
            {
                if (property.ClrType == typeof(DateTime))
                {
                    property.SetValueConverter(dateTimeConverter);
                }
                else if (property.ClrType == typeof(DateTime?))
                {
                    property.SetValueConverter(nullableDateTimeConverter);
                }
            }
        }

        modelBuilder.Entity<Restaurant>(rb =>
        {
            rb.HasKey(r => r.Id);
            rb.Property(r => r.Name).IsRequired();
            rb.HasMany(r => r.Sections)
              .WithOne(s => s.Restaurant)
              .HasForeignKey(s => s.RestaurantId)
              .OnDelete(DeleteBehavior.Cascade);
            rb.HasMany(r => r.Groups)
              .WithOne(g => g.Restaurant!)
              .HasForeignKey(g => g.RestaurantId)
              .OnDelete(DeleteBehavior.Cascade);
            rb.Property(r => r.PaymentMode).HasConversion<string>().HasMaxLength(BookingPayment.MaxEnumLength);
            rb.Property(r => r.PaymentCurrency).HasMaxLength(3);
        });

        modelBuilder.Entity<Section>(sb =>
        {
            sb.HasKey(s => s.Id);
            sb.Property(s => s.Name).IsRequired();
            sb.HasMany(s => s.Tables)
              .WithOne(t => t.Section)
              .HasForeignKey(t => t.SectionId)
              .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<Table>(tb =>
        {
            tb.HasKey(t => t.Id);
            tb.Property(t => t.Seats).IsRequired();
            tb.Property(t => t.Name);
        });

        modelBuilder.Entity<Booking>(bb =>
        {
            bb.HasKey(b => b.Id);
            bb.HasOne(b => b.Table).WithMany().HasForeignKey(b => b.TableId).OnDelete(DeleteBehavior.SetNull);
            bb.HasOne(b => b.Section).WithMany().HasForeignKey(b => b.SectionId).OnDelete(DeleteBehavior.SetNull);
            bb.HasOne(b => b.Restaurant).WithMany().HasForeignKey(b => b.RestaurantId);
            bb.HasOne(b => b.TableGroup).WithMany().HasForeignKey(b => b.TableGroupId).OnDelete(DeleteBehavior.SetNull);
            bb.Property(b => b.Status).HasConversion<string>().HasMaxLength(BookingStatusExtensions.MaxLength);
            bb.Property(b => b.PreviousStatus).HasConversion<string>().HasMaxLength(BookingStatusExtensions.MaxLength);
            bb.HasOne(b => b.Payment).WithOne(p => p.Booking).HasForeignKey<BookingPayment>(p => p.BookingId).OnDelete(DeleteBehavior.Cascade);
            bb.Navigation(b => b.Payment).AutoInclude();
        });

        modelBuilder.Entity<BookingPayment>(pb =>
        {
            pb.HasKey(p => p.Id);
            pb.HasIndex(p => p.BookingId).IsUnique();
            pb.HasIndex(p => p.CheckoutSessionId).IsUnique();
            pb.HasIndex(p => p.State);
            pb.Property(p => p.Mode).HasConversion<string>().HasMaxLength(BookingPayment.MaxEnumLength);
            pb.Property(p => p.State).HasConversion<string>().HasMaxLength(BookingPayment.MaxEnumLength);
            pb.Property(p => p.Currency).HasMaxLength(3);
            pb.Property(p => p.CheckoutSessionId).HasMaxLength(BookingPayment.MaxStripeIdLength);
            pb.Property(p => p.CheckoutUrl).HasMaxLength(BookingPayment.MaxCheckoutUrlLength);
            pb.Property(p => p.CustomerId).HasMaxLength(BookingPayment.MaxStripeIdLength);
            pb.Property(p => p.PaymentMethodId).HasMaxLength(BookingPayment.MaxStripeIdLength);
            pb.Property(p => p.PaymentIntentId).HasMaxLength(BookingPayment.MaxStripeIdLength);
            pb.Property(p => p.FailureCode).HasMaxLength(BookingPayment.MaxFailureCodeLength);
        });

        modelBuilder.Entity<TableGroup>(gb =>
        {
            gb.HasKey(g => g.Id);
            gb.Property(g => g.CombinedSeats).IsRequired();
            gb.HasMany(g => g.Members)
              .WithOne(m => m.Group!)
              .HasForeignKey(m => m.TableGroupId)
              .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<TableGroupMembership>(mb =>
        {
            // Composite PK — a (group, table) pair is unique by definition; the unique index on
            // TableId below enforces "a table belongs to at most one group" at the DB level (also
            // enforced in service code, since the in-memory provider used by tests ignores constraints).
            mb.HasKey(m => new { m.TableGroupId, m.TableId });
            mb.HasOne(m => m.Table).WithMany().HasForeignKey(m => m.TableId).OnDelete(DeleteBehavior.Cascade);
            mb.HasIndex(m => m.TableId).IsUnique();
        });

        modelBuilder.Entity<AdminCredential>(a =>
        {
            a.HasKey(x => x.Id);
            // Emails are lower-cased on every write path (bootstrap, create-user, change-email),
            // so an ordinary unique index is enough to make "one account per address"
            // case-insensitive — no NOCASE collation change, which SQLite can only apply by
            // rebuilding the table.
            a.HasIndex(x => x.Email).IsUnique();
            a.Property(x => x.DisplayName).HasMaxLength(UserFields.MaxDisplayNameLength);
            a.Property(x => x.Role).HasMaxLength(UserFields.MaxRoleLength).HasDefaultValue(UserRoles.Owner);
            a.Property(x => x.IsActive).HasDefaultValue(true);
            a.Property(x => x.CreatedAt).HasDefaultValueSql("CURRENT_TIMESTAMP");
        });

        modelBuilder.Entity<AdminNotification>(n =>
        {
            n.HasKey(x => x.Id);
            n.HasOne(x => x.Restaurant).WithMany().HasForeignKey(x => x.RestaurantId).OnDelete(DeleteBehavior.Cascade);
            n.HasOne(x => x.Booking).WithMany().HasForeignKey(x => x.BookingId).OnDelete(DeleteBehavior.SetNull);
            n.HasIndex(x => new { x.RestaurantId, x.CreatedAt });
            n.HasIndex(x => new { x.RestaurantId, x.IsRead });
        });

        modelBuilder.Entity<AdminAuditEntry>(e =>
        {
            e.HasKey(x => x.Id);
            // SetNull, not Cascade: the denormalized actor email and role are what keep an entry
            // readable, and deleting the account must not delete the record of what it did.
            e.HasOne(x => x.ActorUser).WithMany().HasForeignKey(x => x.ActorUserId).OnDelete(DeleteBehavior.SetNull);
            e.Property(x => x.ActorEmail).IsRequired().HasMaxLength(AuditFields.MaxActorEmailLength);
            e.Property(x => x.ActorDisplayName).HasMaxLength(AuditFields.MaxActorDisplayNameLength);
            e.Property(x => x.ActorRole).IsRequired().HasMaxLength(AuditFields.MaxRoleLength);
            e.Property(x => x.Action).IsRequired().HasMaxLength(AuditFields.MaxActionLength);
            e.Property(x => x.TargetType).HasMaxLength(AuditFields.MaxTargetTypeLength);
            e.Property(x => x.TargetId).HasMaxLength(AuditFields.MaxTargetIdLength);
            e.Property(x => x.TargetLabel).HasMaxLength(AuditFields.MaxTargetLabelLength);
            e.Property(x => x.Summary).HasMaxLength(AuditFields.MaxSummaryLength);
            e.Property(x => x.ChangesJson).HasMaxLength(AuditFields.MaxChangesJsonLength);
            e.Property(x => x.HttpMethod).IsRequired().HasMaxLength(AuditFields.MaxHttpMethodLength);
            e.Property(x => x.Path).IsRequired().HasMaxLength(AuditFields.MaxPathLength);
            e.Property(x => x.IpAddress).HasMaxLength(AuditFields.MaxIpAddressLength);
            e.Property(x => x.UserAgent).HasMaxLength(AuditFields.MaxUserAgentLength);
            // The list is always newest-first; the filters are the other three axes.
            e.HasIndex(x => x.OccurredAt);
            e.HasIndex(x => new { x.ActorUserId, x.OccurredAt });
            e.HasIndex(x => new { x.RestaurantId, x.OccurredAt });
            e.HasIndex(x => x.Action);
        });

        modelBuilder.Entity<AdminApiKey>(k =>
        {
            k.HasKey(x => x.Id);
            // Cascade so deleting a user through EF takes their keys with it. It does not
            // cover the demo reset: that applies raw SQL under PRAGMA foreign_keys=OFF, where
            // no cascade fires, so scripts/demo_data.py deletes AdminApiKeys explicitly.
            k.HasOne(x => x.User).WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            k.Property(x => x.Name).IsRequired().HasMaxLength(ApiKeyFields.MaxNameLength);
            k.Property(x => x.KeyHash).IsRequired().HasMaxLength(ApiKeyFields.KeyHashLength);
            k.Property(x => x.Prefix).IsRequired().HasMaxLength(ApiKeyFields.MaxPrefixLength);
            k.Property(x => x.ScopesJson).IsRequired().HasMaxLength(ApiKeyFields.MaxScopesJsonLength);
            k.Property(x => x.IsPluginManaged).HasDefaultValue(false);
            k.HasIndex(x => x.KeyHash).IsUnique();
            k.HasIndex(x => x.UserId);
        });

        modelBuilder.Entity<NativeClientStat>(n =>
        {
            n.HasKey(x => x.Id);
            n.Property(x => x.Platform).IsRequired().HasMaxLength(NativeClientIdentity.MaxPlatformLength);
            n.Property(x => x.AppVersion).IsRequired().HasMaxLength(NativeAppVersion.MaxLength);
            // One row per bucket: the flush pass upserts onto it rather than appending, so the
            // table stays proportional to (platforms x live versions x retained days).
            n.HasIndex(x => new { x.Platform, x.AppVersion, x.Day }).IsUnique();
        });

        modelBuilder.Entity<AdminPushSubscription>(s =>
        {
            s.HasKey(x => x.Id);
            // One row per browser, not per (browser, restaurant): the fan-out sends every
            // location's notifications to every subscription, so a second row per location
            // would only push the same payload to the same browser twice.
            s.HasIndex(x => x.Endpoint).IsUnique();
        });

        modelBuilder.Entity<GuestPushSubscription>(g =>
        {
            g.HasKey(x => x.Id);
            g.HasOne(x => x.Booking).WithMany().HasForeignKey(x => x.BookingId).OnDelete(DeleteBehavior.Cascade);
            g.Property(x => x.Channel).IsRequired().HasMaxLength(GuestPushFields.MaxChannelLength);
            g.Property(x => x.Endpoint).IsRequired().HasMaxLength(GuestPushFields.MaxEndpointLength);
            g.Property(x => x.P256dh).HasMaxLength(GuestPushFields.MaxKeyLength);
            g.Property(x => x.Auth).HasMaxLength(GuestPushFields.MaxKeyLength);
            g.Property(x => x.Locale).IsRequired().HasMaxLength(GuestPushFields.MaxLocaleLength);
            g.HasIndex(x => new { x.BookingId, x.Endpoint }).IsUnique();
        });

        modelBuilder.Entity<WaitlistEntry>(w =>
        {
            w.HasKey(x => x.Id);
            w.HasOne(x => x.Restaurant).WithMany().HasForeignKey(x => x.RestaurantId).OnDelete(DeleteBehavior.Cascade);
            w.HasOne(x => x.Booking).WithMany().HasForeignKey(x => x.BookingId).OnDelete(DeleteBehavior.SetNull);
            w.Property(x => x.Ref).IsRequired().HasMaxLength(WaitlistFields.RefLength);
            w.Property(x => x.Name).IsRequired().HasMaxLength(WaitlistFields.MaxNameLength);
            w.Property(x => x.Email).HasMaxLength(ContactLimits.MaxEmailLength);
            w.Property(x => x.Locale).IsRequired().HasMaxLength(GuestPushFields.MaxLocaleLength);
            w.Property(x => x.PushChannel).HasMaxLength(GuestPushFields.MaxChannelLength);
            w.Property(x => x.PushEndpoint).HasMaxLength(GuestPushFields.MaxEndpointLength);
            w.Property(x => x.PushP256dh).HasMaxLength(GuestPushFields.MaxKeyLength);
            w.Property(x => x.PushAuth).HasMaxLength(GuestPushFields.MaxKeyLength);
            w.Property(x => x.Status).HasConversion<string>().HasMaxLength(WaitlistFields.MaxStatusLength);
            w.HasIndex(x => x.Ref).IsUnique();
            w.HasIndex(x => new { x.RestaurantId, x.Status });
        });

        modelBuilder.Entity<Plugin>(p =>
        {
            p.HasKey(x => x.Id);
            p.HasOne(x => x.Restaurant).WithMany().HasForeignKey(x => x.RestaurantId).OnDelete(DeleteBehavior.Cascade);
            p.HasOne(x => x.ApiKey).WithMany().HasForeignKey(x => x.ApiKeyId).OnDelete(DeleteBehavior.SetNull);
            p.Property(x => x.Name).IsRequired().HasMaxLength(PluginPolicy.MaxNameLength);
            p.Property(x => x.Slug).IsRequired().HasMaxLength(PluginPolicy.MaxSlugLength);
            p.Property(x => x.Description).HasMaxLength(PluginPolicy.MaxDescriptionLength);
            p.Property(x => x.Transport).HasConversion<string>().HasMaxLength(PluginPolicy.MaxTransportLength);
            p.Property(x => x.EventsJson).IsRequired().HasMaxLength(PluginPolicy.MaxEventsJsonLength);
            p.Property(x => x.WebhookUrl).HasMaxLength(PluginPolicy.MaxWebhookUrlLength);
            p.Property(x => x.EncryptedWebhookSecret).HasMaxLength(PluginPolicy.MaxEncryptedSecretLength);
            p.Property(x => x.ConfigJson).HasMaxLength(PluginPolicy.MaxConfigJsonLength);
            p.Property(x => x.ManifestId).HasMaxLength(PluginPolicy.MaxManifestIdLength);
            p.Property(x => x.ManifestVersion).HasMaxLength(PluginPolicy.MaxManifestVersionLength);
            p.Property(x => x.ManifestJson).HasMaxLength(PluginPolicy.MaxManifestJsonLength);
            p.HasIndex(x => x.Slug).IsUnique();
            p.HasIndex(x => x.ApiKeyId).IsUnique();
            p.HasIndex(x => x.ManifestId);
            p.HasIndex(x => new { x.Enabled, x.RestaurantId });
        });

        modelBuilder.Entity<PluginDelivery>(d =>
        {
            d.HasKey(x => x.Id);
            d.HasOne(x => x.Plugin).WithMany().HasForeignKey(x => x.PluginId).OnDelete(DeleteBehavior.Cascade);
            d.Property(x => x.DeliveryRef).IsRequired().HasMaxLength(PluginPolicy.DeliveryRefLength);
            d.Property(x => x.EventType).IsRequired().HasMaxLength(PluginPolicy.MaxEventTypeLength);
            d.Property(x => x.TargetType).HasMaxLength(PluginPolicy.MaxTargetTypeLength);
            d.Property(x => x.TargetId).HasMaxLength(PluginPolicy.MaxTargetIdLength);
            d.Property(x => x.TargetRef).HasMaxLength(PluginPolicy.MaxTargetRefLength);
            d.Property(x => x.PayloadJson).IsRequired().HasMaxLength(PluginPolicy.MaxPayloadJsonLength);
            d.Property(x => x.Status).HasConversion<string>().HasMaxLength(PluginPolicy.MaxStatusLength);
            d.Property(x => x.LeaseToken).HasMaxLength(PluginPolicy.LeaseTokenLength);
            d.Property(x => x.Reason).HasMaxLength(PluginPolicy.MaxReasonLength);
            d.Property(x => x.ReplayOfDeliveryRef).HasMaxLength(PluginPolicy.DeliveryRefLength);
            d.HasIndex(x => x.DeliveryRef).IsUnique();
            d.HasIndex(x => new { x.PluginId, x.Status, x.Id });
            d.HasIndex(x => new { x.Status, x.AvailableAt });
            d.HasIndex(x => x.CompletedAt);
        });
    }
}
