# openresto-frontend

Expo Router app: the guest site, the admin (web only) and the native guest app. Repo-wide rules,
including the booking rules this app mirrors in `utils/`, are in the root `CLAUDE.md`.

## Commands

```bash
npm run web                                  # Expo web on :8081
npm test                                     # Jest, iOS platform
npm run test:android                         # the same suite on the Android platform
npm test -- --testPathPattern=BookingForm    # one file
npm run test:e2e                             # Playwright (stack setup: E2E below)
npm run check                                # prettier + oxlint, what CI runs
npm run routes:check                         # diff built routes against routes.snapshot.txt
```

## Conventions

- **Nothing but routes under `app/`.** Expo Router makes every module there a route, and
  `_layout.styles.ts` would load as a layout and re-parent its siblings; tsc, Jest and lint all pass.
  Screen styles live in `styles/`, mirroring the route tree; component styles sit beside the component
  as `<Component>.styles.ts`; locale JSON lives in `locales/`. Routes are public URLs, so the Route
  Manifest job fails on any change; run `npm run routes:update` and commit the snapshot when one is
  intended.
- **API base** is `EXPO_PUBLIC_API_URL`, inlined at build time (`/api` in Docker). Native builds fall back
  to `extra.apiUrl` from `app.config.ts`. There is no runtime server picker on purpose.
- **i18n** is `i18next` + `react-i18next`, one namespace. Keys are `area.screenOrComponent.concept`
  under the six existing top-level segments, named for the concept, not the English text. Every locale
  file has `en.json`'s keys (parity test) and `t()` keys are type-checked. A new language needs
  `i18n/loaders.ts`, `constants/locales.ts` and the backend's `SupportedLocales.cs`. Switch language only
  through `LocaleContext`, which calls both `i18n.changeLanguage` and `setActiveLocale`; skipping the
  second leaves dates and numbers in the old language and still passes text-based tests. In Jest,
  `await i18n.loadLanguages("fr")` before reading a non-English bundle.
- **Brand PATCH**: null means unchanged and `""` means clear, so a card clears a field with `""`, never
  `undefined`. The settings preview reads `BrandDraftContext`; publish unsaved values through
  `useBrandDraftPublish`. Gate on `can()` only once auth status has left `"loading"`.
- **Editing an existing record autosaves** (`hooks/use-autosave.ts`); those forms have no Save button.
  The hook's baseline is its last committed payload, because the context doesn't refetch. `canSave` may
  only mirror real backend rules, and a withheld write shows its reason where `SaveStatus` sits. Pass
  `onRestore` to get undo.
- **Buttons**: every button is `components/common/Button` (`variant` is weight, `tone` is meaning),
  grouped in `ButtonRow`. Dismissing and destructive actions come first, the primary last, one filled
  button per cluster. A filled button creates or commits; a create is labelled "Add", not "Save". Admin
  actions use `size="md"` (44px). Row actions are `RowTextButton`; icon-only `IconButton` is for tight
  chrome and always has an `accessibilityLabel`.
- **Anything hanging off a trigger is `components/common/AnchoredPanel`.** The panel is the one focus
  target (`aria-activedescendant`; rows `tabIndex={-1}`), and its role matches its content: `listbox` of
  `option`s for values, `menu` for commands. Two anchored panels can't be live at once, so don't nest a
  `Select` in a menu (#387).
- **Scroll to an element** with `utils/scrollIntoView.ts`. On native it measures against the
  scroller's content view through a ref, never a `findNodeHandle` number (rejected by the New
  Architecture).
- **No `as any`** (oxlint). Use `as unknown as HTMLElement`; DOM-only props and the `listbox` role are
  typed in `utils/webProps.ts`.
- **Favicon and PWA**: replace the `<link rel="icon">` element rather than editing its `href` (Chrome
  ignores the edit). The manifest URL must stay same-origin http(s); a `blob:` URL breaks
  installability. Bump `CACHE_NAME` in `public/sw.js` whenever `public/manifest.json` changes. The
  document head is `app/+html.tsx`.

## Native guest app

The guest routes also build as an iOS/Android app that self-hosters publish themselves
(`docs-site/src/content/docs/guides/native-app.md`). CI only bundles the JS (`native-bundle`), which
catches a web-only import reaching the guest routes. Admin redirects to `/` off web.

- `npm run native:init` generates `native/` from an instance's brand. It is gitignored and uploaded
  through `.easignore`; a test keeps the two ignore files in step.
- **Platform splits are `.native.ts` files**, which keep native modules (`expo-sqlite`,
  `expo-notifications`) out of the web bundle; Jest maps the bare import to the web file. Storage, push
  registration and the hold-expiry notice all follow this pattern.
- API media URLs are server-relative paths; off web, join them onto the server with `resolveServerUrl`.
- **Haptics only through `utils/haptics.ts`.** `expo-haptics` on Android buzzes the vibration motor, and
  newer Android constants reject on old devices. Calls never throw.
- **Sheets on a phone are the platform's** (`NativeSheet`, `NativeBookingSheet`); a hand-rolled
  `Modal` + `PanResponder` sheet doesn't drag on a device. A sheet without a close button must close on
  drag and on backdrop press. The booking sheet dismisses itself before navigating.
- **`BookingSheetHost` stays innermost of the app providers** in `app/_layout.tsx`: sheet content renders
  through a portal and only sees providers above the host (`root-layout.provider-order.test.tsx`).
  Insets inside a sheet are the window's, so bottom-edge content pads for the gesture area itself.
- **Every guest route lives in `(home)`, `(locations)` or `(bookings)`**; the group decides which tab is
  selected. Redirect shims set `headerShown: false`, and `(locations)` keeps
  `initialRouteName: "locations/index"`, because `book` sorts first and would redirect the tab to `/`.
- **Insets**: header-less tab roots pad their own `insets.top` and `useTabBarClearance`;
  `isHeaderlessGuestRoute` must agree with `tabRoot()`. Screens under a native header use
  `contentInsetAdjustmentBehavior="automatic"` instead. Don't toggle padding on the sticky Locations
  filter band, because changing a sticky child's height mid-scroll makes the list jump. iOS keeps the
  system tab-bar appearance so it gets liquid glass. Jest only pins props here; check layout changes on
  both simulators.
- Native controls that replace web ones (party-size `Stepper`, the platform date picker) take the same
  option lists as the web controls (`generateDateOptions`), so the two can't offer different values.
- The hold-expiry notification never prompts, never blocks a booking, and is withdrawn on every path that
  ends a hold.
- Build numbers are EAS-managed and outside `check-release-version.sh`.

## E2E (Playwright)

```bash
# from the repo root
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

## Tests

- **Two platforms**: `jest-expo` defaults to iOS, so `npm test` never runs an Android branch;
  `npm run test:android` does, and CI runs both. Test a per-OS value in the component that decides it.
  Coverage (100% target) comes from the iOS run.
- A suite that needs a DOM declares `@jest-environment ./jest-mocks/jsdomEnvironment.js`; bare `jsdom`
  breaks React Native's Jest preset under Jest 30.
- For effects inside a `setTimeout`, use `waitFor` with a `timeout` rather than fake timers.
- RN `View` refs aren't DOM elements in jsdom and nothing lays out. Test native scrolling with a stub
  scroller (see `tests/components/common/KeyboardAwareScroll.test.tsx`).
