# Layout oracle (proof of concept)

Finds layout bugs on the screens that the e2e tests already visit, while those
tests stay unchanged and green. It is deterministic: no model and no baseline
images. Screenshots are only read for colours.

```
e2e run → saved screens → generic rules + cart.layout.yaml → findings
```

The cart, the catalog and the product page have a spec so far. Generic rules run on every screen.

It works on iOS and Android, with the same rules and the same spec files.

## Use

From `e2e/`, save the screens of a run. From here, check them, as often as you
like and without a simulator:

```bash
E2E_LAYOUT_DIR=.e2e/layout/my-run bun run test:android --workers 1   # in e2e/, or `bun run test` for iOS
bun run check ../../e2e/.e2e/layout/my-run                # here

bun run bugs none cart-row-overflow --layout .e2e/layout/bugs   # in e2e/
bun run score ../../e2e/.e2e/layout/bugs/*                      # here
```

`detection` compares a run with planted bugs to one without, and writes a
Markdown page with the tests, the bugs that were found and the false alarms. CI
adds it to the summary of each run, and to the pull request as a comment:

```bash
bun run --silent detection <run with bugs> <run without> > report.md   # here
```

`planted.yaml` says which finding proves each bug. Any other finding doesn't
count, so a bug is never found by accident. It fails when a test failed, a bug
was missed or there is a false alarm.

`report` writes the tests and the findings of one run as a Markdown page:

```bash
bun run --silent report ../../e2e/.e2e/layout/my-run > report.md   # here
```

In the report, findings of one rule on elements that differ only in a number or
a text are one problem, such as the prices of all product cards. The number in
the Layout column is how many problems that test came across, so one problem
can count for many tests.

`check` and `report` fail when there are findings. `report` also fails when no
screen was checked. Both list what they could **not** check, such as an id that
never appeared or a screen that never stopped moving. Those are never counted as
passes.

## Generic rules

`src/rules/generic.ts`. They hold for any app, so they never name an element.

| Rule | Finds |
|---|---|
| `off-screen` | Text or a control past the side of the screen, unless it scrolls sideways |
| `overlap` | Texts or controls drawn over each other |
| `touch-target` | A control under 24 × 24 pt, except the unnamed clear button that iOS draws inside a text field |
| `under-keyboard` | The keyboard over the field being typed in, unless the test scrolled since |
| `stuck-under-bar` | Content under the header or a sticky bar that no scrolling can bring out |
| `ragged-values` | Three or more rows of a label and a value, where the values line up on neither side |
| `text-fit` | Text that needs more room than its box has, so it is cut off or ends with "…" |
| `contrast` | Text, also in a field or as its hint, with a contrast under 4.5:1 against its background, as WCAG asks. Under 3:1 for what is inside a button on iOS |

Content passes under bars while it scrolls, so `stuck-under-bar` only looks at
the two places where scrolling can't help: content too short to scroll, and
content that has reached its end.

A test may fill a field and then scroll on with the keyboard still open. The
field keeps the focus, so it can end up behind the keyboard although nobody
types in it. Each capture therefore says if the test scrolled since the field
got the focus or text. If so, `under-keyboard` does not judge it, and a field
that was never saved without such a scroll is listed as not checked:

```
? not checked: under-keyboard (checkout-cvc): the test scrolled after typing in checkout-cvc
```

The keyboard is not part of the app. Besides its letter keys, iOS has a globe
and a microphone key (listed twice) that slide over the tab bar. They are
Buttons in a branch next to the one that holds the `Keyboard`, and they carry
the phone's language, so they are found by place: the whole branch up to the
highest ancestor of the `Keyboard` that lies in the lower three quarters of the
screen is left out. A branch that is as tall as the screen, or that holds a
field, a label or a button outside that area, is never taken, so the app's own
window and tab bar are still checked with the keyboard open.

### How `text-fit` knows what a text needs

A capture has the full text and its box, also when the phone shows "Gesamt…".
The rule works out how many lines the text takes in a box that wide, and
compares that with the height of the box. `design.yaml` says what it needs:

| Fact | Where it comes from |
|---|---|
| Sizes, weights, line heights | The app's `tokens.ts`, so there is no copy |
| Fonts | `fonts/`, the width of every character. One table per font, size and weight |
| The phone's text size | Android: saved with each screen. iOS: worked out from the line heights |
| Texts that may end with "…" | `may-shorten`, with the number of lines they keep |

A capture does not say which style a text has. Every style whose lines fill the
box is tried, and a text is reported only when it fits in none of them.

After adding a style or a font, make its table again, on a Mac:

```bash
swift scripts/font-widths.swift system 12/400 15/400 … > fonts/san-francisco.json
swift scripts/font-widths.swift Inter.ttf 15/400 … > fonts/inter.json
```

A style with a `fontFamily` also needs that name under `fonts` in `design.yaml`.

### How colours are read

Each capture comes with a screenshot, and the capture says where every element
is in it. The most common colour in a box is its background, and the next one is
its text: the edges of letters are blended, but their insides have one colour.
A spec's `background` leaves out what lies on top, such as the button on a bar.

Only elements in full view are read. A text over a photo, under a bar or behind
a sheet is skipped, and so is a disabled one, as in WCAG.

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
| `same-height` | Same height. For one-line texts: the same text size, with nothing cut |
| `min-size` | At least `width` × `height` |
| `aspect-ratio` | Width divided by height is `ratio` |
| `text-color`, `background` | The text in the box, or what fills it, has the colour `is` |

`is` names a colour in the app's `tokens.ts`. The screenshot shows whether the
screen is in light or dark mode, so one rule covers both:

```yaml
- background: [cart-checkout]
  is: primary
```

A control can have a colour for each state:

```yaml
- background: [$self]
  is: { default: surface, selected: primary }
```

The states are `selected`, `checked` and `disabled`, as the phone tells them to
screen readers. `default` is for every other state. A disabled control is only
checked when `disabled` has a colour, as apps often fade it.

- Elements are test ids. `name?` may be missing. Inside `each`, `price` means
  `cart-line-…-price`, `$self` the line itself, and `/cart-total` an element
  outside the line.
- `$screen`, `$header`, `$tab-bar` and `$keyboard` are areas of the system.
- Numbers are points on iOS and dp on Android, which mean the same here.
  Reports say "pt" for both.
- Write relations, not positions, so one file works on iOS and Android, at
  every screen size, in every language and at every text size. Ask of each
  rule: would a designer call it a bug if this broke?
- Write them from the design, not from `docs/bugs.md`, or the score only shows
  that we can find bugs we already know.

## How it captures

`withLayoutCapture` wraps the e2e engine in `e2e.config.ts`. It reads the
screen before every action except scrolling, and at the end of each test. It
first waits until the screen has held still for half a second, as iOS reports
leftovers of the previous screen until an animation ends.

- It takes its own captures, in agent-device's `raw` mode. e2e's captures trim
  every box to its visible part, so content that runs off-screen looks fine.
- A capture makes agent-device forget the element e2e was about to act on, so
  the wrapper answers `NODE_STALE` once and e2e finds it again.
- Captures keep everything agent-device reports, so a better rule or screen
  model can be tried on old runs.

- Android captures are rewritten to look like iOS ones (`src/android.ts`): only
  the app's own nodes, boxes in dp, the same kinds.

### Android trims boxes

Android reports only the visible part of a box, so an element never reaches
past the screen. What gives it away instead:

| Where the element is | What is left of its box |
|---|---|
| Completely past the right side | Its position, with no width |
| Partly past the right side | It ends exactly at the edge |
| Cut by its card | A sliver, which `touch-target` finds when under 24 |
| Partly scrolled away | It ends where the scroll view does, which says it has more to scroll to. Its size is then not checked |

This depends on `context.unstable_raw` and on how engines are put together in
e2e 0.27 and `@e2e-dev/mobile` 0.14. Check it when upgrading either.

## Changing it

| To | Change |
|---|---|
| Add a check for all screens | `src/rules/generic.ts` |
| Add a relation for spec files | `src/rules/relations.ts` |
| Change text styles, fonts, colours or what may be shortened | `design.yaml` |
| Plant another bug | `planted.yaml`, next to the steps in [`docs/bugs.md`](../../docs/bugs.md) |
| Read more from a capture | `src/screen.ts`, or `src/android.ts` for what Android does differently |

`samples/` holds a few saved screens for the rule tests. They are not a
baseline: the app is never compared with them. Add one for every false alarm
or missed bug:

```bash
bun run sample <run> "full cart" 18 cart-full-keyboard
```

## Limits

- Nothing looks at what an image shows, or at which font a text is in.
- On iOS, the text of a button is part of the button, and nothing says whether
  it is a text or an icon. `contrast` asks 3:1 there, as WCAG does for icons, so
  a label between 3:1 and 4.5:1 is only found on Android.
- `contrast` skips the field that is being typed in, and cannot see text in
  exactly the colour of its field. Large text may have 3:1 in WCAG, and is held
  to 4.5:1 here.
- Runs saved before screenshots were added have no colours to check.
- Only elements in the accessibility tree are seen. On iOS, a text
  inside a button usually needs a `testID` for that. On Android it does not.
- `text-fit` misses a text that would fit in another style with the same line
  height, and one that is less than 5% too wide. It skips texts with characters
  that are not in the font table, such as emoji.
- On iOS a box is reported whole when its container cuts it. That shows only
  when it then overlaps what comes next, or a spec says what it must be inside.
- `under-keyboard` needs the on-screen keyboard. A simulator with a hardware
  keyboard attached hides it, and the rule is then reported as not checked.
- A field that is covered while it is typed in is missed when the test scrolls
  before its next action, as the screen is only saved after that scroll.
- Runs saved before captures told about scrolls are checked as if there were
  none, so `under-keyboard` can give false alarms there.
- On Android, what runs past the left side is not seen: it is reported at 0.
- On Android, e2e fills fields without opening the keyboard, so
  `under-keyboard` is not checked there.
- Long content that starts under the header is not seen, as it looks the same as
  content that was scrolled there.
