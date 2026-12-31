# The layout spec format (v0)

A `*.layout.yaml` file says what one screen, or a part of one, must look like.
It holds only what is specific to the design. Overlaps, cut-off text and other
problems that are wrong in any app are found by the
[automatic checks](checks.md#automatic-checks), without a spec.

```yaml
version: 0
name: cart
precondition: { visible: $summary }

elements:
  $list: { test-id: "cart-list", scrolls: true }
  $summary: { test-id: "cart-summary" }
  $discount?: { test-id: "cart-discount" }
  $total: { test-id: "cart-total" }
  $checkout: { test-id: "cart-checkout" }
  $line: { test-id: "cart-line-{key}" }
  $line.remove: { test-id-suffix: "remove" }   # cart-line-{key}-remove

rules:
  amounts-line-up: { column: [$discount, $total], align: end }
  checkout: { expect: $checkout, inside: $summary, background: color.primary, min-size: size.touch }
  remove-is-tappable: { expect: $line.remove, min-size: size.touch, why: Apple's minimum touch target }
```

| Looks like | Is |
|---|---|
| `$total` | An element on the screen |
| `"cart-total"` | A test id in the app |
| `color.primary`, `space.sm`, `size.touch` | A value from the app's design tokens, in [`tokens.json`](../apps/shop/e2e/layout/tokens.json) |
| `amounts-line-up` | A rule id. Reports list `cart/amounts-line-up (column)` and `cart/amounts-line-up (align)` |

## `name` and `precondition`

`name` is a label for reports. It can't be the name of an automatic check, such as `overlap`. `precondition` decides where the file applies:
on every saved screen where its `visible` elements are all visible and none of
its `absent` ones are. Each takes one element or a list. Other screens are
skipped, which is not a failure. Several files can apply to one screen.

Pick an element that is always there, and on no other screen.

## `state-of`

A screen that changes with what it shows, such as a product that is in stock or
sold out, gets one file for what it always has and one for each state:

```yaml
name: product-sold-out
state-of: product
precondition: { visible: [$bar, $notify-me], absent: $add-to-cart }
```

A state file declares again each element it uses. Its required elements are
required only in that state. When a screen matches the file it is a state of
and none of its states, the report lists a gap: "product is in a state that no
spec describes". A state that no screen showed is listed as never seen, like
any other file.

## `elements`

| Written as | Means |
|---|---|
| `$total` | Required. It is a failure when it is missing |
| `$discount?` | Optional. Only `presence` counts its absence. Write the `?` only here, not in rules |
| `{key}` in a test id | A repeated element. There can be any number of them, also none |
| `$line.remove: { test-id-suffix: "remove" }` | A part of the repeated element `$line`: its test id is the line's, a dash and `remove`. Each line must have it, unless it has a `?` |
| `scrolls: true` | What is inside can be scrolled out of view. Not for a repeated element (`{key}`) |

`cart-line-{key}` also fits `cart-line-p13-remove`, and keys can have dashes,
such as `p01-M`. An id is a part when it is a line's id on the screen, a dash and
a declared `test-id-suffix`. An id that is the start of a part on the screen
is a line. Otherwise an id that ends in a dash and a declared `test-id-suffix`
is a part of a line that is not on the screen, and any other id that fits is a
line. So declare every part, even if no rule uses it. Two `test-id-suffix`
values where one ends in the other, such as `value` and `quantity-value`, are
refused. A screen that shows a part inside
another line is reported as a spec error.

An id declared as an element of its own, such as `size-error` next to
`size-{key}`, is no repeated element. When an id fits two repeated elements,
such as `card-{key}` and `card-promo-{key}`, it counts only as the narrower one.

Parts of the phone need no declaration: `$system.screen`, `$system.header`,
`$system.tab-bar` and `$system.keyboard`.

## `automatic`

Changes the [automatic checks](checks.md#automatic-checks) on the screens where
this file applies. [Turn off or adjust an automatic
check](checks.md#turn-off-or-adjust-an-automatic-check) shows when to use it.

```yaml
automatic:
  overlap: { on: $pin, enabled: false, why: Stores in one street share a spot }
  touch-target:
    - { min: size.touch, why: This screen is used with gloves on }
    - { on: $info, min: 24, why: The info icon is secondary }
```

| Field | Means |
|---|---|
| `why` | Required. The report shows it |
| `on` | The elements it is about, one or a list. Without it, the whole screen |
| `enabled: false` | The check is off |
| `enabled: true` | The check is on for these elements, when it is off for the screen |
| `min`, `allow` | Another limit, for the checks below |

| Check | Limit | Unit | Default |
|---|---|---|---|
| `touch-target` | `min` | Points or a size token | 24 |
| `contrast` | `min` | A ratio from 1 to 21 | 4.5, or 3 for large text and icons |
| `overlap` | `allow` | Points or a size token | 1 |
| `off-screen` | `allow` | Points or a size token | 1 |

Here, `text-fit`, `stuck-under-bar`, `under-keyboard` and `ragged-values` can only
be on or off. For a text that the design shortens with "…", don't turn `text-fit`
off: list the text under `may-shorten` in
[`design.yaml`](../apps/shop/e2e/layout/design.yaml), with the lines it keeps.

**What `on` covers.** The element, and what is in it or drawn on it, such as the
label of a pin. A dialog over the element is not covered. For a part of a
repeated element, use its name, such as `$line.remove`.

**Which setting wins.** When several fit, the closest one decides:

1. The one that names the element.
2. The one that names the closest element around it.
3. The one for the whole screen.

When two are equally close, a file with `state-of` wins over the screen's file.
Any other two files that set the same check differently, for the same element or
for the whole screen, are a spec error.

`overlap` and `stuck-under-bar` look at two elements, and each can have a setting.
The check is skipped when either one is off.

`allow` for `off-screen` is about elements that are partly in view. One that is
completely past the edge is always reported.

**On Android**, `off-screen` often can't tell how far an element runs past the
edge. `allow` doesn't help there, so use `enabled: false`.

`rules` can be left out of a file that has `automatic`.

## `rules`

A rule has an id, the elements, and what must be true of them. `why` is
optional, and is added to the report. A rule about a part of a repeated element
is checked for each one, and can also name elements outside it.

**Arrangement.** The order of the list matters.

| Rule | Means |
|---|---|
| `column: [$a, $b]` | Each is below the previous one. All share a horizontal span |
| `row: [$a, $b]` | Each is to the right of the previous one. All share a vertical span |

The shared span must have positive length. For example, a row fails if one
button wraps to the next line, even with no `align` setting. Add `align` to
require matching edges or centres too. Both arrangements accept these settings.

| Setting | Means |
|---|---|
| `align` | In a column `start`, `end` or `center-x`. In a row `top`, `bottom` or `center-y` |
| `gap: space.sm` or `gap: 8` | Exactly this much space between neighbours |
| `gap: { min: space.sm, max: space.lg }` | Each gap is within these bounds. Either bound may be omitted |
| `gap: equal` | All gaps are equal. Requires at least three elements |
| `gap: { equal: true, min: space.sm }` | Equal gaps with a minimum. A maximum also works |

Gaps are measured edge to edge along the row or column. An absent optional
element leaves its neighbours next to each other. The oracle checks bounds
even when only one gap remains. Each bound and the difference between the
largest and smallest gaps allow one point of rounding.

**Other checks** start with `expect` for one element or a list. Include one or
more of these assertions in the same rule.

| Check | Means |
|---|---|
| `align: end` | Edges or centres line up. Any of the six values above |
| `inside: $summary` | Each is completely inside the other |
| `same: size`, `same: height` | They are equally large. For one-line texts, the same height means the same text size with nothing cut |
| `min-size: size.touch` | At least this wide and high. Also `{ width: 120, height: size.touch }` |
| `aspect-ratio: 1` | Width divided by height |
| `background: color.primary` | What fills the element |
| `text-color: color.text` | The text or icon in it |
| `presence: together` | All listed elements are present, or all are missing |
| `presence: one` | Exactly one listed element is present |
| `scales-with-text: true` | Each grows with the phone's text size. It compares the element across the screens of a run, and fails when it is as high at the largest text size as at the smallest. A run with one text size leaves it unchecked |

Presence checks need at least two elements. For example:

```yaml
stepper: { expect: [$decrease, $quantity, $increase], presence: together }
purchase-action: { expect: [$add-to-cart, $notify-me], presence: one }
```

When the elements belong to different states of a screen, a file for each state
says more (see `state-of`).

Declare alternatives with `?`. A required element still fails its own declaration
when absent. Presence counts that absence separately. A duplicate id, a box
scrolled out of view, a missing part of a clipped item or an unavailable
system region leaves the presence check unjudged. The same applies when
another capture shows the missing element inside a scrolling container, unless
elements that were above and below it there are in full view.

Colours can differ by state: `background: { default: color.surface, selected: color.primary }`.
The states are `selected`, `checked` and `disabled`. A disabled element is only
checked when `disabled` has a colour.

When it only matters that a state stands out, say so instead:
`background: { differs-by-state: [default, selected] }`. It passes with any two
colours that can be told apart, so a new brand colour needs no change to the
spec. It needs an element in each state on the screen, such as a row of chips
with one selected.

Sizes are tokens or numbers, in points on iOS and dp on Android. Differences of
up to 1 are ignored.

## Results

| Result | When |
|---|---|
| Passed | It was checked, and it is right |
| Failed | It was checked and is wrong, or a required element is missing |
| Not checked | It could not be judged, such as an element that is scrolled away |

Each check needs certain edges of an element to be real: `inside`, `min-size`,
`aspect-ratio` and `same` all four, `align` the one it compares, `column`, `row`
and `gap` those where neighbours meet. Colours need the element whole, in view
and not covered. An element that is cut where a check needs it is not checked,
and the reason names what cut it. It can still fail `inside`, and `align:
start` or `end` when cut sideways, because what is seen is wrong. A pass on such
an element is not complete, so it is listed as unchecked until another screen
shows the element whole. The container of `inside` must have all its edges.

Each assertion has its own result. Its name combines the spec, rule id and
assertion key, such as `cart/checkout (inside)`. Adding or reordering other
assertions leaves that name unchanged. Without a screenshot the oracle can
still check containment and size while listing `cart/checkout (background)`
as unchecked.

One failure on any screen fails the assertion. An assertion is listed as
unchecked when no screen could judge all of it. Repeated items are judged
individually across screens. The ones that no screen could judge are listed by
name, such as `cart/remove-is-tappable (min-size) (cart-line-p13)`. If that is all of them,
only the assertion is listed.

A missing element is "not checked" when other screens of the same run show it
inside a container with `scrolls: true`, as it may be scrolled out of view. If it
was never there in the whole run, it fails: it is gone, or its test id is wrong.
It also fails when an element that was above it in the container and one that
was below it are both in full view, as it can't be scrolled away between them.

## Check a file

```bash
bun run layout validate   # in apps/shop, needs no run or simulator
```

It finds unknown elements, tokens, checks and settings. It can't know whether a
test id exists in the app. That shows in the first run.

## Writing good rules

- Ask of each rule: would a designer call it a bug if this broke?
- Write relations, not positions, so one file works on every phone, in every
  language and at every text size.
- Name the purpose: `promo-error-looks-like-error`, not `promo-error-is-red`.
- Keep an id when the details of a rule change.

## Not in v0

`align: baseline`, finding elements by label or role, groups, waivers and
conditions per platform. `start` is always left and `end` right, as saved
screens don't say when a language runs from right to left.
