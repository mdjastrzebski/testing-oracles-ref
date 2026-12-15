# Testing oracles reference — spec

## Goal

Explore **testing oracles** for a React Native app tested with
[e2e](https://github.com/e2e-inc/e2e): extra checks that ride along regular
e2e tests and validate one aspect of the app (layout first, later navigation
and others), ideally with no extra model/token cost.

An oracle exists to catch bugs that **regular e2e tests miss**: the feature
works and the tests pass, but the app is still wrong (clipped, overlapped,
off-screen, hidden under the keyboard…).

Phase 1 is research (compare oracles by detection rate and false positives).
The target state is a clean reference repo.

## Delivery — one PR per step

1. **App** — the shop app below, buildable and runnable on the iOS simulator.
   Stop here for manual testing.
2. **Tests** — ~10 journey tests with exact locators, passing 3× in a row with
   no retries. Frozen before step 3.
3. **Bugs** — ~16 seeded bugs behind launch-argument toggles, plus a matrix
   script that runs the suite once per bug.

Out of scope until those land: oracles, Android, CI. Open question deferred
until then: how a layout oracle gets element geometry (public
`screen.tree()` has no rects; `locator.boundingBox()` is per element;
`context.unstable_raw` exposes agent-device's tree with rects but is unstable).

## Stack

- Expo (SDK from `create-expo-app`), Expo Router, TypeScript, iOS simulator
  first. Pinned device: **iPhone 17e** (no always-on display; e2e docs warn
  that always-on iPhones can leave screenshots stale).
- **bun** workspaces as package manager and script runner.
- Plain `StyleSheet` + a small token file. No UI kit. System font. Bundled,
  local product images (no network).
- Standard RN building blocks where real layout bugs live: tabs/stacks,
  `FlatList`, `KeyboardAvoidingView`, `react-native-safe-area-context`.
- Tests run against a **Release** build (`expo run:ios --configuration Release
  --no-bundler`), opened by bundle id, as e2e's Expo example does.

## Repo layout

```
apps/shop/          Expo app
  src/bugs/         (step 3) bug registry + bug('id') helper
  src/data/         seeded mock API
e2e/                (step 2) e2e config, fixtures, tests
oracles/            (later)
docs/               bug catalog, research notes
```

## App

Fixed, hard-coded user. No auth, no real payments.

| Tab | Screens |
|---|---|
| **Shop** | Catalog (grid, category chips, search, empty state) → Product details (image, title, price, size picker, quantity, sticky "Add to cart" bar) |
| **Cart** (badge = item count) | Cart (lines, quantity stepper, remove, totals, Checkout) → Checkout form (name, address — pick saved or type, card fields, validation) → Confirmation |
| **Orders** | Order history (empty state, status pills) → Order details |
| **Profile** | Header (avatar, name, email) → Edit profile form; Saved addresses (list, add/edit, default); Settings: Language EN/DE/PL, Appearance light/dark/system, Currency USD/EUR/PLN, Notification switches, About |

- Data: in-app seeded mock API, ~24 products in 4 categories, some with
  deliberately long names/descriptions. Simulated latency.
- Locale and theme default to the device ("System"); in-app settings override.
- State in memory per launch (a fresh launch is a clean state), so tests
  don't need data resets.
- Every interactive and asserted element has a stable `testID` and an
  accessibility label.

## Tests (step 2)

Exact locators only (`getByRole`/`getByText`/`getByTestId` + `expect`), no
`agent.*` steps for now. Realistic, not exhaustive assertions. Journeys:

1. Browse category → product → add to cart → badge shows 1
2. Search → no-results empty state
3. Cart: change quantity, remove item → total updates
4. Checkout with saved address → confirmation → order in Orders
5. Checkout validation errors on empty form
6. Order history → order details
7. Edit profile → name in header
8. Add address → selectable in checkout
9. Language DE → browse and checkout
10. Dark mode + PLN → browse cart

## Bugs (step 3)

- Toggle: `app.launchArguments: { bugs: 'id1,id2' }` → `-bugs id1,id2` →
  iOS `NSUserDefaults` → JS `Settings.get('bugs')`. One build for all runs.
  Default: no bugs.
- Each bug is a small, local code branch `if (bug('id'))`, registered with id,
  category, screen, description.
- **Every bug must keep all journey tests green.** A bug that fails a test is
  redesigned. Mix: mostly layout (clipping, overlap, sticky bar covering
  content, keyboard covering field, safe-area, tiny touch targets, overflow in
  DE/PL), plus visual/theme (contrast in dark mode, stretched image) and a few
  silent non-layout ones (navigation, missing a11y label).
- `docs/bugs.md` documents each bug with a screenshot and the test that
  reaches its screen.
- Matrix script: run the suite per bug, record pass/fail per test.

## Scoring (research phase)

Per oracle: detection rate over seeded bugs, false positives on the bug-free
app across repeated runs.
