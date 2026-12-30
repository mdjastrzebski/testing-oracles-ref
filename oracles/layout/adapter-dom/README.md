# `@layout-oracle/adapter-dom`

A prototype. Saves what a web page shows, and turns it into the [UI
trees](../core/README.md#the-ui-tree) that the [layout oracle](../README.md)
checks. It runs in a [Playwright](https://playwright.dev) test.

## Use

```ts
import { startRun } from '@layout-oracle/adapter-dom/capture';

const run = startRun('.layout/my-run');
await run.test({ title: 'pays', file: 'pay.test.ts' }, page, async (capture) => {
  await page.goto('http://localhost:3000/basket');
  await capture('click');                      // the screen before this click
  await page.getByTestId('pay').click();
});                                            // the last screen is saved too
```

Then check the run with the [CLI](../cli/README.md), in a folder with your
`design.yaml` and `specs/`:

```bash
bun run check .layout/my-run
```

- An element goes by its `data-testid`.
- `startRun` takes `bugs`, `timeout` and `screenshots`. Turn on `screenshots` for
  colours that the page does not say, such as those of a text over a photo.
- A design for the web needs no text styles and no fonts, as in the
  [test page's](tests/page/design.yaml).

`capturePage(page)` and `toTree` give the tree of one page, for `checkTree`:

```ts
import { capturePage } from '@layout-oracle/adapter-dom/capture';
import { toTree } from '@layout-oracle/adapter-dom';

const { findings } = checkTree(toTree(await capturePage(page)), { design });
```

## How it captures

`src/capture/read-page.ts` runs in the page and changes nothing there. It saves
the elements, their texts, boxes and computed styles, where they are scrolled to,
and which elements the browser finds at some points of each. The translation
needs no browser, so a better one can be tried on old runs.

It reads the page until two readings in a row are the same. A page that keeps
moving becomes a gap. What is typed in a password field is never saved.

## How it translates

- **Roles** come from the `role` attribute, and else from the tag.
- **Text** that runs on in lines is one `text` node, where the lines are drawn. An
  element with nothing but text is that node.
- **`textMetrics`** compares the full text with the nearest box that cuts it, by
  `overflow`, `text-overflow` or `line-clamp`.
- **A page that scrolls** is a scroll area. What is `fixed`, or `sticky` in view,
  comes after what it stays over.
- **What nobody can see is left out,** such as `visibility: hidden`, `opacity: 0`
  and texts for screen readers only.
- **`backgroundColor`** is only set when one solid colour is behind all points of
  the element.

### What covers an element

The browser says what is on top at the centre of an element, near its corners,
and at the centre of each part where another element overlaps it.

| `coveredBy` | When |
|---|---|
| `[]` | The element or its content is on top at all those points |
| Names | Other elements are on top at one point or more. Of an overlay and what is in it, only the overlay is named |
| Missing | The element is not completely in the viewport, or the browser can't tell: something with `pointer-events: none` is over it, or a pseudo-element is |

So `coveredBy: []` is an approximation. It can miss:

- an overlay that is not an element of its own, such as a `::before` or `::after`,
  when it lies between the points
- an overlay whose shape is not its box, such as one with `clip-path`

An element without a background, a picture or a text at that point does not
cover, as nothing of it shows. Its border is not looked at.

## Limits

- No iframes, shadow DOM, canvas or pseudo-elements.
- `stuck-under-bar` finds a bar by the order of the page, so it misses one that
  comes before the list.
- `ragged-values` compares texts with one parent, such as a `dl`. It misses a table
  whose rows are elements of their own.
- `touch-target` also reports links in a paragraph, which are as high as a line.
- `under-keyboard` is not checked: a capture knows of no keyboard.
- A view that can scroll both ways counts as one that scrolls down, unless its
  content only goes on sideways.
- The colour of a see-through text and of the hint in a field are left out.
- `ios-app-label` in `design.yaml` is not compared with anything.

## Tests

```bash
bunx playwright install --only-shell chromium   # here, once
bun run test
```

`tests/page/` has a page with its own spec and design. `basket.html?bug=small-button`
turns on one of its planted bugs.
