# CLAUDE.md

Frontend and native-app rules live in `openresto-frontend/CLAUDE.md`.

## Commands

```bash
npm run dev          # backend (dotnet watch, :8080) + frontend (expo, :8081) through concurrently
npm run dev:native   # the same stack, addressed so a phone running Expo Go can reach it
npm test             # the root dev scripts' own tests (node --test)

cd OpenRestoApi && dotnet watch run                                          # backend alone
dotnet test openresto.sln                                                    # from the root; `dotnet test` inside OpenRestoApi/ runs zero tests
dotnet test openresto.sln --filter "FullyQualifiedName~BookingServiceTests"
```

`dev:native` passes this machine's LAN address as `EXPO_PUBLIC_API_URL`, because `localhost` in
Expo Go is the phone. The address comes from `openresto-frontend/scripts/lib/expo-go.mjs`, shared
with `npm run native:go`; override with `OPENRESTO_DEV_HOST` / `OPENRESTO_API_PORT`.

Scripts in `scripts/` launch tooling by handing its JS entry to `process.execPath`, never through a
`node_modules/.bin` shim, which Windows cannot execute. The `root-scripts` CI job runs on Windows.

### E2E (Playwright)

```bash
docker compose -f docker-compose.yml -f docker-compose.e2e.yml up -d --build
npm run test:e2e --prefix openresto-frontend
```

The e2e override sets `ASPNETCORE_ENVIRONMENT=Testing`, which lifts the rate limits. Against plain
`docker compose up` (Development) the suite fails with 429s that look like selector bugs. To check
the environment, pass both `-f` flags to `exec` as well, or use `docker inspect`: under
podman-compose a bare `docker compose exec` re-injects `Development` and reports it for a container
that is really running `Testing`.

Every spec runs under Chromium and WebKit (`--project=webkit` narrows a run). Write admin auth state
through `saveAdminState`, never `storageState({ path })`: outside Development the cookie is Secure,
and WebKit won't send it to `http://localhost`. PRs run only `@smoke` specs; the rest run on pushes to
`main`. Tag a new spec `@smoke` only if a broken deploy could not ship without that path.

### Release (tag-triggered)

1. Add a `## [x.y.z] - YYYY-MM-DD` section to `CHANGELOG.md`.
2. Bump `version` in the root, `openresto-frontend` and `openresto-cli` `package.json`s and `<Version>`
   in `OpenRestoApi/OpenRestoApi.csproj`, then regenerate the lockfiles (never hand-edit them):
   ```bash
   npm install --package-lock-only && npm install --package-lock-only --prefix openresto-frontend && npm install --package-lock-only --prefix openresto-cli
   ```
3. `./scripts/check-release-version.sh vX.Y.Z` (the release workflow gates on it), then tag and push.

Any new feature makes it a minor bump; patch is for fixes only. The tag builds amd64 + arm64 images for
backend, frontend, nginx and the CLI to GHCR, publishes `openresto-cli` to npm, and creates a GitHub
Release from the CHANGELOG section with a version-pinned `docker-compose.yml`. `docker-compose.release.yml`
is the self-hoster template. Expo takes its version from `openresto-frontend/package.json`;
`app.json` carries no `version` key because `app.config.ts` would override it.

## Code comments

A comment is the last resort. Before writing prose:

1. **Extract**: logic a comment explains goes into a domain-named method (`Core/Application/Services`),
   arithmetic into named constants, a coercion explained twice into one helper.
2. **Name**: a block label (`// Step 2: …`) means the block wants to be a method. Name sentinels.
3. **Pin it with a test pair**: one test inside the rule's boundary and one outside, named after the
   rule. A single happy-path test doesn't fail when someone moves the limit.
4. **Pin cross-boundary rules with an integration or E2E spec.**
5. **Then prose**, for what tests can't hold: hidden constraints, upstream bugs, incident history,
   data-format docs, suppression justifications. State the constraint, not its history.

When a test replaced a comment, link it from the code: `@see [file.test.ts](../relative/path) — pins …`
in TS JSDoc, `/// <seealso>TestClass.Method</seealso>` in C#. Say which rule it pins.
`npm run check:doc-links` (CI) fails on broken links.

## Architecture

Nginx (`:5062`) routes `/api/*` to ASP.NET Core (`:8080`) and `/*` to Expo (`:8081`). Uploads are served
from the `media_data` volume at `/media/`.

### Backend layering

`OpenRestoApi` (web host, controllers, DI) → `OpenRestoApi.Infrastructure` (EF Core + SQLite, migrations,
holds, email, cookies, auth handlers) → `OpenRestoApi.Core` (services, interfaces, DTOs, Mapperly
mappers) → `OpenRestoApi.Domain` (entities and the pure rules they call). Each references only the one
below. Namespaces predate the split, so Domain's entities are in `OpenRestoApi.Core.Domain`.

- **`Domain` references nothing.** A helper that both reads an entity and validates a request is split:
  the pure reader in `Domain`, the half that throws `ValidationException` or speaks DTOs in
  `Application`. A `cref` from `Domain` to an `Application` type can't resolve; use `<c>`.
- **`Core` never references `Infrastructure` and has no ASP.NET dependency**, only the
  `Microsoft.Extensions.*` abstractions. IO goes behind an interface in `Core/Application/Interfaces`.
- An `internal` Infrastructure type registered in DI needs `[ExternalAccessAllowed]` beside its
  `[OnlyAccessibleBy]`, or CustomAccessibility fails the build with CACC001.

### Booking rules

The server enforces these; most are mirrored in `openresto-frontend/utils/` for display, so change both.
Online-only gates (last booking, limits, pacing, pause, walk-in, table choice) never apply to admin
create, the waitlist or `ScheduleConflictHelper`: staff can always record what happened.

- **Time**: every `DateTime` is UTC (EF converters enforce it). Convert with the restaurant's IANA
  `Timezone` only at display or availability time. `OpenDays` is comma-separated ISO days (1 = Monday).
- **Hours**: `OpenHoursJson` overrides `OpenTime`/`CloseTime` per day (`OpeningHours.GetHoursForDay`);
  `OpenDays` stays the open/closed toggle. A week of identical days collapses back to the plain fields.
- **Service periods**: a day's `periods` in `OpenHoursJson` split it into named services with gaps. `Open` and
  `Close` then span all of them, so ask `LocalPeriodsFor` or `IsServingAt` whether a moment is served, never
  the span. Setting any period keeps the week in the JSON, even when all seven days match.
- **Schedules are asked of a date**: `ServiceWindowHelper.ScheduleFor(restaurant, localDate)` resolves
  date exceptions (`DateExceptionsJson`: closed, special hours, walk-in-only) over the weekly hours. The
  `…OnWeekday` variants exist for the weekly editor only.
- **Last booking time is a cutoff on online booking, not on the hours.** Guests still see the real hours;
  slots past the cutoff are omitted. Online paths ask `IsAcceptingBookingsAt`; staff paths keep asking
  `IsOpenAt` because the kitchen is still open. The cutoff belongs to the service's opening day, so an
  after-midnight cutoff stays with the service that started before it.
- **Turn times**: every path that sets a _new_ sitting's length goes through
  `BookingDuration.For(restaurant, seats)`; anything about an _existing_ booking uses its stored
  `EndTime`. Holds store their own length, since two holds on one table can be for different parties.
- **Booking status is a second axis beside `IsCancelled`**, forward-only with a one-step undo inside
  `Booking.StatusUndoWindow`. Finishing or a no-show frees the table by shortening `EndTime` to now
  (old end in `OriginalEndTime`), which is why availability, holds and conflicts know nothing about
  status; keep it that way. The server returns `nextStatuses`/`undoStatus` so the client doesn't
  re-derive them. No-show history is counted at read time, never stored, so the GDPR purge covers it.
- **Walk-ins**: `WalkInOnly`/`WalkInDays` per location and `Table.WalkInOnly` per table, resolved by
  `WalkInPolicy`. Walk-in-only locations stay listed; online paths refuse or return no slots. A table
  group with a walk-in-only member is held back too. A waitlist entry stores its one push address on
  itself (no subscription table) and clears it on close or expiry.
- **Table groups**: a booking reserves `TableId` XOR `TableGroupId`. Members stay individually bookable
  (ordered after ungrouped tables, never hidden). Member/group mutual exclusion lives in
  `IBookingRepository.IsUnitBookedOnDateAsync` and `IHoldService.IsTableHeld`; a table-only conflict
  check misses group bookings because they store `TableId = null`. `CombinedSeats` must stay within
  (largest member, sum of members], so anything that deletes or resizes a member calls
  `RestaurantManagementService.ReconcileTableGroupsAsync`.
- **Auto-assign** runs whenever no table or group is named, within `SectionId` if one is sent. With
  `GuestsChooseTable` off, the server refuses a guest request that names one
  (`booking.table_choice_disabled`) before auto-assign writes its pick onto the request.
- **Cover pacing**: `CoverPacing` is the only implementation, used by availability and re-checked on
  create (409 `booking.pacing_full`). Off-grid times floor onto the slot grid anchored at opening. Holds
  don't reserve covers, so the loser of a race for the last seats gets the 409.
- **Pause** closes sittings that _start_ inside `BookingsPausedUntil`. Gate with `IsPausedFor(bookingUtc)`,
  per slot; `IsPaused()` is for badges. "Rest of today" is resolved server-side
  (`EndOfServiceToday`) and ends at closing time, not the last booking time, which would leave the
  cutoff slot open.
- **Online booking limits** (horizon, notice, party min/max) are nullable. `OnlineBookingLimits` answers,
  `BookingLimitsHelper.RejectionFor` words the refusals.
- **Location update** reads null or a missing field as unchanged. `""` clears a string; the caps and limits
  need their `Clear*` flag, because null is a real stored value ("no cap"). The frontend's
  `updateRestaurant` turns a caller's null into the flag.
- **Host view** (`/admin/tonight`) derives every tile from bookings on read (`FloorState.Read`); never
  store floor state. Offer "Seat here" only on `SeatableNow` candidates, since a tile free now may not be
  free for a whole sitting.
- **Contact info** resolves per field: a location's phone/email override the brand's
  (`ContactFields`). Social links are global only.
- **Holds** are an in-memory singleton (5 minutes, per-IP cap). That only works single-instance.

### Notifications and outbound requests

- **Admin push subscriptions are per browser**, keyed by `Endpoint`, never per location: an admin account
  isn't scoped to a restaurant. One subscription failing must never abort the send loop; only 410/404
  deletes a row.
- **Guest reminders** are keyed per (booking, device); which one is due is `ReminderSchedule.DueLead`.
- **Anything the server fetches on a caller's say-so is SSRF-guarded at every hop.** Push endpoints are
  validated before storage (`PushEndpointValidator`) and sent through `PublicOnlyConnector`; the native-app
  status probe composes its URL from the site's origin and refuses private hosts (`PublicAddress`,
  `WellKnownProbe`, no redirects). Keep these on the shared `PublicAddress` classifier.
- **Restaurant alert emails** run from the notification worker, never on the request, and never throw;
  a failed send is recorded as an `EmailFailure`.
- **Native client stats** are aggregate only (`X-OpenResto-Client`; no IP or device id), counted after the
  rate limiter and capped per flush and per platform, because the header is unauthenticated.
- **Wallet passes** are built on demand and never stored. Missing issuer credentials mean "not
  configured" (button hidden), not a 500. A cancelled booking gets 409.

### Web host and config

- **`/embed` is the only framable page.** Both nginx templates give it `embed-headers.conf` instead of
  `security-headers.conf`, so a header added to one belongs in the other. `EmbedOrigins` canonicalisation
  keeps header injection out of the CSP.
- Default locale and the outward links on the API Keys screen resolve on the backend from configuration
  or env (`BrandService`), because self-hosters run the prebuilt frontend image and can't rebuild it. The
  default API docs link points at `docs-site/src/content/docs/api/authentication.md`; moving that page
  breaks it.
- The OpenAPI spec is exposed only in Development.
- Image generation uses `Magick.NET-Q8-AnyCPU`. Never add SVG.NET: it needs `System.Drawing.Common`,
  which is Windows-only.

### Database and migrations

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

### Seed and demo data

- `scripts/demo_data.py` is the single source of truth; the shell scripts wrap it. Add a new column or
  feature to the dataset, or the demo silently stops showing it. A feature driven by data state needs the
  state seeded: two upcoming bookings deliberately break the schedule so the conflict panel has
  something to show. All other bookings obey the server's rules.
- `accounts` isn't part of `all`. It takes the admin password from env or `--settings-file`, never argv.
  It wipes `AdminApiKeys` explicitly because the generator runs with `foreign_keys=OFF`, so cascades don't
  fire and an orphaned key would land on the reseeded Owner.
- Demo images come from files on disk (`--media-dir`), never hardcoded paths. On the VPS,
  `data/media-snapshot/` is the source; everything else is wiped because the demo's admin password is
  public.

### Auth

- **Admins**: `AdminCredential` rows with role `Owner` or `Manager` (`UserRoles.cs`; `Admin` is honoured
  only for tokens from before multi-user). Gate through the named policies (`RequireAdmin`,
  `RequireOwner`), never raw role strings; the frontend uses `useCan` with `constants/roles.ts`.
- The user id is the identity; self-service always targets that row. JWTs carry `SessionVersion`, which a
  password change or sign-out raises, so an integration test that changes the seeded admin's password
  must mint a fresh client.
- Accounts are created only by `AdminBootstrap` (first run) and user management. `UserService` keeps one
  active Owner and stops you deactivating yourself or changing your own role.
- **Customers** have no auth: a `BookingRef`, or the encrypted recent-bookings cookie.
- **API keys** (`X-API-Key`; SHA-256 on purpose, see `ApiKeyCrypto`) resolve role and active status live.
  Every `RequireAdmin`/`RequireOwner` action carries exactly one of `[RequiresScope]`, `[NoApiKeyAccess]`
  or `[AllowAnyApiKey]` (`ApiKeyScopeCoverageTests`). Auth self-service, SMTP credentials, push and key
  management stay `[NoApiKeyAccess]`; there is no `email:write`, since a key that can rewrite SMTP can
  redirect all mail. Without `guests:read`, `BookingGuestVisibility` redacts customer fields; never
  re-derive that at a call site. The rate limiter partitions keyed requests per client IP, never per
  header value, because it runs before auth.

### Audit trail

- **Coverage is structural**: `AuditLogMiddleware` records every mutating request behind
  `RequireAdmin`/`RequireOwner`. A gate that names no policy is invisible to it (`AuditCoverageTests`).
- It stays outermost in `Program.cs`, above `UseExceptionHandler`, so it sees the status the caller got
  and the forwarded client IP. It writes in its own DI scope so it can't flush a half-finished mutation.
- No secrets or customer PII in entries: bookings by ref and id only, `Path` without its query string.
- No write or delete endpoint; rows leave only through retention.
- Services take `IAuditScope? audit = null` as the last constructor parameter.

### Deletion

- Deleting a table or section nulls the booking FKs (`ON DELETE SET NULL`), never deletes bookings.
- A restaurant must be archived before it can be deleted (server-enforced, Owner-only); archive is the
  undo. `/admin/locations` has one location selector: two let an admin edit one location and delete
  another.

### CLI and its OpenAPI contract

`openresto-cli/` (Node 24, `commander`) is versioned with the release and ships to npm and GHCR.

- npm publishes by trusted publishing (OIDC): no `NPM_TOKEN`, don't pass `--provenance`. npm pins the
  publisher to the workflow filename, so renaming `release.yml` stops publishing.
- It builds with TypeScript 7 through `@typescript/native`; a bare `npx tsc` there runs the 5.9 that
  `openapi-typescript` needs.
- No secret is ever accepted as argv (visible in `ps`).
- The committed contract must match the controllers. After any API-shape change:
  ```bash
  dotnet build
  cd tools/OpenApiExport && dotnet run --no-build -- ../../openresto-cli/openapi/v1.json
  cd ../../openresto-cli && npm run generate:types
  ```
  The `openapi-drift` job fails otherwise. Both generated files are in `.prettierignore` on purpose.
  CLI commands are hand-written; don't let generated operation names shape them.

### Docs site

`docs-site/` is Starlight, deployed to Cloudflare. Its API reference renders from
`openresto-cli/openapi/v1.json`. Self-hosting pages document the release compose's `.env` names
(`VAPID_PUBLIC_KEY`, …), not `.env.example`'s configuration names, so change the docs with the compose
files. Its theme mirrors the separate landing-page repo.

## Testing

- **Backend**: xUnit + Moq. Anything time-dependent takes `ISystemClock`; tests pass a fixed one
  (`OpenRestoApi.Tests/Holds/FakeClock.cs`). Coverage excludes migrations, listed in
  both `OpenRestoApi.Tests.csproj` and `OpenRestoApi.Tests/coverlet.runsettings`; keep them in sync.
- **Frontend**: see `openresto-frontend/CLAUDE.md`.
- **Date boundaries**: `date-boundary.yml` runs Jest and Playwright with the runner clock on a month end,
  so a test that expects "tomorrow" in the visible calendar must work on the 31st. Pin the runner's clock,
  never `page.clock`, or the browser and the server disagree about the date.
- Other CI: ZAP scan (ignored rules in `.github/.zap-rules.tsv`), `migration-check.yml`, `doc-links`,
  Route Manifest. Backup/restore: `docs-site/src/content/docs/self-hosting/backup-restore.md`.
