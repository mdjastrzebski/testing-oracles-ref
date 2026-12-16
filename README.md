# Testing oracles

Your end-to-end tests are green. Can your customer remove a pair of shoes from
the cart?

<img src="https://github.com/user-attachments/assets/462f8af6-ffa6-4dd4-8ea6-e55b55f32637" width="260" alt="A cart with a long product name. The name runs off the right side of the screen, and there is no Remove button.">

They can't. The long product name pushed the Remove button off the screen. The
test that visits this cart still passes, because it checks the quantity and
nobody told it to check the button.

A **testing oracle** looks at the same screen and knows something is wrong:

```
✗ cart-line-p10-42-remove runs 55.7 pt past the side of the screen
    generic rule off-screen
    [P2] sold-out sizes are disabled and quantity is capped by stock, step 7, before end
```

This repo shows what oracles can add to a test suite you already have. It
contains a React Native shop app, 30 ordinary
[e2e](https://github.com/e2e-inc/e2e) tests, a set of bugs those tests miss,
and the oracles that look for them.

## Oracles

A test follows a path through the app and checks the facts its author thought
of. An oracle watches the same run and checks one quality on every screen along
the way. You don't change the tests.

| Oracle | What it catches | Platforms |
|---|---|---|
| [Layout](docs/layout-oracle.md) | Content that is cut off, covered, overlapping, off-screen, too small to tap or hard to read | iOS, Android |

Layout is the first one, and more will follow. [About oracles](oracles/README.md)
explains the idea and what every oracle here has to prove.

## Does it work?

We planted 16 layout bugs in the shop, called *seeded bugs* in the code. With
all of them switched on at once, the 30 tests still pass.

The layout oracle finds all 16 on iOS, and the 13 that show on Android. It also
found bugs that nobody planted. One example is a sign-in sheet that opened with
its first field partly under the header. They are now fixed.

The shop also has 8 newer colour bugs, which this score does not cover yet. The
[results](docs/layout-oracle.md#results) show how we measured, and where the
oracle raises false alarms.

## Try it

You need macOS with Xcode, an iOS simulator, [bun](https://bun.sh) and
Node 22 or newer.

The simulators in [`e2e/devices.json`](e2e/devices.json) exist only on our
machine. Find the UDID of yours with `xcrun simctl list devices`, and set it
first:

```bash
export E2E_DEVICE=<your simulator's UDID>
```

1. Build the shop and install it:

   ```bash
   bun install
   bun run ios:release
   bun run ios:install
   ```

2. Run one test with a planted bug, and save the screens it visits:

   ```bash
   cd e2e
   bun run bugs cart-row-overflow --layout .e2e/layout/demo
   ```

   The test is green.

3. Ask the oracle about the same screens:

   ```bash
   cd ../oracles/layout
   bun run check ../../e2e/.e2e/layout/demo/*
   ```

   The Remove button is in the report.

Swap `cart-row-overflow` for any other bug in the [catalog](docs/bugs.md).

## Find your way around

| Folder | What is in it |
|---|---|
| [`apps/shop`](apps/shop/README.md) | The shop app, its launch arguments and a map of its screens |
| [`e2e`](e2e/README.md) | The tests, how to run them on iOS and Android, and CI |
| [`oracles`](oracles/README.md) | One folder for each oracle |
| [`docs/bugs.md`](docs/bugs.md) | The planted bugs and how to switch each one on |
| [`SPEC.md`](SPEC.md) | The original plan, and the details of the mock backend |
