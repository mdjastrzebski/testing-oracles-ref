# testing-oracles-ref

A small React Native shop app and an [e2e](https://github.com/e2e-inc/e2e)
test suite, used to explore **testing oracles**: extra checks that ride along
regular e2e tests and catch bugs those tests miss, such as broken layout.

See [SPEC.md](SPEC.md) for goals, scope and plan.

## Status

- [x] Shop app (`apps/shop`)
- [ ] e2e journey tests
- [ ] Seeded bugs behind launch-argument toggles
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
The project is tested on an iPhone 17e simulator with iOS 27.2.

The app is Expo SDK 58 with Expo Router. `apps/shop/ios` is generated
(Continuous Native Generation) and not committed.

### Launch arguments (iOS)

| Argument | Effect |
|---|---|
| `-latency <ms>` | Simulated API latency. Default `300`, `0` disables it. |
| `-orders none` | Start with an empty order history. |

Example:

```bash
xcrun simctl launch booted dev.testingoracles.shop -latency 0 -orders none
```

## App map

| Tab | Screens |
|---|---|
| Shop | Catalog (search, category chips) → Product (size, quantity, sticky Add to cart) |
| Cart | Cart (stepper, remove, totals) → Checkout (saved or new address, card) → Confirmation |
| Orders | Order history → Order details |
| Profile | Edit profile, Saved addresses (add/edit/default), Settings (language EN/DE/PL, appearance, currency USD/EUR/PLN, notifications) |

State is in memory, so every launch starts from the same seed.
