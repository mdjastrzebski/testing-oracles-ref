# About oracles

In testing, an *oracle* is whatever decides if a result is right. In most
end-to-end tests that is a list of assertions: the badge says 2, the total is
$38.00, the confirmation appears.

Assertions only cover what their author thought of. Nobody writes "the total
must be readable in dark mode" or "the size buttons must all be on the screen"
for every screen, language and phone. So those bugs reach people while the
tests stay green.

The oracles in this repo fill that gap. Each one knows about a single quality,
such as layout, and checks it on every screen your tests already visit.

## Catalog

| Oracle | Question it answers | Guide | Reference |
|---|---|---|---|
| Layout | Can people see, read and reach everything on this screen? | [Guide](../docs/layout-oracle.md) | [Reference](layout/README.md) |

## How an oracle differs from what you have

| | Assertions | Screenshot comparison | An oracle here |
|---|---|---|---|
| You write | A check for each fact | Nothing, but you approve images | Rules that hold on many screens |
| It fails when | That fact is wrong | Anything looks different | A rule is broken |
| After a redesign | You update some tests | You approve new images | You update only the rules the design changed |
| It misses | What nobody asserted | Bugs already in the approved image | What no rule describes |

They work best together. An oracle can tell you that a price is cut off. Only
an assertion can tell you that the price is wrong.

## What every oracle here must do

- **Leave the tests alone.** It observes a run. It never changes a test or
  turns one red.
- **Show its evidence.** A finding names the elements, the measurement, the
  test and the step.
- **Admit what it did not check.** A screen it could not judge is reported as a
  gap, never as a pass.
- **Cost little to run.** Ideally it uses no model and no tokens. The layout
  oracle uses none.
- **Prove itself on planted bugs.** We count the bugs it finds, and the alarms
  it raises on an app without planted bugs.

That last point is why the shop has [bugs you can switch on](../docs/bugs.md).
Every planted bug must keep the tests green. A bug that a test already catches
says nothing about an oracle.

## Adding an oracle

1. Pick one quality, and plant bugs that break it while the tests stay green.
   List them in [`docs/bugs.md`](../docs/bugs.md).
2. Create `oracles/<name>/`. It becomes a workspace of its own.
3. Collect what you need during an e2e run, and judge it afterwards. The layout
   oracle saves screens first, so a new rule can be tried on old runs in
   seconds.
4. Run it with and without the bugs. Publish both numbers.
5. Write a guide in `docs/`, and add a row to the catalog above and to the
   [main README](../README.md#oracles).
