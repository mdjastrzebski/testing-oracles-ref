# Automatic checks and spec checks

The layout oracle has two kinds of checks. **Automatic checks** find what is
wrong in any app, such as text that is cut off. **Spec checks** find what is
wrong in *your* app, such as a checkout button in the wrong colour.

| | Automatic checks | Spec checks |
|---|---|---|
| Question | Can people see, read and reach this? | Does this look the way we designed it? |
| You write | Nothing for each screen | A short file for each screen |
| Run on | Every screen that a test visits | Screens that have a spec file |
| Example | "Gesamtsumme" ends in "…" | The checkout button is green |
| [Planted bugs](bugs.md) found on iOS | 18 of 27 | The other 9 |

Start with the automatic checks. Add a spec file when a screen matters enough
that you want to protect its design.

## Which kind do I need?

Ask whether someone who has never seen the design could tell that it is wrong.

| What went wrong | Can a stranger tell? | Kind |
|---|---|---|
| A price is drawn over the product name | Yes | Automatic |
| The keyboard hides the field you type in | Yes | Automatic |
| The low-stock warning is green | No, green text is fine elsewhere | Spec |
| The product photo is squashed | No, it could be a wide photo | Spec |
| The gap above Shipping is 6 pt too small | No, it could be a group | Spec |

Neither kind knows if a price is correct. That is what your tests assert.

## Automatic checks

There are eight. The messages below are from the shop, with its planted bugs
switched on.

| Check | What it finds | Example |
|---|---|---|
| `text-fit` | Text that is cut off or ends in "…" | `product-card-p01-price is cut off: it is 104.2 pt wide, in a box of 72 pt` |
| `contrast` | Text that is hard to read on its background | `the text in promo-input is #C7C7CC on #FFFFFF, a contrast of 1.68:1, under 4.5:1` |
| `off-screen` | Text or controls past the side or the bottom of the screen, where no scrolling helps | `size-45 runs 95.7 pt past the side of the screen` |
| `overlap` | Text or controls drawn over each other | `product-card-p01-name and product-card-p01-price overlap by 22.3 pt` |
| `stuck-under-bar` | Content under a header, a sticky bar or a floating button that no scrolling can bring out | `product-bar covers 48 pt of write-review, and scrolling can't bring it out` |
| `under-keyboard` | The keyboard over the field being typed in | `the keyboard covers 42 pt of promo-input while it is being typed in` |
| `touch-target` | Controls smaller than 24 × 24 pt | `product-quantity-decrease is 20 pt × 20 pt, under 24 pt` |
| `ragged-values` | A list of amounts that don't line up | `the values of text "Subtotal", text "Shipping", text "Total" line up on neither side: they are 202.7 pt apart` |

Two of them use your fonts and text styles: `text-fit`, and `contrast` to
recognise large text. You [set those up once](layout-oracle.md#use-it-in-your-own-app)
for the whole app.

The checks leave common designs alone. A count on the corner of a cart button is
not an overlap, and content may pass under a header while it scrolls. The
[reference](../packages/README.md#automatic-checks) lists what each check
allows and what it can't see.

## Spec checks

A spec file names the elements of a screen by their `testID`s, and says what
must be true of them. In this part of the shop's
[cart](../apps/shop/e2e/layout/specs/cart.layout.yaml), a name with `$` is an element
that the file declares, and `color.primary` is one of the app's design tokens:

```yaml
rules:
  checkout: { expect: $checkout, inside: $summary, background: color.primary }
  summary-column: { column: [$subtotal, $shipping, $total], align: end, gap: equal }
```

When the button turns green, the oracle reports:

```
✗ the background of cart-checkout is #2E7D32, expected primary, #1E5CFA
    spec check cart/checkout (background)
```

| You can ask for | With |
|---|---|
| Order, alignment and spacing | `column`, `row`, `align`, `gap` |
| Size and proportions | `min-size`, `same`, `aspect-ratio`, `scales-with-text` |
| Place | `inside` |
| Colour, also for each state | `background`, `text-color` |
| What must be there | `presence`. An element declared without a `?` must be there too |

A rule describes how elements relate and never where they are. One file
therefore works on every phone, in every language and at every text size.
[The layout spec format](layout-format.md) explains each rule.

## Turn off or adjust an automatic check

Sometimes a design breaks an automatic check on purpose. On a map, pins may lie
over each other. Say so in the spec file of that screen, under `automatic`:

```yaml
version: 0
name: map
precondition: { visible: $map }   # the screens this file is about

elements:
  $map: { test-id: "store-map" }
  $pin: { test-id: "pin-{key}" }

automatic:
  overlap: { on: $pin, enabled: false, why: Stores in one street share a spot }
```

Save it as `apps/shop/e2e/layout/specs/map.layout.yaml`, and run `bun run layout
validate` in `apps/shop` to check it. `overlap` now skips every overlap with a pin,
also one with something else, such as a button drawn over it. It still checks
everything else on the map. A file needs no `rules` when it has settings.

### Pick the smallest change

| You want to | Write |
|---|---|
| Skip a check for some elements | `overlap: { on: $pin, enabled: false, why: … }` |
| Change the limit for some elements | `touch-target: { on: $pin, min: 20, why: … }` |
| Let some elements overlap a little | `overlap: { on: $pin, allow: 8, why: … }` |
| Change the limit on the whole screen | `contrast: { min: 7, why: … }` |
| Turn a check off on the whole screen | `ragged-values: { enabled: false, why: … }` |

A limit can also be stricter than usual, as the contrast of 7:1 above. Four
checks have one: `min` for `touch-target` and `contrast`, and `allow` for
`overlap` and `off-screen`. [The format](layout-format.md#automatic) has their
units and defaults.

Two cases have a better place than a setting:

- **A text that the design shortens with "…"**: list its test id under
  `may-shorten` in [`design.yaml`](../apps/shop/e2e/layout/design.yaml), with the lines
  it keeps. `text-fit` then still finds it when it is cut off sooner.
- **A larger size for one control**: use the spec rule
  [`min-size`](layout-format.md#rules), such as `min-size: size.touch`. A stricter
  `touch-target` is for a whole screen.

### Settings stay visible

Every setting needs a `why`. The report repeats it, and lists what the setting
held back:

```
~ set in map: overlap off for $pin: Stores in one street share a spot (3 findings held back)
    pin-4 and pin-7 overlap by 18 pt
    pin-7 and pin-9 overlap by 6 pt
    pin-9 and button "Search this area" overlap by 22 pt
```

Read the list, as a setting can hide more than you meant. Here, the last line is
a "Search this area" button drawn over a pin, which is a bug.

A check that is off on every screen is listed as "not checked". It never looks
like a pass.

### Setting, waiver or fix?

| The finding is | Do this |
|---|---|
| A bug | Fix the app |
| A bug that you fix later | Add a [waiver](../packages/README.md#waivers), which ends on a date |
| What the design wants | Add an `automatic` setting |
| Wrong about any app | [Fix the check](../packages/README.md#changing-it) |

If a coding agent works on your app, tell it to leave these settings alone. The
[guide](layout-oracle.md#use-it-with-a-coding-agent) has the text for your
`AGENTS.md`.

## Next

- [Run the oracle and read its report](layout-oracle.md)
- [Write a spec file](layout-format.md)
- [See the planted bugs](bugs.md)
