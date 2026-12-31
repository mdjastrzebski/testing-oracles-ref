# Known gaps and workarounds

What is not solved yet, so it can be fixed later. Remove a row when you fix it.
Four lists are elsewhere, next to what they are about:

- [What the checks can't see](../packages/README.md#limits), such as what an image shows
- [Workarounds in the e2e tests](../apps/shop/e2e/README.md#workarounds-to-remove), each
  with the change in e2e or agent-device that makes it unnecessary
- [How the agent-device adapter reads a phone](../packages/adapter-agent-device/README.md#how-it-translates),
  with what it has to guess
- [What the DOM adapter can't read, and its false alarms](../packages/adapter-dom/README.md#limits)

## The UI tree and the checks

| Gap | What happens now | To fix it |
|---|---|---|
| `UiTree.drawOrder` describes one habit of iOS: what is in the top-left corner of a view can be listed before the view. | The agent-device adapter sets `approximate`, and the core then also looks at what comes before a view. | Find a form that is not about iOS when another source has an order that is not exact, or make the adapter sort the nodes. Moving only those in the corner let a picture cover texts of the page, and `text-fit` then skipped them without a word. |
| agent-device does not say what lies on top of an element. | The core estimates it from the boxes and their order, except under a system sheet. | Set `coveredBy` in the adapter when agent-device can tell. |
| `overlap` compares a dialog with the page behind it when the source does not say what lies on the page (no `coveredBy`). | It can report a dialog that lies over a button on purpose. | Decide if two windows should be compared at all. |
| `ragged-values` compares texts with one parent. | It misses a column of a table, as each row is an element of its own. | Group the cells of a column in the core. Keep the rows in the tree, as other checks need them. |
| `$system.header` and `$system.tab-bar` in a spec are the first ones on the screen, whatever window they are in. | A spec about a dialog with its own header can get the header of the page. | Look for them in the window of the other elements of the rule. |
| Without a saved text size, the core works out the size on iOS from the heights of the texts. | With many texts cut off, it can pick the wrong size and miss them. | Drop this with the last runs from before the size was saved. |
| A UI tree has only the box of a picture. | A spec can check the shape of the box with `aspect-ratio`. A picture that is stretched inside a correct box is missed. | Keep the picture's own size in the tree, where the source has it, and compare the two. The browser has `naturalWidth` and `naturalHeight`. |
| A rule can't compare the items of a repeated element with each other. | `same` and `gap` need elements with a name of their own, so a spec can't ask for cards of one size, or an even gap between them. | Add a form for all items of `{key}`. |

## Capture

| Gap | What happens now | To fix it |
|---|---|---|
| `withLayoutOracle` uses `context.unstable_raw` and the way engines are put together in one version of e2e. | An upgrade can break it, and the versions are pinned. | Ask e2e for a public way to read the raw screen. |
| A capture makes agent-device forget the element that e2e was about to act on. | The wrapper answers `NODE_STALE` once, and e2e finds the element again. | Capture without a new snapshot session in agent-device. |
| The browser gives no element for a `::before` or `::after`, and `coveredBy: []` comes from a few points of an element. | What lies between these points, or shows only as a pseudo-element, can be missed. | Look at more points, or at the pixels of a screenshot. |
| `withLayoutOracle` saves no screen before a tap at coordinates (`performAt`). | A screen that only such a tap leaves is not checked. `e2e explore` can use these taps. | Capture there too, as in `perform`, when the content is at rest. |
| There is no wrapper for the web engine of e2e. | The DOM adapter works with Playwright. An app with e2e web tests has to write its own wrapper. | Add one. A trial read the page through the engine's own `evaluate`. The handle of the engine has to be wrapped with a `Proxy`, as `{ ...handle }` loses members, and `navigate` needs a capture too. |
| `startRun` of the DOM adapter is for one process. | It refuses a folder that already has a run. Give each parallel worker a folder of its own, and pass all of them to `check`. | Name the captures by worker, and join them in one `run.json`. |
| react-native-web 0.21 does not pass `accessibilityState` on to the page. | The UI tree has no `selected` there, and a rule with `differs-by-state` is listed as not checked. | Set `aria-selected` in the app. Screen readers need it too. |

## Tests and CI

| Gap | What happens now | To fix it |
|---|---|---|
| CI has no iOS run. | iOS is only checked by hand, on a Mac with a simulator. | Add a macOS job. |
| With a hardware keyboard connected to the iOS simulator, the on-screen keyboard stays below the screen, and tests that fill a form fail with "… does not stay in view in …". | Nothing in the code. Disconnect the hardware keyboard of the simulator before a run. | Check for it, or disconnect it, before the tests start. Find out why the helper gets no steady box then. |
| `ios:install` installs the first `Shop-*` build in Xcode's DerivedData. | With several checkouts, that can be an old build of another one. Install the right `Shop.app` with `xcrun simctl install`. | Compare `WorkspacePath` in the `info.plist` of the build folder with this checkout. |
| `ios:release` lets Expo choose the simulator. | Pass `--device <udid>` to choose it. | Take it from `E2E_DEVICE` or `devices.json`. |
| The tests of `adapter-dom` need Playwright's Chromium. | Without it they fail and are not skipped, so `bun run test` fails on a new machine until you [install it](../packages/adapter-dom/README.md#tests). | Say so in the error, or install it with the packages. |
| Some lines of the checks have no test that notices when they break. In a trial with 828 small breaks in the core, the tests missed 180. Some of those change nothing that matters. | Nothing. | Go through them, and add a small UI tree for each real gap. |

## Packages

| Gap | What happens now | To fix it |
|---|---|---|
| The packages export `.ts` files. Node does not strip types under `node_modules`, so an install from npm would fail. | They are private and only work in this repo. | Add a build step before they are published. |
| `withLayoutOracle` needs e2e 0.27. | In December 2026 that was only a beta or nightly version, and the stable 0.26 has another engine contract. | Say which versions work once 0.27 is stable. |
| There is no `layout-oracle` command. | Each app starts `packages/cli/src/cli.ts` with a script of its own. | Add a `bin` with the build step. |
| `layoutOracleReporter(dir, bugs)` always wants the planted bugs. | An app without any passes `[]`. | Make `bugs` optional. |

## Commands and skills

| Gap | What happens now | To fix it |
|---|---|---|
| `check` lists each item that was not checked on a line of its own. | On a long list, a rule that was never checked is hard to find. In a trial, it was one of 83 lines. | Group the lines by rule, and put rules that no screen checked first. |
| `check` does not say which rules passed. | A spec whose `precondition` never fits is listed, but the number of rules that ran is not. | Add a count for each spec. |
| Nothing proves that a new rule can fail. | The [`create-layout-spec` skill](../packages/cli/skills/create-layout-spec/SKILL.md) lets the agent break each rule by hand, in a copy. | Add an option to `check` that does it. |
| The font tables need a Mac. | An app without them has no `text-fit` on iOS and Android. | Read the widths from the font files, without Swift. |
| The skills were tried little. `create-layout-spec` ran once with an agent, on a web build of the shop. `create-layout-design` was only followed by hand. | Review what they write. | Try them on another app, and on a phone. |
