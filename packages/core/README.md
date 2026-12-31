# `@layout-oracle/core`

The checks of the [layout oracle](../README.md), and the format they read. It
knows no test tool and no app: an adapter turns a screen into a UI tree, and the
checks only read that tree.

| Folder in `src/` | What is in it | May import |
|---|---|---|
| `ui-tree/` | The types, their validation and geometry | Nothing else here |
| `run/` | The files of a run, and the contract of the adapters | `ui-tree/` |
| `layout/` | What is visible, the checks, specs, waivers and reports | `ui-tree/`, `run/` |

It never imports an adapter. Whoever calls it picks one and passes it in.

## Check one tree

`checkTree` needs no run and no adapter:

```ts
import { checkTree, loadDesign, type UiTree } from '@layout-oracle/core';

const tree: UiTree = {
  platform: 'ios',
  textScale: 1,
  root: {
    role: 'group',
    rect: { x: 0, y: 0, width: 402, height: 874 },
    children: [
      { role: 'text', testId: 'item-price', text: '$42.00', rect: { x: 300, y: 80, width: 86, height: 22 }, coveredBy: [] },
      { role: 'button', testId: 'item-remove', text: 'Remove', rect: { x: 16, y: 300, width: 20, height: 20 } },
    ],
  },
};
const { findings, notChecked } = checkTree(tree, { design: await loadDesign('design.yaml') }); // or without a design
// findings: touch-target, as item-remove is 20 × 20
```

Pass `specs` for the rules of an app, and `screenshot`, the path of a PNG, for the
colours. A rule that compares several screens is not checked. What could not be
checked is in `notChecked`: it is no pass.

`checkRun(dir, adapter, { design, specs })` does the same for each screen of a
run, after the adapter has translated it.

## The UI tree

The types are in [`tree.ts`](src/ui-tree/tree.ts). Everything in them is
`readonly`: an adapter builds a new tree, and the core never changes it.

- **Only the app's own UI.** The adapter leaves out the keyboard, the system's
  windows and texts that are listed twice. The area of the keyboard is in
  `keyboard`.
- **Draw order is tree order.** A node comes first, then its children, each later
  one on top. A source that is not sure of that sets `drawOrder: 'approximate'`:
  what starts in the top-left corner of a view may then come before the view.
- **`rect` is the whole element,** also where it is out of view, in points, dp or
  CSS px from the top left of the screen. When a source only gives the part in
  view, `clippedEdges` lists the edges that are not real. With no size, the
  element is completely past that edge. With a size, `off-screen` says how much
  is showing, as nobody knows how far it goes on.
- **Edges are physical.** `left` stays left in a right-to-left language.
- **A missing state is false.** Any other fact that is missing is unknown, and
  never a pass.
- **`scroll.content` is all the content,** where it is at this scroll position.
  Without it, the direct child that holds an element stands for it. Set it when
  the rows themselves are the direct children.
- **`style` and `textMetrics` are exact values,** for a source that knows them,
  such as a browser. They count before the screenshot and the fonts of the
  design. See [below](#exact-values).
- **An unknown element is a `group`.** A link, a switch or a slider is a
  `control`.
- **A second window of the app is a `window`,** such as a dialog or a popup.
  Put it under the root, after the page it lies over. The header,
  the scroll views and the edges of the page do not count for it. `overlap` does
  compare it with the page, but only where the element of the page has no
  `coveredBy`: with a list, the source knows what lies there, also when it is empty.

`validateTree` refuses anything else, also a field it does not know, and names
the node: `root.children[2].rect`.

### What covers an element

| `coveredBy` | Meaning | What the checks do |
|---|---|---|
| Missing | The source does not know | Estimate it from the boxes and the draw order |
| `[]` | Nothing is on top | Take it as clear, without an estimate |
| `['cart-summary']` | These elements are on top | Take it as covered, and name all of them |

So never write `[]` for "I don't know". A name is the test ID, or else the role
and the text, such as `button "Pay"`. For something outside the tree it is a few
words, such as `a system sheet`. Each name is there once, in tree order. An
element's own content and the elements around it don't cover it.

It only counts for an element in view. One that is clipped or scrolled away stays
so, whatever `coveredBy` says.

### Exact values

All of them are optional. Leave out what the source does not know: the checks
then use the screenshot and the design.

| Field | What it is | Who reads it |
|---|---|---|
| `style.color` | The colour of the text, as `#RRGGBB` | `contrast`, the colours of a spec |
| `style.backgroundColor` | The one solid colour behind the element, as `#RRGGBB`. Leave it out over a picture, a gradient or something see-through | `contrast`, the colours of a spec |
| `style.fontSize`, `style.fontWeight` | As drawn, with the text size setting | `contrast`, to tell what is large text |
| `style.lineHeight` | The height of one line of its text, as drawn | `text-fit`, for a text that `may-shorten` lists |
| `textMetrics.required` | The size of the full text, wrapped at the width it has | `text-fit` |
| `textMetrics.available` | The room in the box that cuts the text. The same as `required` when nothing cuts it | `text-fit` |

A text is cut off when `required` is more than 1 larger than `available`, in width
or in height. One that `may-shorten` lists has to show the lines it keeps. Without
`style.lineHeight`, a line counts as high as the `fontSize`, so a text that shows
one line too few can pass. Without both, such a text is not checked, and the report
says so.

Without a screenshot, the scheme of the design that a screen is in, such as `dark`,
comes from the `backgroundColor` that shows at each point of the screen.

## Write an adapter

An adapter is an object with two fields:

```ts
import { UI_TREE_VERSION, type UiAdapter } from '@layout-oracle/core';

export const myAdapter: UiAdapter = {
  source: 'my-tool',
  translateRun: ({ dir, info }, { appName }) =>
    readMyCaptures(dir, info).map(({ attemptId, step, before, screen }) => {
      const at = { version: UI_TREE_VERSION, attemptId, step, before } as const;
      return !appName || screen.app === appName ? { ...at, tree: toTree(screen) } : { ...at, gap: `the screen belongs to ${screen.app}` };
    }),
};
```

1. Save a run: a directory with the source's own files and a `run.json`, whose
   `source` is that of the adapter. [`format.ts`](src/run/format.ts) has its type,
   `RunInfo`.
2. Return a record for each captured screen, in order. A screen that is no good,
   such as one that still moves, becomes a `gap` with the reason. Never leave it
   out, or it looks like a pass.
3. Set `scrolledSinceFocus` if the source knows it. Without it, `under-keyboard`
   is not checked.
4. Write nothing. The core checks the records. A check does not save them either:
   `writeTrees` does, in the run's `ui-tree/`, one file for each test attempt.
   Only the `translate` command calls it.
5. Add it to [`adapters.ts`](../cli/src/adapters.ts) in the CLI, which picks it by
   `source`. Or pass it to `checkRun` yourself.

An adapter gives facts, and never decides if something is right. A difference
between platforms belongs in it. The checks only read `platform` for the fonts
and the text size.

## Tests

```bash
bun run test   # here
```

The tests use small UI trees that are written by hand. `treeOf` draws a layout for
one check, and `tests/screens.ts` has the shop's screens for the specs: a test
breaks one thing there and expects one finding. `tests/contract.test.ts` has what an
adapter may say and agent-device can't, such as a cut at the left or the bottom.
