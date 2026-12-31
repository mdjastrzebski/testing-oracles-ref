---
name: create-layout-spec
description: Writes or updates *.layout.yaml spec files for the layout oracle from a saved e2e run and the app's code, and reviews the captured layout first so that bugs do not become rules. Use when the user wants layout specs or rules for a screen.
---

# Write layout specs for the layout oracle

A spec says what a screen must look like. A saved run shows what it looks like
today, and today's layout can be wrong. So a run tells you what to ask, and never
proves that a rule is right. The code of the screen can have the same mistake.

The format, with all checks, is in [`layout-format.md`](../../../../docs/layout-format.md).
Read it first. Run all commands in the folder with the layout files, the one with
`design.yaml` or `specs/`, or with the app's own script if it has one, such as
`bun run layout check <run>`.

## 1. Get a saved run

1. Use the newest run that shows the screens the user asked for. A run is a folder
   with a `run.json`.
2. Without one, run the e2e tests that visit those screens, with
   `E2E_LAYOUT_DIR` set. When no test visits a screen, say so, and offer to write
   one or to use `e2e explore`. An exploration takes another path each time, so it
   is good for a first spec and not for CI.
3. List the states that the run shows: empty and full, error, selected, disabled,
   light and dark, short and long texts, languages, text sizes. List those that it
   does not show. You can't review what no screen shows.

## 2. Look at what is already found

Run `check <run>`. If there are specs, keep them and only add to them. The
[automatic checks](../../../../docs/checks.md#automatic-checks) find overlaps, cut-off
text, low contrast and more on every screen. Report what they find, and write no
rule for the same problem.

## 3. Draft candidates

Run `translate <run>`. It writes each screen as a UI tree in `ui-tree/` of the run, with
test IDs, places and texts, and some runs have colours in it too. A short script that
prints one line for each element makes them easy to read. Read these, the
screenshots, the code of the screen, its shared components, and the tokens.

Draft 5 to 15 candidates for each screen. Ask of each: would a designer call it a
bug if this broke? Useful ones are the order and edges of what belongs together,
even gaps, what is inside what, the size of what people tap, the colour of what has
a meaning, and that a selected item stands out.

Write relations, not positions. Leave out what only one phone, language or text
size makes true.

## 4. Review each candidate

Look for evidence that does not come from the screen or from the line of code that
draws it:

- **Tokens.** Is the value a token? Does the name of the token fit the use? A
  warning in the colour for success does not.
- **Shared components.** Does this place override what the component does elsewhere?
- **Siblings.** Compare similar rows, gaps and buttons, on this screen and others.
  One that differs from all others, with an offset, colour or size of its own,
  needs a reason.
- **States.** Compare the same element in light and dark, selected and not, with
  short and long text. A state that the code sets but the screen does not show is
  suspicious.
- **Pictures.** Compare the same picture on two screens. A UI tree has only its box,
  so look at the screenshot for one that is stretched. Put screenshots side by side.
- **The screenshot as a whole.** What would a designer question?

Then put each candidate in one group:

| Group | When | Do |
|---|---|---|
| Rule | Independent evidence supports it, and the screen agrees | Write it |
| Possible bug | Independent evidence speaks against the screen or the code | Write no rule. Report it with the rule you would write |
| Question | Only the screen, or one line of code, supports it | Write no rule. Ask |

That the code and the screen agree is no evidence, as one draws the other. This
includes plain numbers such as a picture's shape or a fixed width. A comment, a
design file or an answer from the user is evidence.

One exception: that something is where any design would want it, such as a button in
its bar or an error below its field, needs no question. Write it without numbers.

## 5. Write the rules

One file for each screen, in `specs/<screen>.layout.yaml`. Use a file with
`state-of` for each state that has elements of its own. Say in a comment where the
expectation comes from, when the rule does not show it.

```yaml
version: 0
name: booking
precondition: { visible: $confirm }

elements:
  $page: { test-id: "booking-page", scrolls: true }
  $title: { test-id: "booking-title" }
  $dates: { test-id: "booking-dates" }
  $confirm: { test-id: "booking-confirm" }

rules:
  # Every page of the app has one left edge for its texts.
  texts-line-up: { column: [$title, $dates], align: start }
  # The main action of each page has this colour.
  confirm-is-main-action: { expect: $confirm, background: color.primary, min-size: size.touch }
```

- Use a token name when the token is the reason, such as `space.sm` for a gap. Use
  names from `design.yaml` only. Without a design, use the
  [`create-layout-design` skill](../create-layout-design/SKILL.md) first, or write
  rules without tokens.
- When it only matters that a state stands out, use `differs-by-state`, not colours.
- A rule about `selected` needs a run whose UI trees have that state. Some apps don't
  pass it on to the browser or the phone, which is a bug too: screen readers miss it.
- Declare all parts of a repeated element again in each file that uses it.
- An element without a test ID can't have a rule. List the ones worth a test ID, and
  don't add them to the app without asking.

## 6. Prove the rules

1. Run `validate`, then `check <run>`.
2. A new rule that fails is a finding, not a typo to tune away. Find out which it is:
   a wrong selector or relation, which you correct, or a possible bug, which you move
   to that group. Never change the expected value to what the screen has.
3. Look for the new rules in the list of what was not checked. When no screen shows
   the state, keep the rule only if its evidence is strong, and report which screen is
   needed. Otherwise correct it.
4. Copy the specs to a temporary folder and make each check of each rule wrong there:
   another colour token, a larger minimum, two elements swapped, an element that does
   not line up. Another edge is not enough for elements of one size, as all their edges
   line up. Run `check <run> --specs <that folder>`. Each check that was judged in step 3
   must fail now. One that still passes checks nothing, so correct or remove it. Use a
   script for this, and delete the folder at the end.

## 7. Report

Keep it short, with the most useful first:

1. **Possible bugs**: what is wrong, on which screens, the evidence, and the rule you
   would write. When the user confirms one, write that rule. It fails until the app is
   fixed, so ask if you should fix the app too.
2. **Questions**: only those whose answer changes a rule, at most five.
3. **Rules**: the files, and for each rule in a few words what it is based on.
4. **Not covered**: states no screen showed, rules not checked, missing test IDs.

Don't fix the app, waive a finding or change the design as a part of this skill.
