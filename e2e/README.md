# e2e journeys

Regular end-to-end tests for `apps/shop`, written with
[e2e](https://github.com/e2e-inc/e2e) and exact locators only (no agent
steps, no model, no API key). They check what a typical shop team checks:
the outcome of each user journey. They deliberately do **not** check
layout; that is the job of the oracles this repo explores.

## Run

Build the app and install it on the simulators in `devices.json` (an
iPhone 17e and an iPhone 17, both iOS 27.2), from the repo root:

```bash
bun run ios:release   # build, and install on the first simulator
bun run ios:install   # boot every simulator in devices.json and install there
```

Then, from `e2e/`:

```bash
bun run doctor        # check the setup
bun run test          # every test, one worker per simulator
bun run test:p0       # one priority tier: test:p0, test:p1, test:p2
```

`E2E_DEVICE=<name or UDID>` (or a comma-separated list) runs on other
simulators. Each test starts with `context.storage.clear()`, so tests never depend
on each other and any test can run on any simulator. The two screen sizes are
on purpose: a helper that only works at one size fails on the other.

On Android, build and install the Release app on a booted emulator, then run
`bun run test:android --workers 1`. Give an emulator a few minutes after it
starts, and don't run other emulators next to it: on a busy machine, opening
the app can take longer than the tests allow.

## CI

`.github/workflows/ci.yml` runs on every pull request and on `main`. It builds
the Android Release app, then runs the whole suite twice, each time on a new
Pixel 7 emulator (Android 16, API 36), with no retries: once with every
[planted bug](../docs/bugs.md) on, and once without bugs. iOS is only covered by
local runs. The runners are slower than a Mac, so the config allows more time there.

Both runs save their screens, and the `report` job has the
[layout oracle](../oracles/layout/README.md) check them. The run's summary page on
GitHub then shows three things:

- **Business scenarios:** the tests that passed with the bugs on.
- **Planted bugs:** how many of them the oracle found, and any that it missed. The
  folded table has what it measured for each.
- **False alarms:** what the oracle reports when no bug is on.

The `report` job fails when a test failed, a bug was missed or there is a false
alarm. Findings that no planted bug explains are listed, and don't fail it.

On a pull request, the same report is also a comment, which each run updates.
Pull requests from forks don't get one, as GitHub gives them a read-only token.

The saved screens of both runs are kept for three days, as `screens-planted-bugs`
and `screens-no-bugs`. A failed e2e job also uploads its traces, the agent-device
logs, the device log and a CPU and memory log, as `e2e-results-…`.

## Priorities

Every test is tagged `p0`, `p1` or `p2` and starts its title with the same
marker. `e2e run --tag p0` selects a tier.

| Tier | Meaning |
|---|---|
| **P0** | The money path and what gates it: purchase, cart, checkout, sign-in |
| **P1** | Core flows users rely on every day |
| **P2** | Secondary flows and edge cases |

## Scenarios

| Priority | File | Test | What it checks |
|---|---|---|---|
| P0 | `purchase.e2e.ts` | Signed-in purchase | Category → product → size → add (badge 1) → checkout with the default address → card `4242…` → confirmation → order #1043 in history, cart empty |
| P0 | `guest-checkout.e2e.ts` | Guest checkout | Name, email and a new address as a guest → confirmation with the "create an account" hint, no order history |
| P0 | `variants.e2e.ts` | Size and quantity | "Select a size" without a size; size M × 2 → badge 2, cart line $38.00 |
| P0 | `cart.e2e.ts` | Cart management | Quantity +, line and total update, free shipping from $100, remove items → empty cart |
| P0 | `checkout-validation.e2e.ts` | Checkout validation | Required card, invalid card and expiry, new address needs a street |
| P0 | `auth.e2e.ts` | Sign in and out | Wrong password error, then sign in → profile, sign out |
| P0 | `auth.e2e.ts` | Create account | Short password, taken email, then a new account with no orders |
| P0 | `auth.e2e.ts` | Sign in at checkout | A guest signs in from checkout and gets the saved address |
| P1 | `search.e2e.ts` | Search | Matches, no-results empty state, clear search |
| P1 | `search.e2e.ts` | Category filter | Only that category, then All |
| P1 | `orders.e2e.ts` | Past order | Status, totals and lines of order #1042 |
| P1 | `profile.e2e.ts` | Edit profile | Invalid email error, new name and email in the header |
| P1 | `addresses.e2e.ts` | Add an address | New address in the list and selectable at checkout |
| P1 | `persistence.e2e.ts` | Restart | Cart and session survive `app.open({ restart: true })` |
| P1 | `payment-failure.e2e.ts` | Payment failure | Declined card, then insufficient funds, then `4242…` succeeds |
| P2 | `orders.e2e.ts` | No orders | Empty order history |
| P2 | `localization.e2e.ts` | German | Tabs, buttons and confirmation in German |
| P2 | `localization.e2e.ts` | Dark + PLN | Settings selected, cart prices in PLN |
| P2 | `large-text.e2e.ts` | Large text | At an accessibility text size: add to cart, line price, checkout with the default address |
| P2 | `deep-links.e2e.ts` | Product link | `oracleshop://shop/product/p07` opens the product |
| P2 | `deep-links.e2e.ts` | Unknown product | Link to `p99` shows "not found" |
| P2 | `deep-links.e2e.ts` | Order link | Opens order #1042 when signed in |
| P2 | `deep-links.e2e.ts` | Order link, guest | Asks to sign in |
| P2 | `promo.e2e.ts` | Promo codes | Invalid, expired, minimum spend, then `SAVE10` → discount in cart and order |
| P2 | `promo.e2e.ts` | Promo in a full cart | Three products, `SAVE10` submitted with the keyboard → discount and total |
| P2 | `wishlist.e2e.ts` | Wishlist | Heart a product, see it in the wishlist, remove it |
| P2 | `reviews.e2e.ts` | Review, guest | "Sign in to write a review" |
| P2 | `reviews.e2e.ts` | Write a review | Rating and length errors, then the review and new average appear |
| P2 | `stock.e2e.ts` | Sold out | "Out of stock" in the grid and product, "Notify me" instead of add to cart, "No reviews yet" at the end of the page |
| P2 | `stock.e2e.ts` | Stock limits | Sold-out size disabled, "Only 2 left", quantity capped at 2 |

## Test data

The app's mock backend is deterministic; see [SPEC.md](../SPEC.md#app).
Tests act like users: a failing payment uses a test card that the payment
provider declines (`4000 0000 0000 0002`), a successful one uses
`4242 4242 4242 4242`. Seeded accounts (`alex.morgan@example.com`,
`sam.taylor@example.com`, password `shop1234`) are signed in through the
`-user` launch argument when a test is not about signing in.

Arguments for every launch live in `launch-arguments.ts`. An `app.open`
call with its own arguments replaces the config's, so `start` adds these
back; do the same in any other relaunch.

## Writing tests

`tests/helpers.ts` holds the shared steps. To scroll, fill or tap below the
fold, go through the screen's scroll view with `within`:

```ts
const checkout = within(screen, 'checkout');
await checkout.fill('checkout-card', cards.success);
await checkout.tap('checkout-place-order');
```

Don't use `screen.scrollUntilVisible` or `screen.swipe({ direction })` for
this. The helpers work around these gaps in e2e and agent-device on iOS:

| Gap | What the helper does |
|---|---|
| A screen-level scroll starts its drag at a fixed point near the bottom of the screen. On the product page that point is on the sticky "Add to cart" bar, and with the keyboard up it is on the keyboard, so nothing moves (yet it reports "Scrolled down"). | `within` swipes inside the screen's scroll view. |
| A node that shows only a sliver past an edge counts as visible: under the sticky bar, or under the status bar and the translucent header. A tap at its centre lands on what covers it. | `within` drags the target fully into the uncovered part of the view with one slow drag. A quick swipe flings the content several times its length, and a drag's first ~10 points move nothing. |
| Moving focus to a field with another keyboard (text to number pad) re-lays out the form, and the focusing tap now and then misses; the field reads back empty. | `within(...).fill` taps and fills once more. |
| iOS asks things a user answers: "Save Password?" after signing in or up, "Use Strong Password?" on a new-password field, "Open in “Shop”?" on the first link into the app. | `submitCredentials` answers "Not Now", `closeStrongPasswordSheet` closes the other, `openLink` taps Open. |

Forms keep taps working while the keyboard is up, so tests don't dismiss it.

### Workarounds to remove

These are not how tests should have to be written. Each is marked
`WORKAROUND (<name>)` in the code; `grep -rn WORKAROUND tests ../patches` finds them all.
Try removing them with each `@e2e-dev/mobile` update.

| Name | Problem | Workaround | Remove when |
|---|---|---|---|
| `settle-after-fill` | After a fill, e2e waits at most 500 ms for the screen, and the iOS keyboard can start to open later than that. It can then cover the next target or shift it, so the test fills a covered field or taps beside a button. | `within` waits for the target to hold still after a fill, and scrolls again if it got covered. Outside `within`, use `tapAfterFill`. | e2e waits for the keyboard after a fill: [e2e-inc/e2e#3219](https://github.com/e2e-inc/e2e/issues/3219) |
| `scroll-during-transition` | `scrollUntilVisible` does not read the target again before it swipes. When a screen is still closing, it swipes away from a target that was about to appear, and never turns back. | The review test waits for the form to be gone and the product page to show before it scrolls. | e2e reads the target again before each swipe: [e2e-inc/e2e#3212](https://github.com/e2e-inc/e2e/issues/3212) |
| `clipped-bounds` | On Android a partly visible node reports only its visible part as its size, so it looks fully in view. | The sold-out test scrolls to the label at the bottom of the card. | e2e scrolls to a node that ends at its scroll view's edge: [e2e-inc/e2e#3754](https://github.com/e2e-inc/e2e/issues/3754) |
| `slow-app-close` | When a test restarts the app on Android, agent-device 0.22.6 gives it a fixed 2 s to leave the screen. On a busy machine the app closes later than that, and the test fails with "remained foreground after close". | `patches/` raises the limit to 10 s. The wait still ends as soon as the app is gone. | `@e2e-dev/mobile` pins agent-device 0.22.7 or later, which waits up to 10 s ([callstack/agent-device#5635](https://github.com/callstack/agent-device/pull/5635)) |

A running agent-device daemon keeps its old code: after a change to its patch,
stop the daemon, or the change has no effect.

## agent-device version

Keep the direct `agent-device` dependency at the version pinned by
`@e2e-dev/mobile` (0.22.6 for the December 19 nightly). The engine starts
the daemon. If another workspace has a busy daemon on an older version,
set `AGENT_DEVICE_STATE_DIR` to a separate directory for the run and use
a free simulator.
