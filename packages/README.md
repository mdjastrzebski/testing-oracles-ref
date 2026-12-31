# Layout oracle (proof of concept)

Finds layout bugs on the screens that the e2e tests already visit, while those
tests stay unchanged and green. It is deterministic: no model and no baseline
images. Screenshots are only read for colours.

```
e2e run → saved screens → UI trees → automatic checks + cart.layout.yaml → findings
```

The cart, the catalog and the product page have a spec so far. Automatic checks run on every screen.

It works on iOS and Android, with the same rules and the same spec files. A
prototype reads web pages too.

## Packages

| Folder | Package | What it does |
|---|---|---|
| [`core`](core/README.md) | `@layout-oracle/core` | The UI tree format, the contract of the adapters, the checks, specs, waivers and reports |
| [`adapter-agent-device`](adapter-agent-device/README.md) | `@layout-oracle/adapter-agent-device` | Saves the screens during an e2e run, and translates them to UI trees |
| [`adapter-dom`](adapter-dom/README.md) | `@layout-oracle/adapter-dom` | A prototype: saves what a web page shows, through Playwright, and translates it to UI trees |
| [`cli`](cli/README.md) | `@layout-oracle/cli` | The commands. It picks the adapter for a run |

The core never imports an adapter, so a new source of UI needs only a new
adapter. A test fails when an import breaks this. The packages are private for
now.

## The files of an app

What the oracle knows of an app is not in the packages. The shop has it next to
its tests, in `apps/shop/e2e/layout/`: `specs/`, `design.yaml`, `tokens.json`,
`fonts/`, `waivers.yaml` and `planted.yaml`. The shop's `layout` script starts the
CLI with these files. This page names them without the folder.

## Use

In `apps/shop/`, save the screens of a run. Then check them, as often as you like
and without a simulator:

```bash
E2E_LAYOUT_DIR=.e2e/layout/my-run bun run e2e:android --workers 1   # or `bun run e2e` for iOS
bun run layout check .e2e/layout/my-run

bun run e2e:bugs none cart-row-overflow --layout .e2e/layout/bugs
bun run layout score .e2e/layout/bugs/*
```

`detection` compares a run with planted bugs to one without, and writes a
Markdown page with the tests, the bugs that were found and the false alarms. CI
adds it to the summary of each run, and to the pull request as a comment:

```bash
bun run --silent layout detection <run with bugs> <run without> > report.md
```

`translate` saves the UI trees of a run in its `ui-tree/`, to look at what the
checks see. No check needs that: each one translates the run again, so a better
adapter can be tried on old runs, and leaves `ui-tree/` alone:

```bash
bun run layout translate .e2e/layout/my-run
```

`planted.yaml` says which finding proves each bug. Any other finding doesn't
count, so a bug is never found by accident. It fails when a test failed, a bug
was missed or there is a false alarm.

`report` writes the tests and the findings of one run as a Markdown page:

```bash
bun run --silent layout report .e2e/layout/my-run > report.md
```

In the report, findings of one rule on elements that differ only in a number or
a text are one problem, such as the prices of all product cards. The number in
the Layout column is how many problems that test came across, so one problem
can count for many tests.

`check` and `report` fail when there are findings. `report` also fails when no
screen was checked. Both list what they could **not** check, such as an id that
never appeared or a screen that never stopped moving. Those are never counted as
passes.

### Waivers

A finding the team accepts for now goes in [`waivers.yaml`](../apps/shop/e2e/layout/waivers.yaml):

```yaml
- rule: cart/summary-column       # or one check of it: "cart/summary-column (gap)"
  on: cart-line-*-price           # an element of the finding; * is any text
  why: the summary is redesigned in #123
  until: 2027-03-01               # at most 180 days ahead
```

All four fields are needed, and a bare `*` in `on` is refused. The rule still
runs. `check` and `report` list waived findings under "waived" and don't fail on
them. After `until`, the finding counts again and the waiver is listed as
expired. A waiver that matched no finding fails `check`, as it would hide the
next finding of its rule. `validate` checks the file and that each rule exists.
`detection` ignores waivers: a waived finding still counts as a false alarm
there, and the page lists it under "waived".

## Automatic checks

`core/src/layout/rules/`, listed in `automatic.ts`. They hold for any app, so
they never name an element. [Automatic checks and spec
checks](../docs/checks.md) introduces them. This is what each one reports and
allows:

| Check | Reports | Allows |
|---|---|---|
| `off-screen` | Text or a control past the side or the bottom of the screen | Content that scrolls there. On iOS, a sheet that is partly open, and what waits below the screen (see [Limits](#limits)) |
| `overlap` | Texts or controls drawn over each other | A count, such as 3 or 99+, on the corner of a control |
| `touch-target` | A control under 24 × 24 pt | The unnamed clear button that iOS draws inside a text field |
| `under-keyboard` | The keyboard over the field being typed in | A field that the test scrolled away from |
| `stuck-under-bar` | Content under the header, a sticky bar or a floating button that no scrolling can bring out | A floating button that leaves the middle of the content free, or that the content can scroll out from under. A button of a dialog or a menu |
| `ragged-values` | Three or more rows of a label and a value, mostly amounts of money, where the values line up on neither side | Values that are not amounts, such as a name or a date |
| `text-fit` | Text that needs more room than its box has, so it is cut off or ends with "…" | What `may-shorten` in `design.yaml` lists |
| `contrast` | Text, also in a field or as its hint, with a contrast under 4.5:1 | 3:1 for large text, and for what is inside a button on iOS. Anything that is disabled |

A spec file can [turn a check off or change its
limit](../docs/layout-format.md#automatic). `core/src/layout/settings.ts` runs
such a check with and without the setting, to list what the setting held back.

Large text is 24 pt, or 18.66 pt in bold, as in WCAG, before the phone's text
size setting. A capture doesn't say the
style of a text, and padding makes the box of a small text as high as that of a
large one. So a text gets 3:1 only when its box is as wide as the text on one
line of the large style, and no smaller style fills the height of the box. A
smaller style doesn't fill it when the text is too short to wrap to that many of
its lines. A large title that is stretched wider than its text, or that wraps, is
held to 4.5:1.

`touch-target` leaves out WCAG's exception for a small control with enough space
around it. That exception would allow the planted 20 pt "−" button, which is hard
to tap.

On iOS, the keyboard's reported frame starts 16 pt below the rounded top that
people see, unless it shows suggestions. The adapter adds that part.

Content passes under bars while it scrolls, so `stuck-under-bar` only looks at
the two places where scrolling can't help: content too short to scroll, and
content that has reached its end.

A floating button is a control over the scroll view that is less than half as
tall as it. One in a view that is more than twice as wide or as tall as itself is
part of a dialog, a menu or an overlay, and is not counted. So a floating button
in a large see-through view is missed.

A test may fill a field and then scroll on with the keyboard still open. The
field keeps the focus, so it can end up behind the keyboard although nobody
types in it. Each capture therefore says if the test scrolled since the field
got the focus or text. If so, `under-keyboard` does not judge it, and a field
that was never saved without such a scroll is listed as not checked:

```
? not checked: under-keyboard (checkout-cvc): the test scrolled after typing in checkout-cvc
```

On iOS, `ios-app-label` in `design.yaml` names the app as it appears on the
root Application node. If the root names another app, the report lists a gap
for that step. Captures without a root label are still checked. Omit the
setting to check all iOS captures. Android uses each node's bundle id.

### How `text-fit` knows what a text needs

A capture has the full text and its box, also when the phone shows "Gesamt…".
The rule works out how many lines the text takes in a box that wide, and
compares that with the height of the box. `design.yaml` says what it needs, and
without fonts there the rule is listed as not checked:

| Fact | Where it comes from |
|---|---|
| Sizes, weights, line heights | `tokens.json`, which the app writes from its `tokens.ts` |
| Fonts | `fonts/`, the width of every character. One table per font, size and weight |
| The phone's text size | Saved with each screen. iOS runs saved before capture version 2 don't have it, so it is worked out from the line heights |
| Texts that may end with "…" | `may-shorten`, with the number of lines they keep |

A capture does not say which style a text has. Every style whose lines fill the
box is tried, and a text is reported only when it fits in none of them.

The text size has to be saved. Working it out from the line heights goes wrong
when many texts on a screen are cut off: their boxes fill no style, or the wrong
one. At a large text size the cart's six cut summary rows outvoted its other
texts, and their 22 pt passed for a smaller size, at which the text fits. The
e2e tests therefore change the phone's own setting, also on iOS, and never start
the app at a size of its own.

A source that measures its texts, such as a browser, gives `textMetrics`. The
check then compares what a text needs with what its box has, and needs no font.

### Findings carry data

Each finding has a `message` for people and `data` with what the rule measured,
such as `{ smallest: { between: [cart-subtotal, cart-shipping], measured: 2 } }`
for a gap. `planted.yaml` matches on `data`, so a message can be reworded
without changing which bugs count as found. Each rule documents its fields next
to its code.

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

A source that knows the exact colours and the size of a text gives them in
`style`. Those count before the screenshot, and `contrast` and the colours of a
spec then work without one.

## Design tokens

`tokens.json` holds the app's colours for each scheme, its lengths and its text
styles, in the [W3C Design Tokens](https://www.designtokens.org/tr/drafts/format/)
format. The format gives a line height as a multiple of the font size, which is
enough for `text-fit`. The shop writes the file from its `tokens.ts` with
`apps/shop/scripts/export-tokens.ts`, one token per line, and CI fails when the
committed file is behind. The message names each token with its old and new
value.

The oracle reads the copy, not the app's code. A token that changed in the app
then shows as a change to review, where before the oracle took the new value
and could not see it. Don't regenerate the file to make a check pass: stop and
ask.

## Spec files

`specs/*.layout.yaml` say what is specific to one screen. [The layout spec
format](../docs/layout-format.md) explains how to read and write them.
Check them without a run or a simulator:

```bash
bun run layout validate
```

The screenshot shows whether the screen is in light or dark mode, so a rule
with a colour covers both. Reports say "pt" for points on iOS, dp on Android and
CSS px on the web.

## What a screen shows of each element

`core/src/layout/screen.ts` works out once per screen what it shows of every
element, so each rule judges it the same way:

| Field | Values |
|---|---|
| `state` | `whole`, `clipped` (a scroll view, its card or the screen cuts it), `scrolled-away`, `covered` (a bar, the keyboard, a sheet or another element), `absent` |
| `trusted` | Which of its left, right, top and bottom are real edges |
| `cause` | The scroll view, bar, screen or element behind it |

Each check says what it needs: `inside`, `min-size`, `aspect-ratio` and `same`
all four edges, `align` the edge it compares, `column`, `row` and `gap` the
edges where neighbours meet, the colour checks, `contrast` and `text-fit` a
whole element. A need that is not met gives "not checked", with the cause. What
is seen of an element can already be wrong: one that sticks out of its
container, or a start or end edge that a sideways cut moved past the others.
Such a finding stands, and a pass is not complete. Reports group what was not
checked by cause.

How a platform reports boxes is only known in the adapter, which turns it into
facts in the [UI tree](core/README.md). Rules never ask which platform a screen
is from. Only the fonts and the text size depend on it. The adapter's README says
[how it captures](adapter-agent-device/README.md#how-it-captures) and [how it
translates](adapter-agent-device/README.md#how-it-translates).

## Changing it

| To | Change |
|---|---|
| Add a check for all screens | `core/src/layout/rules/generic.ts`, and `LIMITS` in `spec.ts` if a spec may change its limit |
| Add a check for spec files | `core/src/layout/rules/relations.ts`, then `spec.ts` to read it and `spec-rules.ts` to run it |
| Change text styles, colours or lengths | The app's tokens, then `bun run --cwd apps/shop export-tokens` |
| Change fonts or what may be shortened | `design.yaml` |
| Create the design or the specs of another app | [The skills for a coding agent](cli/README.md#skills-for-a-coding-agent) |
| Plant another bug | `planted.yaml`, next to the steps in [`docs/bugs.md`](../docs/bugs.md) |
| Change what counts as visible | `core/src/layout/screen.ts` |
| Read more from a capture | `adapter-agent-device/src/translate.ts`, or `android.ts` for what Android does differently. For a web page, `adapter-dom/src/` |
| Check another source of UI | [A new adapter](core/README.md#write-an-adapter), and `cli/src/adapters.ts` |

Test a check with a small UI tree that is written by hand, as in
`core/tests/rules.test.ts`. A false alarm or a missed bug gets such a test too. When
it comes from how a phone reports a screen, copy the few nodes that matter from the
capture to a test of the adapter.

A full capture is only for a new type of input, such as a new version of
agent-device. There is one for each type so far, and they are not a baseline: the
app is never compared with them.

```bash
bun run layout sample <run> "full cart" 18 android-cart
```

In the root of the repo, `bun run test` runs the tests of all packages. Those of
`adapter-dom` need [a browser](adapter-dom/README.md#tests).

## Limits

What the checks can't see. [Known gaps](../docs/known-gaps.md) lists what is still to
fix in the code.

- Nothing looks at what an image shows, or at which font a text is in.
- On iOS, the text of a button is part of the button, and nothing says whether
  it is a text or an icon. `contrast` asks 3:1 there, as WCAG does for icons, so
  a label between 3:1 and 4.5:1 is only found on Android.
- `contrast` skips the field that is being typed in, and cannot see text in
  exactly the colour of its field.
- Runs saved before screenshots were added have no colours to check.
- Only elements in the accessibility tree are seen. On iOS, a text
  inside a button usually needs a `testID` for that. On Android it does not.
- `text-fit` misses a text that would fit in another style with the same line
  height, and one that is less than 5% too wide. It skips texts with characters
  that are not in the font table, such as emoji.
- On iOS a box is reported whole when its container cuts it. That shows only
  when it then overlaps what comes next, or a spec says what it must be inside.
- The rounded top of the keyboard was measured on iOS 27. On iOS 18 and older,
  up to 17 pt above the keyboard would count as covered.
- `under-keyboard` needs the on-screen keyboard. A simulator with a hardware
  keyboard attached hides it, and the rule is then reported as not checked.
- A field that is covered while it is typed in is missed when the test scrolls
  before its next action, as the screen is only saved after that scroll.
- Runs saved before captures told about scrolls are checked as if there were
  none, so `under-keyboard` can give false alarms there.
- On iOS, content that is cut by the bottom of the screen is not reported in a
  view that is at least a quarter as tall as the screen, goes on past the bottom
  and starts more than a tenth of the way down, but not right below the header:
  a sheet that can be dragged up looks the same. Neither is any content in a
  system sheet that is not open all the way.
- On iOS, content that is completely below the screen is only reported when its
  page goes on past the bottom too. Else it looks the same as a message or a
  button that waits there to slide in.
- No bug is planted for content past the bottom of the screen or under a floating
  button, as the shop has no such layout. Only screens made up for the tests
  cover these two, so expect more false alarms and missed bugs there.
- On Android, what runs past the left side is not seen: it is reported at 0.
  Content past the bottom is only seen when it is completely below the screen,
  and is then also reported in a sheet that is partly open.
- On Android, e2e fills fields without opening the keyboard, so
  `under-keyboard` is not checked there.
- Long content that starts under the header is not seen, as it looks the same as
  content that was scrolled there.
