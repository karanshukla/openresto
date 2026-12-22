# Database and migrations

- Migrations live in Infrastructure. With the dev server running, from `OpenRestoApi/`:
  `dotnet ef migrations add <Name> --project ../OpenRestoApi.Infrastructure --no-build`. If `obj/` is
  stale the generated `Up()` is empty; write it by hand.
- **Migrations run against data.** SQLite refuses `ADD COLUMN` with a non-constant default once a table
  has rows, so it passes on a fresh install and breaks every upgrade. Add the column nullable, backfill,
  then rebuild the table (pattern: `AddMultiUserAccounts`). `migration-check.yml` seeds rows and diffs the
  fresh and upgrade schemas.
- If `dotnet ef migrations add` crashes with a Roslyn `TypeLoadException` after an EF upgrade, realign the
  `Microsoft.CodeAnalysis.*Workspaces*` pins in `OpenRestoApi.csproj` with what `obj/project.assets.json`
  resolves for `Microsoft.CodeAnalysis.CSharp`.
- The API migrates itself on startup.
