using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace OpenRestoApi.Migrations
{
    /// <inheritdoc />
    public partial class AddPluginManifestMetadata : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "ManifestId",
                table: "Plugins",
                type: "TEXT",
                maxLength: 64,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ManifestJson",
                table: "Plugins",
                type: "TEXT",
                maxLength: 16384,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ManifestVersion",
                table: "Plugins",
                type: "TEXT",
                maxLength: 32,
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Plugins_ManifestId",
                table: "Plugins",
                column: "ManifestId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Plugins_ManifestId",
                table: "Plugins");

            migrationBuilder.DropColumn(
                name: "ManifestId",
                table: "Plugins");

            migrationBuilder.DropColumn(
                name: "ManifestJson",
                table: "Plugins");

            migrationBuilder.DropColumn(
                name: "ManifestVersion",
                table: "Plugins");
        }
    }
}
