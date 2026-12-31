# `@layout-oracle/adapter-agent-device`

Saves the screens of an e2e run with agent-device, and turns them into the [UI
trees](../core/README.md#the-ui-tree) that the [layout oracle](../README.md)
checks. It works on iOS and Android.

## Use

Wrap the engine and add the reporter, as in
[`e2e.config.ts`](../../apps/shop/e2e.config.ts):

```ts
import { layoutOracleReporter, withLayoutOracle } from '@layout-oracle/adapter-agent-device/capture';
```

`agentDeviceAdapter`, from the package itself, is what reads such a run. The
[CLI](../cli/README.md) picks it, or pass it to `checkRun`.

## How it captures

`withLayoutOracle` wraps the e2e engine in `e2e.config.ts`. It reads the
screen before every action except scrolling, and at the end of each test. The
one scroll it does read the screen before is e2e's `scrollIntoView`, when no
swipe came first: e2e sends it even when nothing has to move. It
first waits until the screen has held still for half a second, as iOS reports
leftovers of the previous screen until an animation ends.

- It takes its own captures, in agent-device's `raw` mode. e2e's captures trim
  every box to its visible part, so content that runs off-screen looks fine.
- A capture makes agent-device forget the element e2e was about to act on, so
  the wrapper answers `NODE_STALE` once and e2e finds it again.
- Captures keep everything agent-device reports, so a better rule or screen
  model can be tried on old runs.

This depends on `context.unstable_raw` and on how engines are put together in
e2e 0.27 and `@e2e-dev/mobile` 0.14. Check it when upgrading either.

## How it translates

Everything the oracle knows about how iOS, Android and agent-device report a
screen is in `src/translate.ts` and `src/android.ts`:

- Android captures are first rewritten to look like iOS ones: only the app's own
  nodes, boxes in dp, the same kinds.
- `coveredBy` is only set under a system sheet, as `a system sheet`. A capture
  doesn't say what else is on top, so it is missing, and the checks estimate it.
- A screen that was moving, or that belongs to another app, becomes a gap.
- Old captures keep working. Without `scrolled`, the test counts as not having
  scrolled. The text size of an iOS capture from before version 2 is left out.

### The keyboard

The keyboard is not part of the app. Besides its letter keys, iOS has a globe
and a microphone key (listed twice) that slide over the tab bar. They are
Buttons in a branch next to the one that holds the `Keyboard`, and they carry
the phone's language, so they are found by place: the whole branch up to the
highest ancestor of the `Keyboard` that lies in the lower three quarters of the
screen is left out. A branch that is as tall as the screen, or that holds a
field, a label or a button outside that area, is never taken, so the app's own
window and tab bar are still checked with the keyboard open.

Its reported frame starts 16 pt below the rounded top that people see, unless it
shows suggestions. The adapter adds that part.

### Android trims boxes

Android reports only the visible part of a box, so an element never reaches
past the screen. The adapter lists the edges that were trimmed in `clippedEdges`.
What gives them away:

| Where the element is | What is left of its box |
|---|---|
| Completely past the right side | Its position, with no width |
| Partly past the right side | It ends exactly at the edge |
| Cut by its card | A sliver, which `touch-target` finds when under 24 |
| Partly scrolled away | It ends where the scroll view does, which says it has more to scroll to. Its size is then not checked |

## Samples

`samples/` holds one full screen of a real phone for each type of input: iOS with
the keyboard open, Android in pixels, and Android in dp. They show that the parts
of the adapter work together. One behavior of a phone is tested with a few nodes,
in `tests/`. The [layout oracle's
README](../README.md#changing-it) says when to add one, and how.
