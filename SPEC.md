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

Scope was widened after step 1 to cover the scenarios a typical shop's e2e
suite tests (see the tests table below).

| Tab | Screens |
|---|---|
| **Shop** | Catalog (grid, category chips, search, empty state, sold-out badges) → Product details (image, price, wishlist heart, size picker with sold-out sizes, low-stock note, quantity capped by stock, reviews, sticky "Add to cart" or "Notify me" bar) |
| **Cart** (badge = item count) | Cart (lines, quantity stepper, remove, promo code, totals with discount) → Checkout (guest or signed in; saved or new address; card) → Confirmation |
| **Orders** | Order history (sign-in required) → Order details |
| **Profile** | Signed out: sign in / create account. Signed in: header, Edit profile, Saved addresses, Order history, Sign out. Always: Wishlist, Settings (language, appearance, currency, notifications, about) |
| Modals | Sign in, Create account, Write a review |

Mock backend (in-app, deterministic):

- **Users**: `alex.morgan@example.com` (2 orders, 2 addresses) and
  `sam.taylor@example.com` (no orders, 1 address), password `shop1234`.
  New accounts can be created.
- **Payments** behave like a payment provider's test mode — the card number
  decides the outcome: `4242 4242 4242 4242` succeeds, `4000 0000 0000 0002`
  is declined, `4000 0000 0000 9995` has insufficient funds,
  `4000 0000 0000 0119` fails with a processing error.
- **Promo codes**: `SAVE10` (10% off), `WELCOME5` ($5 off from $25),
  `FREESHIP`, and the expired `SUMMER24`.
- **Stock**: Chino Trousers and Minimalist Watch are sold out, Trail Hiking
  Shoes have sold-out sizes and 2 left in size 42, Pour-over Coffee Set has 2
  left.
- **Reviews** seeded on a few products; signed-in users can add one.
- ~24 products in 4 categories, some with long names and descriptions.

State is saved on the device (cart, session, orders, wishlist…), so it
survives a restart; clearing app data (`context.storage.clear()`) resets it to the
seed. Launch arguments shape the seed: `-user alex|sam` starts signed in,
`-orders none` starts with no orders, `-latency 0` removes simulated latency.
Deep links use the `oracleshop://` scheme, e.g. `oracleshop://shop/product/p07`.

Locale and theme default to the device; in-app settings override. Every
interactive and asserted element has a stable `testID` and an accessibility
label.

## Tests (step 2)

Exact locators only (`getByRole`/`getByText`/`getByTestId` + `expect`), no
`agent.*` steps for now. Realistic, not exhaustive assertions: tests act like
a user (e.g. a failing payment uses a declining test card). Every test is
tagged with its priority (`@p0`, `@p1`, `@p2`) so `e2e run --tag @p0` runs
the money path only. The full list lives in `e2e/README.md`.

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
