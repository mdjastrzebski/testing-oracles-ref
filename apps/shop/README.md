# The shop app

A small shop built with Expo SDK 58 and Expo Router. It is the app that the
tests and oracles in this repo run against. Its backend is a mock inside the
app, so every run starts from the same data.

## Run it

From the repo root:

```bash
bun install
bun run ios            # debug build with Metro, for development
bun run ios:release    # Release build without Metro, as the e2e tests use
```

Xcode 27 has no `Simulator.app`. Open the simulator window with
`open /Applications/Xcode.app/Contents/Applications/DeviceHub.app`.

`ios/` is generated (Continuous Native Generation) and not committed.

## Launch arguments

| Argument | Effect |
|---|---|
| `-latency <ms>` | Simulated API latency. Default `300`, `0` disables it. |
| `-user alex\|sam` | Start signed in as a seeded user (password `shop1234`). Default: signed out. |
| `-orders none` | Start with an empty order history. |
| `-bugs <id,id>` | Turn on planted bugs, see [the catalog](../../docs/bugs.md). |

`-user` and `-orders` only shape the seed. Once anything changes, the app
saves its state, and that saved state wins until the app data is cleared.

Example, on iOS:

```bash
xcrun simctl launch booted dev.testingoracles.shop -latency 0 -orders none
```

## App map

| Tab | Screens |
|---|---|
| Shop | Catalog (search, category chips) → Product (size and stock, quantity, wishlist, reviews, sticky Add to cart) |
| Cart | Cart (stepper, remove, promo code, totals) → Checkout (guest or signed in, saved or new address, card) → Confirmation |
| Orders | Order history → Order details |
| Profile | Sign in / create account, Edit profile, Saved addresses, Wishlist, Settings (language EN/DE/PL, appearance, currency USD/EUR/PLN, notifications), Sign out |

See [SPEC.md](../../SPEC.md#app) for the mock backend: users, test cards, promo
codes, stock and reviews.
