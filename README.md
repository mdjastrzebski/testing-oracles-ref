# Testing oracles

A reference repo for adding **testing oracles** to end-to-end tests. It has a
React Native app, an ordinary [e2e](https://github.com/e2e-inc/e2e) test suite,
a set of bugs that the suite misses, and oracles that find them.

## What is a testing oracle?

In testing, an oracle is whatever decides if the observed behavior is correct.
An assertion is the most common one: it compares one value with the value its
author expected.

```ts
await expect(screen.getByTestId('cart-line-p10-42-quantity-value')).toHaveText('2');
```

An assertion covers one fact on one screen. The oracles in this repo are
broader. Each one checks a general property, such as "every control is on the
screen" or "text is readable on its background", on every screen a test visits.

The test still drives the app and asserts the outcome. The oracle checks what
nobody wrote an assertion for.

## How it works

```mermaid
flowchart LR
  A[e2e test run] --> B[Recorded screens]
  B --> C[Oracle rules]
  C --> D[Findings]
```

1. **Record.** A wrapper around the test engine records the state of each screen
   during a normal run. The tests don't change.
2. **Check.** After the run, the oracle checks the recording. [Automatic
   checks](docs/checks.md) hold for any app. Spec checks describe your design, in a
   short file.
3. **Report.** Each finding names the rule, the elements, the measurement and
   the test step.

In this cart, a long product name pushes the Remove button off the screen:

<img src="https://github.com/user-attachments/assets/462f8af6-ffa6-4dd4-8ea6-e55b55f32637" width="260" alt="A cart with a long product name. The name runs off the right side of the screen, and there is no Remove button.">

The assertion above passes, as the quantity is right. The layout oracle reports:

```
✗ cart-line-p10-42-remove runs 55.7 pt past the side of the screen
    automatic check off-screen
    [P2] sold-out sizes are disabled and quantity is capped by stock, step 6, before end
```

## Why use one with coding agents?

A coding agent usually works until the tests pass. Anything the tests don't
check, it can break without noticing. When the same agent also writes the tests,
they tend to share its blind spots. Reviewing every screen by hand doesn't keep
up with the amount of code that agents produce.

An oracle helps in four ways:

- **It widens the stop condition.** "Done" can mean that the tests pass and the
  oracle has no findings, on every screen the tests reach.
- **It gives feedback an agent can act on.** A finding is text with a test ID and
  a measurement. The agent doesn't have to spot the problem in a screenshot.
- **It is independent of the change.** The rules come from the platform, from
  accessibility guidelines and from your design. They don't come from the code
  under test.
- **It is cheap to repeat.** The layout oracle is plain code. It uses no model
  and no tokens, and the same recording always gives the same result.

An oracle doesn't replace assertions or review. It can't tell if a price is
correct or if a feature is the right one, and it only sees the screens your
tests reach.

## Oracles in this repo

| Oracle | What it checks | Platforms |
|---|---|---|
| [Layout](docs/layout-oracle.md) | Content that is cut off, covered, overlapping, off-screen, too small to tap or hard to read, and colours that don't match the design | iOS, Android |

More will follow. [About oracles](oracles/README.md) compares them with other
checks, and lists what each one has to prove.

With all [planted bugs](docs/bugs.md) enabled, all 30 e2e tests passed on
both platforms. The layout oracle found all 27 bugs on iOS and all 24 that
show on Android. It reported no findings in either clean run. Without spec
files, its automatic checks find 18 of the bugs on iOS and 15 on Android.
[See the results](docs/layout-oracle.md#results).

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
| [`oracles/layout`](oracles/layout/README.md#packages) | The layout oracle: its packages, and the shop's specs and design |
| [`docs/checks.md`](docs/checks.md) | What is checked automatically, what needs a spec, and how to adjust it |
| [`docs/bugs.md`](docs/bugs.md) | The planted bugs and how to switch each one on |
| [`SPEC.md`](SPEC.md) | The original plan, and the details of the mock backend |
