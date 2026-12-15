# Layout oracle (proof of concept)

Finds layout bugs on the screens that the e2e tests already visit, while those
tests stay unchanged and green. It is deterministic: no model, no screenshots,
no baseline images.

```
e2e run → saved screens → generic rules + cart.layout.yaml → findings
```

Only the cart has a spec so far. Generic rules run on every screen.

## Use

From `e2e/`, save the screens of a run. From here, check them, as often as you
like and without a simulator:

```bash
E2E_LAYOUT_DIR=.e2e/layout/my-run bun run test            # in e2e/
bun run check ../../e2e/.e2e/layout/my-run                # here

bun run bugs none cart-row-overflow --layout .e2e/layout/bugs   # in e2e/
bun run score ../../e2e/.e2e/layout/bugs/*                      # here
```

`check` fails when there are findings. It also lists what it could **not**
check, such as an id that never appeared or a screen that never stopped
moving. Those are never counted as passes.

## Generic rules

`src/rules/generic.ts`. They hold for any app, so they never name an element.

| Rule | Finds |
|---|---|
| `off-screen` | Text or a control past the side of the screen, unless it scrolls sideways |
| `overlap` | Texts or controls drawn over each other |
| `touch-target` | A control under 24 × 24 pt |
| `under-keyboard` | The keyboard over the field being typed in |

## Spec files

`specs/<screen>.layout.yaml` says what is specific to one screen:

```yaml
screen: cart
when: cart-summary        # the spec applies when this element is on-screen
rules:
  - align-right: [cart-subtotal, cart-discount?, cart-total]
each:
  cart-line-*:            # for every cart line
    - min-size: [quantity-decrease, remove]
      width: 44
      height: 44
      why: Apple's minimum touch target
```

| Relation | Meaning |
|---|---|
| `stacked` | Each below the one before, no overlap. Optional `gap` in points |
| `in-row` | Each right of the one before, no overlap. Optional `gap` |
| `align-left`, `align-right` | Edges line up |
| `inside` | The first is completely inside the second |
| `same-size` | Same width and height |
| `min-size` | At least `width` × `height` |

- Elements are test ids. `name?` may be missing. Inside `each`, `price` means
  `cart-line-…-price` and `$self` the line itself.
- `$screen`, `$header`, `$tab-bar` and `$keyboard` are areas of the system.
- Write relations, not positions, so one file works on every iPhone, in every
  language and at every text size. Ask of each rule: would a designer call it
  a bug if this broke?
- Write them from the design, not from `docs/bugs.md`, or the score only shows
  that we can find bugs we already know.

## How it captures

`withLayoutCapture` wraps the e2e engine in `e2e.config.ts`. It reads the
screen before every action and at the end of each test, once two reads in a
row agree.

- It takes its own captures, in agent-device's `raw` mode. e2e's captures trim
  every box to its visible part, so content that runs off-screen looks fine.
- A capture makes agent-device forget the element e2e was about to act on, so
  the wrapper answers `NODE_STALE` once and e2e finds it again.
- Captures keep everything agent-device reports, so a better rule or screen
  model can be tried on old runs.

This depends on `device.unstable_raw` and on how engines are put together in
e2e 0.26 and `@e2e-dev/mobile` 0.13. Check it when upgrading either.

## Changing it

| To | Change |
|---|---|
| Add a check for all screens | `src/rules/generic.ts` |
| Add a relation for spec files | `src/rules/relations.ts` |
| Read more from a capture | `src/screen.ts`, the only file that knows iOS and agent-device |

`samples/` holds a few saved screens for the rule tests. They are not a
baseline: the app is never compared with them. Add one for every false alarm
or missed bug:

```bash
bun run sample <run> "full cart" 18 cart-full-keyboard
```

## Limits

- Colours, fonts, images and cut-off text ("Gesamt…") are not in the captures.
- Only elements in the accessibility tree are seen. Product names in the
  catalog are not, for example.
- Content hidden under a header or sticky bar is not checked yet.
