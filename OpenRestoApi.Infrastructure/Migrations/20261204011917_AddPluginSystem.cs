using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace OpenRestoApi.Migrations
{
    /// <inheritdoc />
    public partial class AddPluginSystem : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "IsPluginManaged",
                table: "AdminApiKeys",
                type: "INTEGER",
                nullable: false,
                defaultValue: false);

            migrationBuilder.CreateTable(
                name: "Plugins",
                columns: table => new
                {
                    Id = table.Column<int>(type: "INTEGER", nullable: false)
                        .Annotation("Sqlite:Autoincrement", true),
                    Name = table.Column<string>(type: "TEXT", maxLength: 100, nullable: false),
                    Slug = table.Column<string>(type: "TEXT", maxLength: 64, nullable: false),
                    Description = table.Column<string>(type: "TEXT", maxLength: 500, nullable: true),
                    Transport = table.Column<string>(type: "TEXT", maxLength: 16, nullable: false),
                    RestaurantId = table.Column<int>(type: "INTEGER", nullable: true),
                    EventsJson = table.Column<string>(type: "TEXT", maxLength: 2000, nullable: false),
                    WebhookUrl = table.Column<string>(type: "TEXT", maxLength: 2048, nullable: true),
                    EncryptedWebhookSecret = table.Column<string>(type: "TEXT", maxLength: 2000, nullable: true),
                    ConfigJson = table.Column<string>(type: "TEXT", maxLength: 8000, nullable: true),
                    ApiKeyId = table.Column<int>(type: "INTEGER", nullable: true),
                    Enabled = table.Column<bool>(type: "INTEGER", nullable: false),
                    ConsecutiveFailures = table.Column<int>(type: "INTEGER", nullable: false),
                    AutoPausedAt = table.Column<DateTime>(type: "TEXT", nullable: true),
                    LastSeenAt = table.Column<DateTime>(type: "TEXT", nullable: true),
                    CreatedAt = table.Column<DateTime>(type: "TEXT", nullable: false),
                    UpdatedAt = table.Column<DateTime>(type: "TEXT", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_Plugins", x => x.Id);
                    table.ForeignKey(
                        name: "FK_Plugins_AdminApiKeys_ApiKeyId",
                        column: x => x.ApiKeyId,
                        principalTable: "AdminApiKeys",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.SetNull);
                    table.ForeignKey(
                        name: "FK_Plugins_Restaurants_RestaurantId",
                        column: x => x.RestaurantId,
                        principalTable: "Restaurants",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "PluginDeliveries",
                columns: table => new
                {
                    Id = table.Column<long>(type: "INTEGER", nullable: false)
                        .Annotation("Sqlite:Autoincrement", true),
                    DeliveryRef = table.Column<string>(type: "TEXT", maxLength: 32, nullable: false),
                    PluginId = table.Column<int>(type: "INTEGER", nullable: false),
                    RestaurantId = table.Column<int>(type: "INTEGER", nullable: true),
                    EventType = table.Column<string>(type: "TEXT", maxLength: 64, nullable: false),
                    TargetType = table.Column<string>(type: "TEXT", maxLength: 32, nullable: true),
                    TargetId = table.Column<string>(type: "TEXT", maxLength: 64, nullable: true),
                    TargetRef = table.Column<string>(type: "TEXT", maxLength: 100, nullable: true),
                    PayloadJson = table.Column<string>(type: "TEXT", maxLength: 16384, nullable: false),
                    Status = table.Column<string>(type: "TEXT", maxLength: 16, nullable: false),
                    LeaseToken = table.Column<string>(type: "TEXT", maxLength: 64, nullable: true),
                    LeaseExpiresAt = table.Column<DateTime>(type: "TEXT", nullable: true),
                    Attempts = table.Column<int>(type: "INTEGER", nullable: false),
                    Reason = table.Column<string>(type: "TEXT", maxLength: 64, nullable: true),
                    ReplayOfDeliveryRef = table.Column<string>(type: "TEXT", maxLength: 32, nullable: true),
                    CreatedAt = table.Column<DateTime>(type: "TEXT", nullable: false),
                    AvailableAt = table.Column<DateTime>(type: "TEXT", nullable: false),
                    CompletedAt = table.Column<DateTime>(type: "TEXT", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_PluginDeliveries", x => x.Id);
                    table.ForeignKey(
                        name: "FK_PluginDeliveries_Plugins_PluginId",
                        column: x => x.PluginId,
                        principalTable: "Plugins",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_PluginDeliveries_CompletedAt",
                table: "PluginDeliveries",
                column: "CompletedAt");

            migrationBuilder.CreateIndex(
                name: "IX_PluginDeliveries_DeliveryRef",
                table: "PluginDeliveries",
                column: "DeliveryRef",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_PluginDeliveries_PluginId_Status_Id",
                table: "PluginDeliveries",
                columns: new[] { "PluginId", "Status", "Id" });

            migrationBuilder.CreateIndex(
                name: "IX_PluginDeliveries_Status_AvailableAt",
                table: "PluginDeliveries",
                columns: new[] { "Status", "AvailableAt" });

            migrationBuilder.CreateIndex(
                name: "IX_Plugins_ApiKeyId",
                table: "Plugins",
                column: "ApiKeyId",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Plugins_Enabled_RestaurantId",
                table: "Plugins",
                columns: new[] { "Enabled", "RestaurantId" });

            migrationBuilder.CreateIndex(
                name: "IX_Plugins_RestaurantId",
                table: "Plugins",
                column: "RestaurantId");

            migrationBuilder.CreateIndex(
                name: "IX_Plugins_Slug",
                table: "Plugins",
                column: "Slug",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "PluginDeliveries");

            migrationBuilder.DropTable(
                name: "Plugins");

            migrationBuilder.DropColumn(
                name: "IsPluginManaged",
                table: "AdminApiKeys");
        }
    }
}
