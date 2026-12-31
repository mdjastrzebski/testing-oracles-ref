# The layout oracle

The layout oracle checks the layout and colours of every screen your tests
visit. It finds content that people can't see, read or reach.

| What people run into | What the oracle reports |
|---|---|
| <img src="https://github.com/user-attachments/assets/353b373b-9669-4c83-a86f-531961ae8ad0" width="200" alt="A German cart where the summary labels end in dots"><br>In German, the cart says "Gesamt…" | `text "Gesamtsumme" is cut off: it is 103.1 pt wide, in a box of 72 pt` |
| <img src="https://github.com/user-attachments/assets/8a370569-ce83-4ce5-acd9-b71e4c9aa119" width="200" alt="A product page where the row of sizes runs off the screen after 43"><br>Nobody can buy size 45 | `size-45 runs 107.7 pt past the side of the screen` |
| <img src="https://github.com/user-attachments/assets/f6593ae9-d2de-42e5-a682-389d98c9ad2b" width="200" alt="A cart in dark mode where the Total label is black on black"><br>In dark mode, "Total" disappears | `text "Total" is #141418 on #1A1A1F, a contrast of 1.06:1, under 4.5:1` |

The tests that visit these screens all pass.

## Use it

Run the tests as usual, and name a folder for the saved screens. Use a new
folder for each run.

```bash
cd apps/shop
E2E_LAYOUT_DIR=.e2e/layout/my-run bun run e2e
```

Then check the folder. This needs no simulator, and takes about 20 seconds for
the 240 screens of the whole suite.

```bash
bun run layout check .e2e/layout/my-run
```

For Android, run `bun run e2e:android --workers 1` in the first step. The
check is the same.

## Read the report

```
✗ text "Gesamtsumme" is cut off: it is 102.4 pt wide, in a box of 72 pt
    automatic check text-fit
    [P2] switch to German, then browse and check out, step 7, before tap
? not checked: under-keyboard: no field was being typed in
```

A `✗` is a finding: what is wrong, which rule says so, and where in which test
it was first seen. The `check` command fails when there is at least one. The
e2e run itself stays green.

A `?` is something the oracle could not judge, with the reason. Read these
too. A rule that never had a chance to run has not passed.

On GitHub, [CI](../apps/shop/e2e/README.md#ci) runs the tests with every planted bug on, and
once more without bugs. Its report shows that the tests pass, which bugs the
oracle found, and its false alarms. It is on the run's summary page and in a
comment on the pull request.

When you get a finding, it can mean one of four things:

- **The app is wrong.** Fix the app.
- **The design changed.** Update the rule in the spec file.
- **The design wants this.** [Adjust the automatic check](checks.md#turn-off-or-adjust-an-automatic-check)
  for that screen.
- **The oracle is wrong.** Write a small test of the layout and fix the rule. The
  [reference](../packages/README.md#changing-it) shows how.

## Use it with a coding agent

`check` prints text and exits with an error when there are findings, so an agent
can run it like any other check. Tell it how in your `AGENTS.md`:

```md
After a UI change, run the e2e tests that visit the screen with
`E2E_LAYOUT_DIR` set to a new folder, then run the layout oracle on that folder.
Fix each finding in the app. Don't change the oracle's rules or spec files to
make a finding go away. If a rule looks wrong, stop and ask.
Don't regenerate `apps/shop/e2e/layout/tokens.json` to make a check pass: a token
that changed is a design decision. Stop and ask.
Never add or change an `automatic` setting in a spec file, or a waiver in `apps/shop/e2e/layout/waivers.yaml`, unless you were asked to.
Report what is listed as "not checked".
```

The rule about spec files matters. An agent that may edit the rules can make the
check pass without fixing the app.

If your app has findings that you accept, the agent will try to fix them. Adjust
the check with an [`automatic` setting](checks.md#turn-off-or-adjust-an-automatic-check)
when the design wants it that way, or add a
[waiver](../packages/README.md#waivers) when you fix it later.

## How it works

```mermaid
flowchart LR
  A[Your e2e tests] -->|before each action| B[Saved screens]
  B --> C[Automatic checks]
  B --> D[Spec checks]
  C --> E[Findings and gaps]
  D --> E
```

**Saving screens.** A small wrapper around the test engine saves the screen before
each tap or typed text, and at the end of each test. It waits for the screen to
hold still first. A saved screen is a list of elements with their text and
position, plus a screenshot.

**Checking.** Most checks are arithmetic on positions. Two boxes share space,
or a button ends to the right of where the screen ends. The screenshot is used
for colours only and is never compared with an older one, so there are no
baseline images to approve.

**Reporting.** The same saved screens and rules always give the same answer.
No AI model is involved.

### Two kinds of checks

**Automatic checks** hold for any app, so they run on every screen. They find
content that is cut off, covered, off-screen, hard to read or hard to tap, and
amounts that don't line up.

**Spec checks** hold for your design. No general check knows that your Checkout
button is blue, so a short spec file says it:

```yaml
rules:
  checkout: { expect: $checkout, inside: $summary, background: color.primary }
```

[Automatic checks and spec checks](checks.md) lists every automatic
check, and shows how to turn one off or adjust it for an unusual screen. The shop has specs
for its [cart](../apps/shop/e2e/layout/specs/cart.layout.yaml),
[catalog](../apps/shop/e2e/layout/specs/catalog.layout.yaml) and
[product page](../apps/shop/e2e/layout/specs/product.layout.yaml).

### How it finds text that is cut off

When a phone shows "Gesamt…", it still reports the full word. Nothing in the
data says that anything is missing.

The oracle works it out instead. It knows how wide each
character is in the app's fonts. From that it works out the room a text needs at
the current text size, and compares it with the box. Text that a design shortens
on purpose, such as a long product name, can be listed as an exception.

## Results

On 2026-12-17, all 30 e2e tests passed with all [planted bugs](bugs.md)
enabled and again with none enabled. We ran both suites on an iPhone 17e
(iOS 27.2) and the `shop_e2e_api36` emulator (Android 16).

| | iOS | Android |
|---|---|---|
| Planted layout bugs found | 19 of 19 | 16 of 16 |
| Planted colour bugs found | 8 of 8 | 8 of 8 |
| Findings with no bugs planted, whole suite | 0 on 238 screens | 0 on 240 screens |

The automatic checks alone found 18 of the 27 bugs on iOS and 15 of the 24 on
Android. The other 9 need a spec. We measured this on 2026-12-30, on the
saved screens of a later run, from 2026-12-18. It had no findings on the 470
screens without planted bugs.

Three layout bugs don't show on Android and are excluded from its score.
Each counted bug had a matching finding. Neither run with planted bugs had
unexplained findings.

In each iOS run, three captures showed Safari's password prompt. The oracle
listed them as gaps and counted only Shop screens.

iOS had six false alarms before we fixed the rules behind them. Four were about
parts that belong to iOS, such as the keys of its keyboard. The other two were
about content that the test had scrolled away.

The same people planted the bugs and wrote the rules, so this score is a best
case. The oracle also found bugs that nobody planted:

- The sign-in, sign-up and review sheets opened with their first content partly
  under the header.
- The main blue, the low-stock orange and the cart badge had less contrast than
  the accessibility guideline WCAG asks for.

Both are fixed in the app.

## What it can't see

- What a picture shows, or whether a text is true. It measures boxes, text and
  colours.
- Screens that no test visits.
- Elements hidden from screen readers. The oracle reads the same list they do.
- A covered field on Android, as the tests fill fields there without opening
  the keyboard.

The reference has the [complete list of limits](../packages/README.md#limits).

## Use it in your own app

The oracle is not published yet. You can copy `packages/` and `apps/shop/e2e/layout/`
and adapt them, if your app has e2e mobile tests. The packages, `core`,
`adapter-agent-device` and `cli`, know nothing of the shop. The files in
`apps/shop/e2e/layout/` are the shop's own:

1. Wrap the engine and add the reporter, as in
   [`e2e.config.ts`](../apps/shop/e2e.config.ts).
2. Optional: describe your design, for the check on cut-off text and for the
   tokens in spec files. The other automatic checks run without it. A coding agent
   can do this step with the [`create-layout-design`
   skill](../packages/cli/skills/create-layout-design/SKILL.md). By hand,
   write your design tokens to `tokens.json` in the W3C Design Tokens format,
   with a script like the shop's
   [`export-tokens.ts`](../apps/shop/scripts/export-tokens.ts): colours for
   each scheme, lengths, and text styles. Commit the file, and have CI run the
   script with `--check`. Name your fonts in
   [`design.yaml`](../apps/shop/e2e/layout/design.yaml).
3. Replace the files in `specs/` with your own. Begin with none: the automatic
   checks already run. A coding agent can write them from a saved run with the
   [`create-layout-spec` skill](../packages/cli/skills/create-layout-spec/SKILL.md).
   It lists what looks like a bug instead of making it a rule.

The capture relies on parts of e2e that may change between versions, so check it
when you upgrade. The adapter's README explains [which
parts](../packages/adapter-agent-device/README.md#how-it-captures).

A prototype [reads web pages](../packages/adapter-dom/README.md). For
another source of UI, such as another test tool, [write an
adapter](../packages/core/README.md#write-an-adapter). The checks stay the
same.

## Next

- [Switch on a planted bug](bugs.md) and see if the oracle finds it
- [See what each check finds, and adjust one](checks.md)
- [Write a spec file](layout-format.md)
- [See how an oracle differs from assertions and screenshots](about-oracles.md)
