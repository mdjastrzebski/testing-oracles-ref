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

## Capture

| Gap | What happens now | To fix it |
|---|---|---|
| `withLayoutOracle` uses `context.unstable_raw` and the way engines are put together in one version of e2e. | An upgrade can break it, and the versions are pinned. | Ask e2e for a public way to read the raw screen. |
| A capture makes agent-device forget the element that e2e was about to act on. | The wrapper answers `NODE_STALE` once, and e2e finds the element again. | Capture without a new snapshot session in agent-device. |
| `withLayoutOracle` of `adapter-dom` wraps the methods of Playwright's own classes, and hides itself from stack traces. | A project can use a newer Playwright than the one tested here, with an action that is not saved. For the one here, a test names every method that is not known. | Ask Playwright for a public way to run something before each action. |
| Only the `page` of a Playwright test is saved. | Popups and other pages are not checked. The report has a gap for them. | Watch every page of the context. |
| The browser gives no element for a `::before` or `::after`, and `coveredBy: []` comes from a few points of an element. | What lies between these points, or shows only as a pseudo-element, can be missed. | Look at more points, or at the pixels of a screenshot. |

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
| Playwright can't load `withLayoutOracle` of `adapter-dom` in a project without `"type": "module"`. | It stops with "Cannot use import statement outside a module". Set the type. | The same build step, also for CommonJS. |
