# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

How each feature behaves, its API fields and its error codes are in
[feature reference](https://docs.openres.to/guides/features/).

## [Unreleased]

### Added

- A day can be split into named service periods, such as Lunch and Dinner, each with its own open, close and last booking time. Guests are only offered times inside them. The booking tabs, time filter, hours table and staff timetable follow the names. Set them under Opening Hours in a location's settings, with `periods` on `openHours` in the API, or with `openresto locations hours set`. Locations without periods work as before. ([#667](https://github.com/karanshukla/openresto/issues/667), [#518](https://github.com/karanshukla/openresto/issues/518))
- The admin works on a phone. Below 600px wide a bottom bar replaces the sidebar, with **Overview**, **Bookings**, **Tonight**, **Waitlist** and **More** (notifications, language, theme and log out). Bookings lists one day at a time in place of the timetable. The "Screen too small" page is gone; locations and settings pages still open from a link.
- Optional human check on guest bookings, for restaurants that receive spam or fake bookings. Turn it on in the **Protection** tab under **Settings → Brand**; it is off by default. It uses Cap, a proof-of-work CAPTCHA that runs on your own server. **Native apps older than 3.0.0 can't book while it is on**, so publish a new build and raise the minimum app version first. API clients that create public bookings need a `capToken`. ([#700](https://github.com/karanshukla/openresto/pull/700))

### Changed

- Pausing and extending bookings take one press each, on **Overview** (a row per location), **Tonight** and **Locations**, with an undo in place of the dialogs. Pause for 1 hour or the rest of today, add an hour to a running pause, resume, or extend by 30 minutes or 1 hour. Failures are shown next to the buttons. The Restaurant Status tile is gone, because each row shows its own pause. The card on Overview collapses, stays that way on the next visit, and still names any paused location.
- Extending a location or a booking says which tables now run into their next booking, and how many bookings were at the 24-hour limit and left alone. `POST /api/admin/restaurants/{id}/extend` returns `overruns` and `skippedCount`, `POST /api/admin/bookings/{id}/extend` returns `nextBookingAt`, and `POST /api/admin/restaurants/{id}/extend/undo` takes an extension back.
- The admin **Overview** leads with today's numbers and bookings, with New Booking in the header. Arrivals per slot sits above the weekly chart, beside today's bookings, and a new card shows bookings and guests for each of the next 5 days (`upcomingDays` in `GET /api/admin/overview`). Pressing a day opens it in Bookings. The weekly chart is smaller and labels its bars by weekday instead of `T-6` to `T-1`. The View All Bookings and Manage Settings buttons are gone; both are in the sidebar.
- The admin **Locations** page splits a location's settings into four tabs, **Details**, **Hours**, **Bookings** and **Tables**, instead of one long page. The timezone is now under Hours and table assignment under Tables. Links can open a tab with `?tab=hours`.
- The admin **Brand** page has three tabs, **Look**, **Page content** and **Contact**, with the live preview beside all of them. **API & Plugins** has two, **API keys** and **Plugins**, and lists installed plugins above the catalog. "Install plugin" is now "Add custom plugin". These tabs look like the view switch on **Bookings**.
- In the admin **Bookings** list, the status filter (Active, Past, No-shows, Cancelled) sits on the same row as the view switch instead of below it.
- A booking can't be extended past 24 hours in total; `POST /api/admin/bookings/{id}/extend` returns 400 `booking.too_long`. Extending a whole location skips the bookings that would go over and extends the rest. ([#670](https://github.com/karanshukla/openresto/issues/670))
- The admin **Activity** page groups entries by day and folds repeated sign-ins by one person into a single row that opens to each of them. Rows show **Refused** or **Failed** when a request did not go through, instead of an HTTP code on every row; the code is in the expanded detail.
- Confirmations when a party is bigger than its table, and when charging, waiving or refunding a payment, use an in-app dialog instead of the browser's own prompt. ([#648](https://github.com/karanshukla/openresto/issues/648))
- The light/dark switch on the web is now a choice of **System**, **Light** or **Dark**, in the admin sidebar, the phone **More** page and the guest menu's **Appearance**. The switch could not go back to following the system.
- Each store readiness check on the admin **Native app** page shows one line saying what was found. The steps to fix it or set it up open from a button on the row.
- `PUT /api/restaurants/{id}` leaves a setting alone when the request omits it or sends `null`. The address, `maxTableOversizeSeats`, `maxCoversPerSlot` and the four online booking limits used to be cleared. **API clients that cleared one by sending `null`** now need `address: ""`, or `clearMaxTableOversizeSeats`, `clearMaxCoversPerSlot`, `clearMaxBookingDaysAhead`, `clearMinBookingNoticeMinutes`, `clearMinOnlinePartySize` or `clearMaxOnlinePartySize` set to `true`. ([#657](https://github.com/karanshukla/openresto/issues/657))

### Fixed

- Extending a whole location now sends `booking.updated` to plugins and webhooks for every booking it extends, as extending one booking already did.
- **Total Covers** on the admin Overview counted future bookings as guests already served. It is replaced by **Guests Today**. **Today's Bookings** no longer calls its booking count "covers", and shows how many are still to come.
- An open page follows the system when it switches between light and dark, instead of waiting for a reload. Form controls and other parts drawn by the browser now match the theme.
- Updating a location with a blank or invalid `openTime` or `closeTime`, or a blank `timezone`, returns 400. They used to be saved as sent. ([#657](https://github.com/karanshukla/openresto/issues/657))

## [2.9.0] - 2026-12-21

### Added

- Outbound Webhook (`outbound-webhook`) listed in the built-in plugin catalog alongside Receipt Printer and POS Sync, and `cancelledAt` (UTC) added to booking webhook/plugin event payloads. ([#459](https://github.com/karanshukla/openresto/issues/459))
- POS Sync plugin (`plugins/pos-sync`): a pull agent that marks bookings Seated when a check opens on their table in Square or Toast and Finished when it is paid. Read-only on the POS. Listed in the built-in plugin catalog and, like every plugin, installs disabled. ([#459](https://github.com/karanshukla/openresto/issues/459))
- Optional card holds and deposits through your own Stripe account, set per location: a no-show fee per guest plus an optional flat amount, a cancellation cutoff, and charge, waive or refund from the booking. Off until `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` are set. ([#516](https://github.com/karanshukla/openresto/issues/516))
- Staff can set a booking's length when creating or editing it in the admin, and API clients can send `durationMinutes` (1 to 1440). Lengthening one this way into the next booking on its table is refused. ([#660](https://github.com/karanshukla/openresto/pull/660))

### Changed

- Extending a booking or a location takes 1 to 1440 minutes. 0 or a negative value used to be accepted and shortened the sitting, sometimes to an end before its start; it now returns 400. The admin app only ever sends 30, 60 or 90, so only API and CLI scripts are affected. ([#654](https://github.com/karanshukla/openresto/pull/654))
- Restoring a cancelled booking whose table or table group has been booked again is refused with 409 `booking.table_conflict`. ([#646](https://github.com/karanshukla/openresto/pull/646))
- The default brand uses warm neutrals to match the landing page. A location with its own brand colour keeps the cool greys. ([#609](https://github.com/karanshukla/openresto/pull/609), [#642](https://github.com/karanshukla/openresto/pull/642))

### Removed

- The `SMTP_*` variables in the release `docker-compose.yml` and the `EmailSettings__*` keys in `.env.example`. They never had an effect: SMTP is configured only in **Settings → Email**. Remove them from your `.env` if you set them.

### Fixed

- Staff bookings can no longer double-book a table: admin create now sees a table its table group has booked, and editing a group booking onto one table releases the group. ([#646](https://github.com/karanshukla/openresto/pull/646))
- The admin new-booking and edit forms read and save times in the location's timezone, not the browser's, so an admin in another zone no longer saves a booking at the wrong hour. Bookings saved that way before keep their stored time. ([#655](https://github.com/karanshukla/openresto/pull/655))

### Security

- After 5 wrong passwords in a row, an admin account refuses sign-in for 1 minute, doubling with each further wrong password up to 15 minutes. The lock answers like a wrong password, so it doesn't reveal which emails have accounts. `scripts/reset-admin.sh` and a security-question reset both lift it.

## [2.8.1] - 2026-12-20

### Security

- A guest booking request could set the new booking's database id. One crafted request could stop the location's availability, the admin bookings list and new bookings from loading until the database was repaired by hand. The server now always assigns the id. ([GHSA-w28w-xrrp-ch74](https://github.com/karanshukla/openresto/security/advisories/GHSA-w28w-xrrp-ch74))

## [2.8.0] - 2026-12-02

### Added

- Dutch (`nl`), covering the guest pages, the admin and the reservation emails. Thanks to Jmschuitmaker-YAK for contributing it. ([#572](https://github.com/karanshukla/openresto/pull/572), [#573](https://github.com/karanshukla/openresto/pull/573))

### Changed

- The booking form has one time picker: the **All** tab is now **Other** and holds the time dropdown, and the separate time field is gone. ([#577](https://github.com/karanshukla/openresto/issues/577))
- Online bookings and holds must start on the location's booking slot interval, counted from the start of the service. An off-interval time is refused with `booking.off_slot_interval`. Staff bookings are exempt. ([#577](https://github.com/karanshukla/openresto/issues/577))
- Sheets and dialogs dim the page behind them, and mobile sheets have a shadow and a border. ([#586](https://github.com/karanshukla/openresto/pull/586), [#589](https://github.com/karanshukla/openresto/pull/589))
- The website loads faster: it downloads only the visitor's language and much less JavaScript and font data, and the home page no longer jumps when highlights arrive. ([#574](https://github.com/karanshukla/openresto/pull/574), [#575](https://github.com/karanshukla/openresto/pull/575), [#576](https://github.com/karanshukla/openresto/pull/576))
- The nginx images moved to nginx 1.31.10, and dependencies were updated.

### Fixed

- After the day's last slot has passed, the booking form suggests the next date and time the location takes bookings. ([#569](https://github.com/karanshukla/openresto/pull/569))
- The admin New Booking dialog starts on the selected location instead of the first one. ([#578](https://github.com/karanshukla/openresto/issues/578))

### Security

- Two simultaneous online bookings can no longer both take the last table or the last covers of a slot, and a booking without a hold is refused outside opening hours. ([#565](https://github.com/karanshukla/openresto/pull/565))
- Deactivating an account revokes its sessions, and sign-in response time no longer reveals whether an email address has an account. ([#565](https://github.com/karanshukla/openresto/pull/565))
- Changing the SMTP host, port or username, or turning SSL off, requires entering the SMTP password again. ([#565](https://github.com/karanshukla/openresto/pull/565))
- An API key without `guests:read` is now refused when it searches by guest email or free text; the filter used to be ignored. ([#565](https://github.com/karanshukla/openresto/pull/565))
- Further hardening of the outbound well-known check, email templates, brand text links, the native app setup command and the admin reset script. ([#565](https://github.com/karanshukla/openresto/pull/565))
- The nginx content security policy no longer allows `unsafe-eval` or inline scripts beyond one pinned by hash. If you build `nginx/` or `nginx-vps/` yourself, rebuild them with this release. ([#566](https://github.com/karanshukla/openresto/issues/566))

## [2.7.1] - 2026-11-20

### Security

- The nginx images are pinned to nginx 1.31.9, which fixes the nginx2root remote code execution CVEs (CVE-2026-123007, CVE-2026-123633, CVE-2026-121810, CVE-2026-123634, CVE-2026-113425). They previously built from an unpinned `nginx:alpine`, so the version depended on the build host's cache. The shipped configs don't enable the affected features, but a proxy with `http2` added to a `listen` line was exploitable. If you build `nginx/` or `nginx-vps/` yourself, rebuild them. ([#563](https://github.com/karanshukla/openresto/issues/563))

### Changed

- The frontend moved to Expo SDK 58 (React Native 0.88, React 19.3), and the CLI now builds on TypeScript 7. Backend and npm dependencies updated to their latest releases.

## [2.7.0] - 2026-11-14

### Added

- Guests who pick a section can keep **Any table** and have the best free table in that section assigned to them, instead of having to choose one. ([#174](https://github.com/karanshukla/openresto/issues/174))
- A location can let guests choose only a section, never a table, in **Booking Settings → Tables & references → Guests choose**. The booking form then shows no table list, and a hold or booking that names a table is declined. Staff bookings and the waitlist are unaffected. ([#174](https://github.com/karanshukla/openresto/issues/174))
- Walk-in locations on the front page now have a **Join waitlist** button on their card, shown while the location is open. It opens that location's waitlist with the card's party size. ([#529](https://github.com/karanshukla/openresto/pull/529))

### Changed

- **Tonight** seats a waitlist party from its own card. Each party has one seating button that names the table: **Seat at D2** when one table fits, or **Choose table** with the fitting tables listed under the party, smallest first. Arrivals get the same list. The floor's **Seat here** tiles still work, and picking a table no longer switches tabs on a portrait tablet. ([#531](https://github.com/karanshukla/openresto/pull/531))
- Backend dependencies moved to MailKit 5, Magick.NET 15 and Microsoft.Extensions 11; npm dependencies updated to their latest releases within Expo SDK 57.

### Fixed

- A location open all day (`00:00–00:00`) no longer shows as Closed on its front page card, and overnight hours show the right open state. ([#529](https://github.com/karanshukla/openresto/pull/529))

## [2.6.0] - 2026-11-07

Hey everyone, just a small update here to add a bit more customisation options to each location's behaviour. There's also a new embeddable widget making it easier to integrate your booking site into your other websites! Enjoy!

### Added

- A booking widget for the restaurant's own website: one line of HTML puts the booking form on another site, sized to fit, and shows the booking reference when it's done. An Owner chooses which sites may show it in **Settings → Website widget**; every other page still refuses to be framed. ([#513](https://github.com/karanshukla/openresto/issues/513))
- **Tonight**, a host view for a tablet at the door: every table as a tile showing whether it's free, booked soon, seated (with minutes left) or overdue, tonight's arrivals grouped as late, due now and next hour, and the walk-in waitlist, on one screen that refreshes itself. Choose a party, then tap **Seat here** on a table to seat them there; finishing a table, checking a party in and marking a no-show are one press each, with an undo. ([#457](https://github.com/karanshukla/openresto/issues/457))
- A booking pause can run until the end of today's service instead of a set number of minutes, so "no more arrivals tonight" is one action rather than arithmetic. The pause response now says when it lifts. CLI: `locations pause --rest-of-today`. ([#520](https://github.com/karanshukla/openresto/issues/520))
- Date exceptions: a location can close on one date, run special hours on it with its own last booking time, or take walk-ins only that day, without touching the weekly schedule. Past dates are dropped on save, and bookings already taken on a date that is later closed, or outside its special hours, show up as schedule conflicts. CLI: `locations dates`. ([#521](https://github.com/karanshukla/openresto/issues/521))
- Online booking limits: how far ahead guests may book, the least notice they must give, and the smallest and largest party that may book online. Larger parties are asked to get in touch instead; staff bookings are never limited. CLI: `locations update`. ([#522](https://github.com/karanshukla/openresto/issues/522))

## [2.5.0] - 2026-10-27

### Added

- A location can set a last booking time, separate from its closing time, for the whole week or per day. Guests still see the real opening hours, but no slot after it is offered or accepted; a service that runs past midnight carries its cutoff with it. ([#505](https://github.com/karanshukla/openresto/issues/505))
- The restaurant can be emailed when a booking is made or cancelled, as a second toggle beside the guest confirmation in **Settings → Email**. The alert goes to the location's contact address, falling back to the brand's, and links to the booking in the admin. ([#504](https://github.com/karanshukla/openresto/issues/504))

### Fixed

- In Safari, pressing Space in the admin New Booking dialog's guest name or email field no longer closes the dialog and discards what was typed. ([#503](https://github.com/karanshukla/openresto/pull/503))

### Security

- Documentation site build dependencies updated to clear the `vite` and `postcss-selector-parser` advisories. ([#501](https://github.com/karanshukla/openresto/pull/501))

## [2.4.1] - 2026-10-14

### Changed

- The documentation site now matches the look of [get.openres.to](https://get.openres.to): the same warm palette, terracotta accent, Inter type and brand mark, in light and dark.

### Fixed

- Documentation: upgrading now says to download the new release's `docker-compose.yml`, since the file attached to a release is pinned to its version and `docker compose pull` alone kept the old one.
- Documentation: Wallet, push and reminder settings are given under the `.env` names the release compose file reads, the backup commands find the volumes whatever the compose project is called, and the admin reset script is downloaded where it can find `.env`.
- Documentation: confirmation email links, upload limits and rate limits are described as they are; the rate limits are fixed, not configurable.
- On a phone browser, scrolling back up inside the booking result sheet no longer drags the sheet down at the same time.
- On iOS, dragging the booking result sheet down no longer makes the booking inside it bounce under your finger.

### Security

- .NET runtime updated to 10.0.13, which fixes the `System.Security.Cryptography.Pkcs` advisories. Expo SDK 57 packages and other npm dependencies updated to their latest patch releases.

## [2.4.0] - 2026-10-03

### Added

- **Documentation site** at [docs.openres.to](https://docs.openres.to), built from `docs-site/` in this repository. It adds a self-hosting guide (install, configuration reference, HTTPS, email, push notifications, admin recovery, upgrading, troubleshooting) and renders the API reference from the committed OpenAPI contract. Setup guides cover VAPID keys, which URL setting does what, and a native app overview.

### Changed

- The feature reference, API guide, native app guide and backup guide moved from `docs/` into the documentation site. The API Keys screen's default guide link now points at the site.

### Security

- Sessions end on password change, password reset and sign-out, and the account behind a session is resolved on every request.
- The security question locks after repeated wrong answers.
- A booking can only take a table that belongs to the location being booked.
- A guest booking's email is validated and its free-text fields are capped.
- One client can only hold a limited number of tables at once.
- The docs site overrides `form-data` to 4.0.6, and the deploy's SSH action is pinned to a commit.

## [2.3.1] - 2026-10-01

### Changed

- The hold banner on the booking form now names the table that was auto-assigned to the guest.
- Frontend and CLI npm dependencies updated to clear open `npm audit` advisories, and the backend's Magick.NET and MailKit packages moved to their latest patch releases (#479).

### Fixed

- **Waitlist board.** A party that can be seated now no longer shows a quoted wait beside an enabled Seat button. It shows "Free now, skips #N", naming the party ahead that the free table was estimated for.

## [2.3.0] - 2026-09-24

### Added

- **Turn times by party size.** Larger parties can get longer sittings. Availability, holds, auto-assign and the waitlist all use the party's own length. Existing bookings keep the length they were booked with.
- **Booking status.** Mark bookings Arrived, Seated, Finished or No-show from the admin, with five minutes to undo. Finishing early or a no-show frees the table straight away. The bookings list gets a No-shows tab, and lookups show a guest's past no-shows.
- **Walk-in-only tables.** Keep a single table for the door without closing online booking for the whole location.
- **Cover pacing.** Cap how many guests can start in one booking slot. The dashboard shows today's arrivals per slot.
- **Walk-in waitlist.** Guests at a walk-in-only location can join a queue online and see their estimated wait. Staff run it from the new Waitlist page, and calling a party can send a push notification and an email.

### Changed

- Backend packages updated: ASP.NET Core and EF Core 10.0.12, MailKit 4.18.0, Magick.NET 14.17.1 (#449).

### Security

- Browser push addresses that resolve to a private or local network are now refused when the server connects, not just when they're saved.

## [2.2.0] - 2026-09-13

### Added

- On wide screens, the booking result on `/lookup` and `/booking-confirmation` stays in view while the page scrolls.

## [2.1.0] - 2026-09-11

### Added

- Sharing a booking now includes a link to it, on web and in the native app. Browsers without a share sheet copy the link instead.

## [2.0.1] - 2026-09-05

### Added

- The email settings page previews the booking confirmation guests will get. Also available as `GET /api/admin/email-settings/preview`.

### Fixed

- Admin push notifications only arrived for one location. A subscription now covers every location, and existing subscriptions are migrated.
- One browser with bad push keys stopped every other admin from getting notifications.

## [2.0.0] - 2026-09-03

Hey everyone,

This is a massive update for OpenResto. When I started this project a few months ago, I just wanted something that let restaurants take table bookings online. As I've built it, I've learned a lot about software and what people expect from a product, and this release is the result. The highlights are a native app that self-hosters can publish themselves, and translations into multiple languages.

With the native app, the CLI and the API, OpenResto is truly "open": the booking logic is the product, and any frontend can use it. The web frontend is still the priority for the admin.

I think I've fully realised the vision I had for it, and it will keep being maintained and improved. I hope you enjoy using it as much as I enjoyed building it!

### Breaking Changes

- **The CLI's `users create`, `users role` and `users reset-password` commands are removed**, and the server refuses those actions to any API key. Create accounts in the admin UI.
- **Guest endpoints that take a booking reference (lookup, cancel) are limited to 10 requests per minute per IP.** If many guests share one IP (an office, a hotel), raise the limit in your reverse proxy.
- **New booking references end in four digits** (`crispy-basil-thyme-0482`). Existing references still work.

### Added

- **Native guest app** that self-hosters can build and publish to the App Store and Play Store under their own accounts (#388). See [native app guide](https://docs.openres.to/guides/native-app/).
- **Booking reminders** by push notification, in the native app and in browsers (#419).
- **Apple Wallet and Google Wallet passes** for bookings (#420).
- **Settings → Native app page** that checks whether the server is ready for the app and shows which app versions are in use. You can also set a minimum app version.
- **Privacy policy URL** in brand settings, linked from the guest footer.
- **CLI:** `status`, `bookings extend`, `bookings email`, `locations extend` and `locations conflicts`.
- **CLI on npm:** `npm install -g openresto-cli`. The Docker image still ships.
- **Read-only `email` API key scope** to check whether mail is configured and delivering.
- **API Keys screen** now shows how to use a key, with a curl example and links to the CLI and [API guide](https://docs.openres.to/api/authentication/) (#409).

### Changed

- The native app uses the platform's own tab bar (#426).
- Party size in the native app is a stepper instead of a dropdown (#424).
- Booking and lookup forms let the phone autofill name and email (#427).
- The admin sidebar's booking search is removed. Press `/` to jump to the bookings list search.
- API key permissions are one None / Read / Write choice per resource.

### Removed

- Unused files in the repository root: `nginx.conf`, `docker-compose.dev.yml` and `DOCKER_README.md`.

### Security

- An API key can no longer create an admin login or take over an existing one.
- Booking references are now random enough that they can't be guessed.
- A failed cancellation no longer writes the guest's email to the log.
- The CLI no longer follows redirects, so it can't send its API key to another server.
- A made-up `X-API-Key` header no longer raises the caller's rate limit.
- A demo reset now deletes API keys created by visitors.

### Fixed

- The native app looks and behaves like an app rather than a shrunken website: correct dark mode, headers, status bar, shadows and layout on tablets.
- Language and theme can be changed from the native app's home screen.
- The service floor counted combinable tables twice, and some of its labels weren't translated.
- The new API key dialog could say "Copied" when nothing was copied.
- API keys without `guests:read` can email guests again.
- Sending email with no SMTP configured now returns a clear `email.not_configured` error.
- Layout and accessibility fixes for the scroll-to-top button and the API key dialog.

## [1.9.0] - 2026-08-27

Hi all! The headline this time is languages: OpenResto now speaks English, French, Spanish and German across the guest site and the admin. The admin timetable has also been rebuilt, and changing a location's hours now tells you which bookings no longer fit.

### Added

- **French, Spanish and German translations**, with a language switcher (#368, #374). Set the default language with `OPENRESTO_DEFAULT_LOCALE`.
- **Error messages from the server are translated** too (#375).
- **Schedule conflicts:** after narrowing a location's hours, the admin lists the upcoming bookings that no longer fit, and the dashboard shows the total (#359).
- Moving a booking pre-fills an email telling the guest about the change.
- Changing a location's timezone warns you if it has upcoming bookings (#362).

### Changed

- The admin timetable shows bookings at their real start and end times, including combined tables and bookings whose table was deleted (#334).
- Admin booking search matches name, email or reference, including partial matches (#358).
- The guest language picker is in the navbar menu (#387).
- Small layout improvements to the new-booking form and the location page.

### Fixed

- Editing a booking could double-book a table. The conflict check had never run.
- Late-night slots after midnight were offered and then refused (#363).
- Walk-in-only days were wrongly reported as schedule conflicts.
- The scroll-to-top button covered the footer's links (#352, #353).
- Bookings outside current opening hours disappeared from the timetable, and overnight hours broke it.
- Several smaller admin fixes: a stuck cancel button, the notifications filter toggle, opening a conflicting booking in place.

### Security

- Unexpected server errors no longer return internal details outside Development.
- Patched `image-size` denial-of-service advisories (GHSA-w3rx-r6r6-pgpr, GHSA-5p2g-fcmc-qvqq).

## [1.8.0] - 2026-08-17

Hey everyone! This is a meaty update: multiple admin accounts with Owner and Manager roles, an audit trail, and another frontend pass. Enjoy!

### Added

- **Multiple admin accounts** with Owner and Manager roles (#265). Owners can invite, promote, deactivate and reset other users. Your existing admin becomes the Owner when you upgrade.
- **Activity log** showing who did what in the admin, visible to Owners (#327). Entries are kept for a year by default and can't be deleted.
- **"Book now" button** on every location card (#328).
- **Location picker** inside the booking panel (#329).
- **Live preview** of the home page next to the brand settings.

### Changed

- Settings is split into Brand, Email, Users and Account pages (#322).
- Brand and location settings save automatically, with ten seconds to undo.
- The brand settings are split into five cards.
- Row actions in the admin are labelled buttons instead of bare icons.
- Archiving and deleting act on the location you have selected, and a location must be archived before it can be deleted (#335). Deleting is Owner-only.
- `/lookup` and `/booking-confirmation` are now the same screen (#337). Server errors no longer show as "No booking found".

### Fixed

- **Upgrading to the multi-user schema failed on existing installs.**
- Pausing bookings blocked every future date, not just the pause window (#326).
- Walk-in-only days could still be filled in and submitted (#320), and the date picker couldn't leave them.
- Dropdowns and the date picker now work fully with a keyboard and screen reader (#348, #350).
- Clearing the favicon never saved.
- Many smaller visual fixes to dropdowns, settings cards, notification rows and the email settings banner.

## [1.7.0] - 2026-08-12

This is a frontend-focused release. I wanted interfaces that feel familiar on both mobile and web, and I gave the code some love with a lot of refactoring and accessibility work.

Next up is accounts. The app is currently scoped to one admin, and it's now in good enough shape to think about restaurants with several locations, or one restaurant split into areas like upstairs, downstairs and patio.

Cheers!

### Added

- **Redesigned Locations page** for comparing locations: one filter bar for party size, date and time, smaller cards, and booking in a side panel or bottom sheet (#302, #307, #308).
- **Accessibility pass:** every button and control now has a name and role for screen readers (#303, #305, #306, #314).

### Changed

- The home page behaves more like an app: loading placeholders, a swipeable highlights row, and press feedback.
- Smoother page and panel transitions.
- The scroll-to-top button appears on every screen size.
- Release tooling now checks that every version number matches the tag.

### Fixed

- The booking form used the desktop two-column layout on phone browsers.
- Dark mode flashed white between pages.
- Layout fixes for the Locations filter bar on narrow screens.
- Dragging the booking sheet down could reload the page.
- A startup database check threw a SQL error.
- VPS deploys could run out of disk space and briefly return 502s.

### Security

- ASP.NET Core and EF Core 10.0.11, patching `Microsoft.OpenApi` (GHSA-v5pm-xwqc-g5wc) and `SQLitePCLRaw.lib.e_sqlite3` (GHSA-2m69-gcr7-jv3q).
- `nanoid` pinned to `^3.3.17` (GHSA-2v37-7h3g-55p8).

## [1.6.1] - 2026-08-09

### Added

- **Numeric booking references** (#179). A location can give out digit-only references (`48273910`) instead of words.

### Fixed

- Numeric references broke the booking confirmation page.
- Confirmation screen options didn't apply on native.
- Uploaded demo images were wiped by the demo reset.

## [1.6.0] - 2026-08-07

Hello! The headline of this release is **combinable table groups**: mark tables that can be pushed together (tables 8 and 9 become one 6-top), and availability, auto-assign, holds and the booking form all understand them. Combinable tables can still be booked on their own; they're just filled last.

Also in here: per-location contact info, safer deletes, and a refreshed table and section settings screen.

### Added

- **Combinable table groups** (#271, #272, #273, #274).
- **Contact phone and email per location**, with brand-wide defaults (#262).
- **Delete confirmations** for tables and sections that show how many upcoming bookings are affected (#270).
- Seat counts are dropdowns limited to 1–50.

### Changed

- Redesigned table and section settings.
- Dependency security patch for `brace-expansion` (GHSA-rgw5-rvv9-x895).

### Fixed

- **Combined tables could be double-booked.**
- Combinable tables were only bookable as a group (#242).
- Deleting or shrinking a table in a group left the group advertising seats it didn't have (#242).
- Group bookings showed no table to the guest, and groups ignored the selected section.
- Dropdown options couldn't be clicked on web.
- Clearing a location's description or menu link didn't save.

## [1.5.0] - 2026-07-30

Hello! This release includes an Expo upgrade, routine updates and a couple of new features.

### Added

- Bookings are blocked when the party is larger than any table, with a prompt to contact the restaurant (#261). Single-location sites open the location automatically.
- Server-side validation for social links, highlights and menu URLs (#264).

### Fixed

- Booking times defaulted to midnight (#257).
- The pre-commit linter touched unrelated files (#260).

### Changed

- Expo SDK 57 (#267).
- Dependency security and routine updates (#259, #266).

## [1.4.1] - 2026-07-26

Hello! No major changes today. I'm upgrading from Node 20 to Node 24, which is now LTS.

As always, let me know if there are any features you'd like to see!

- Node 24 (#252).
- Dependency security patches (#253, #254).

## [1.4.0] - 2026-07-20

Hello! This release reworks the booking pages. As always, let me know if you run into any issues!

### Added

- **Redesigned navigation** (#196, #205, #211, #240). One Locations page for browsing and booking, full weekly hours, and a menu with theme and help.
- **"Any section"** is the default in the booking form, and the server picks the table (#243, #248).
- **Booking start interval** of 15, 30 or 60 minutes, separate from booking length (#245, #247).
- **Maximum table oversize** so small parties don't get large tables (#244, #249).
- **Menu PDF upload** (#246, #250).

### Fixed

- Admin pages clashed with the new `/locations` page. Admin routes now live under `/admin`.
- Locations card and overflow menu polish (#241).

## [1.3.1] - 2026-07-17

- Admin bookings page styling and column widths.
- The location description now shows on the booking page.

## [1.3.0] - 2026-07-16

Hello again! This release adds home page customisation, dashboard polish, and a large internal refactor that shouldn't change anything you see.

### Added

- **Home page customisation** (#183, #184, #185, #187): subtitle, location description with links, clickable highlight cards, and hero image fit.
- Sortable admin bookings list (#208).
- Occupancy chart improvements (#180).
- A dropdown time picker on web.

### Fixed

- The UI shows why a table hold was refused (#213).
- The timezone hint is hidden when it matches your own (#181).
- Occupancy chart and footer layout fixes (#223, #224, #225, #226).
- ASP.NET Core and EF Core 10.0.10.

## [1.2.1] - 2026-07-06

- Fixed dates showing incorrectly on the home page.
- Added a native calendar view with closed days blocked out.
- Fixed the new Lucide icons.

## [1.2.0] - 2026-07-03

This one's mostly driven by your feedback. Thanks for all the issues and comments since 1.1.0! Please open an issue if anything looks off after upgrading.

### Added

- **Opening hours per day of the week** (#175).
- **Walk-in-only locations**, or walk-in-only days (#176).
- **Booking length per location** instead of a fixed hour (#135, #177).
- Admins can change their own email (#172).
- **Footer with social links**, which is also where the Admin link now lives (#186, #182).
- Keyboard shortcuts (#140) and haptic feedback on mobile (#147).
- Five more favicon icons (#188).
- Caching headers in nginx.

### Fixed

- Guests could cancel or book bookings in the past (#159, #160).
- The admin dashboard didn't refresh after actions (#93).
- Calendar links ignored the booking length (#192).
- Confirmation email formatting.
- nginx ports are bound to `127.0.0.1`.

## [1.1.1] - 2026-06-29

- Fixed the admin email not being set from environment variables in Docker.
- Fixed the release job's handling of the `v` prefix.

## [1.1.0] - 2026-06-22

Hello! Thanks for reading, and for the 50 stars on GitHub! This release builds on 1.0.0 with feedback-driven polish and some cleanup. Let me know if you run into any issues.

### Added

- **Booking controls:** pause new bookings or extend active ones by an hour.
- Redesigned Location Manager.
- Restaurant photo and a shared template in emails.
- "Opens in Xh Ym" on closed restaurants.
- Configurable website URL for links in emails.

### Fixed

- Bookings with no end time counted as active forever.
- The email's "Manage your booking" link opens the booking directly.
- Header images in emails used relative URLs.
- HSTS enabled in the production nginx config.
- Faster arm64 Docker builds.

## [1.0.0] - 2026-06-17

### Added

- Multi-restaurant booking with no guest accounts. Guests use a booking reference.
- Admin dashboard for bookings, tables, sections, pausing and branding.
- Five-minute table holds during checkout.
- Timezone-aware availability.
- Lunch, Dinner and Off-Peak slot labels.
- White-label branding with dynamic PWA icons.
- Optional email (SMTP) and push notifications (VAPID).
- Permanent booking deletion for GDPR.
- Multi-arch Docker images on GHCR and a pinned `docker-compose.yml` per release.
- Automatic database migrations on startup. See [backup and restore guide](https://docs.openres.to/self-hosting/backup-restore/).

[1.0.0]: https://github.com/karanshukla/openresto/releases/tag/v1.0.0
[1.1.0]: https://github.com/karanshukla/openresto/releases/tag/v1.1.0
[1.1.1]: https://github.com/karanshukla/openresto/releases/tag/v1.1.1
[1.2.0]: https://github.com/karanshukla/openresto/releases/tag/v1.2.0
[1.2.1]: https://github.com/karanshukla/openresto/releases/tag/v1.2.1
[1.3.0]: https://github.com/karanshukla/openresto/releases/tag/v1.3.0
[1.3.1]: https://github.com/karanshukla/openresto/releases/tag/v1.3.1
[1.4.0]: https://github.com/karanshukla/openresto/releases/tag/v1.4.0
[1.4.1]: https://github.com/karanshukla/openresto/releases/tag/v1.4.1
[1.5.0]: https://github.com/karanshukla/openresto/releases/tag/v1.5.0
[1.6.0]: https://github.com/karanshukla/openresto/releases/tag/v1.6.0
[1.6.1]: https://github.com/karanshukla/openresto/releases/tag/v1.6.1
[1.7.0]: https://github.com/karanshukla/openresto/releases/tag/v1.7.0
[1.8.0]: https://github.com/karanshukla/openresto/releases/tag/v1.8.0
[1.9.0]: https://github.com/karanshukla/openresto/releases/tag/v1.9.0
[2.0.0]: https://github.com/karanshukla/openresto/releases/tag/v2.0.0
[2.0.1]: https://github.com/karanshukla/openresto/releases/tag/v2.0.1
[2.1.0]: https://github.com/karanshukla/openresto/releases/tag/v2.1.0
[2.2.0]: https://github.com/karanshukla/openresto/releases/tag/v2.2.0
[2.3.0]: https://github.com/karanshukla/openresto/releases/tag/v2.3.0
[2.3.1]: https://github.com/karanshukla/openresto/releases/tag/v2.3.1
[Unreleased]: https://github.com/karanshukla/openresto/compare/v2.7.0...HEAD
[2.7.0]: https://github.com/karanshukla/openresto/compare/v2.6.0...v2.7.0
[2.6.0]: https://github.com/karanshukla/openresto/compare/v2.5.0...v2.6.0
[2.5.0]: https://github.com/karanshukla/openresto/compare/v2.4.1...v2.5.0
[2.4.1]: https://github.com/karanshukla/openresto/compare/v2.4.0...v2.4.1
[2.4.0]: https://github.com/karanshukla/openresto/compare/v2.3.1...v2.4.0
