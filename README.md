# testing-oracles-ref

A small React Native shop app and an [e2e](https://github.com/e2e-inc/e2e)
test suite, used to explore **testing oracles**: extra checks that ride along
regular e2e tests and catch bugs those tests miss, such as broken layout.

See [SPEC.md](SPEC.md) for goals, scope and plan.

## Status

- [x] Shop app (`apps/shop`)
- [x] e2e journey tests (`e2e/`)
- [x] Seeded bugs behind launch-argument toggles ([docs/bugs.md](docs/bugs.md))
- [ ] Oracles

## Run the app

Needs macOS with Xcode, an iOS simulator, [bun](https://bun.sh) and Node 22+.

```bash
bun install
bun run ios            # debug build with Metro, for development
bun run ios:release    # Release build, no Metro (what e2e tests run against)
```

Xcode 27 has no `Simulator.app`; open the simulator window with
`open /Applications/Xcode.app/Contents/Applications/DeviceHub.app`.
The project is tested on an iPhone 17e and an iPhone 17 simulator with
iOS 27.2 (`e2e/devices.json`). To run the e2e tests, see
[`e2e/README.md`](e2e/README.md).

The app is Expo SDK 58 with Expo Router. `apps/shop/ios` is generated
(Continuous Native Generation) and not committed.

### Launch arguments (iOS)

| Argument | Effect |
|---|---|
| `-latency <ms>` | Simulated API latency. Default `300`, `0` disables it. |
| `-user alex\|sam` | Start signed in as a seeded user (password `shop1234`). Default: signed out. |
| `-orders none` | Start with an empty order history. |
| `-bugs <id,id>` | Turn on seeded layout and colour bugs, see [docs/bugs.md](docs/bugs.md). |

`-user` and `-orders` only shape the seed. Once anything changes, the app
saves its state, and that saved state wins until the app data is cleared.

Example:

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

See [SPEC.md](SPEC.md#app) for the mock backend: users, test cards, promo
codes, stock and reviews.
