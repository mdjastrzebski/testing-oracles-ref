# `@layout-oracle/adapter-dom`

A prototype. Saves what a web page shows, and turns it into the [UI
trees](../core/README.md#the-ui-tree) that the [layout oracle](../README.md)
checks. It reads the DOM itself, and [Playwright](https://playwright.dev) only opens
the page and says when to read it.

## Use it with Playwright Test

The [web shop](../../apps/shop-web/README.md) is a full example.

Wrap `test` once, and import it from there in your tests. They need no other change:

```ts
// e2e/fixtures/test.ts
import { test as base } from '@playwright/test';
import { withLayoutOracle } from '@layout-oracle/adapter-dom/playwright';

export const test = withLayoutOracle(base);
```

```ts
// playwright.config.ts
import { defineConfig } from '@playwright/test';
import type { LayoutOracleUse } from '@layout-oracle/adapter-dom/playwright';

export default defineConfig<LayoutOracleUse>({
  use: { layoutOracle: { dir: '.layout' } },
  projects: [
    { name: 'mobile', use: { viewport: { width: 390, height: 844 } } },
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } } },
  ],
  reporter: [['list'], ['@layout-oracle/adapter-dom/playwright-reporter']],
});
```

Each project gets a run of its own, here `.layout/mobile` and `.layout/desktop`, with
the screens of all its workers. Check them with the [CLI](../cli/README.md). Add a
`layout` script like that of the [shop](../../apps/shop/package.json), with the paths
of your own files:

```bash
bun run layout check .layout/mobile .layout/desktop
```

- **What is saved:** the page right before each action, and at the end of the test. An
  action is one of a locator, the page, the keyboard, the mouse or the touchscreen, or a
  navigation. A blank page before the first one is left out.
- **Options** next to `dir`: `bugs`, `timeout` and `screenshots`. Without `layoutOracle`,
  nothing is saved and the tests run as usual.
- **A capture never fails a test.** What could not be read is a gap in the report, also when the
  page does not answer, or is closed before its last screen was saved.
- **It takes time:** 0.1 seconds or more for each action, until the page is at rest, or up to `timeout`
  (3 seconds) when it keeps moving or the element does not come. The test gets that time back, so its
  own timeout grows. An action with a `timeout` option waits no longer than that for its element.
- **Actions start in the order of the test,** also in a `Promise.all`. They start one after the other.
- **Only the `page` of the test is saved.** When a test uses another page, the report has a gap.
- **Not noticed:** a change that is no action, such as `page.evaluate`, `page.clock` or a `mouse.move`,
  and actions of an `ElementHandle`. The next action or the end of the test saves what they led to.

### How it hooks into Playwright

Playwright has no public way to run something before each action, and tests should not have to
name the oracle. So `withLayoutOracle` does two things that are not in its public API:

| What | Why | What limits it |
|---|---|---|
| It replaces the action methods of Playwright's classes, once in each worker | To save the screen before an action | A page that is not under test gets the original at once. A method that Playwright does not have is a gap in the report |
| It puts its own `Error.prepareStackTrace` before that of Playwright | So that an error points to the line of the test | Only while a test with a `page` runs. It is put back after that |

After an update of Playwright, run the tests of this package. One of them compares all methods of
these classes with those that it knows, and fails on a new one.

Playwright is an optional peer dependency: the package uses the version of your
project, and never installs one. Your project needs `"type": "module"` in its
`package.json`, as the package is not built for CommonJS.

## Use it by hand

`startRun` saves the screens that you name, in any script that has a Playwright page:

```ts
import { startRun } from '@layout-oracle/adapter-dom/capture';

const run = startRun('.layout/my-run');
await run.test({ title: 'pays', file: 'pay.test.ts' }, page, async (capture) => {
  await page.goto('http://localhost:3000/basket');
  await capture('click');                      // the screen before this click
  await page.getByTestId('pay').click();
});                                            // the last screen is saved too
```

A run needs a folder of its own: `startRun` stops when there is one in it already. So
give each worker its own, and delete the old ones before you run it again.

## Good to know

- An element goes by its `data-testid`.
- Both ways take `bugs`, `timeout` and `screenshots`. Turn on `screenshots` for
  colours that the page does not say, such as those of a text over a photo.
- A design for the web needs no `fonts`, as the browser measures each text. The
  [web shop's](../../apps/shop-web/e2e/layout/design.yaml) shares its tokens with a phone app.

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
  element with nothing but text is that node, unless it is a bar: `fixed`, `sticky`,
  or `absolute` along a side of the page. What stands in the lines, such as a link, an icon or a field, is a child of the text.
- **A phrase or a link in a paragraph** that goes on in the next line has the box of
  its longest line. The text of the paragraph has the box of all its lines.
- **The style of a control** is that of the texts in it, when they agree.
- **`textMetrics`** compares the full text with the nearest box that cuts it, by
  `overflow`, `text-overflow` or `line-clamp`.
- **A page that scrolls** is a scroll area. What is `fixed`, or `sticky` in view,
  comes after what it stays over. Under a modal dialog, or a backdrop that is `fixed`
  and covers the screen, a page is a scroll area also when it can't scroll. The browser
  has to find that backdrop on top of something, so a background behind the page is none,
  nor is a layer that takes no taps.
- **What nobody can see is left out,** such as `visibility: hidden`, `opacity: 0`
  and texts for screen readers only. So is what is completely left of the page or
  above it, such as a skip link, and a `fixed` element that is completely off the
  screen, such as a closed menu.
- **`backgroundColor`** is only set when one solid colour is behind all points of
  the element.
- **`fontSize`** is as drawn, with `zoom` and `scale`. It is left out for a text that
  is turned or stretched.

### What covers an element

The browser says what is on top at the centre of an element, near its corners,
and at the centre of each part where another element overlaps it.

| `coveredBy` | When |
|---|---|
| `[]` | The element or its content is on top at all those points |
| Names | Other elements are on top at one point or more. Of an overlay and what is in it, only the overlay is named |
| Missing | The element is not completely in the viewport, or the browser can't tell: something `inert` or with `pointer-events: none` is over it, or a pseudo-element may be |

The browser gives a `::before` or `::after` as the element it belongs to. So
`coveredBy` and `backgroundColor` are both left out when that element is at one of
the points, and the pseudo-element is `absolute` or `fixed` with a background, or the
point is out of the element's box.

So `coveredBy: []` is an approximation. It can miss:

- a pseudo-element that lies between the points, takes no taps, or shows only a text
  or a border
- an overlay whose shape is not its box, such as one with `clip-path`

An element without a background, a picture or a text at that point does not
cover, as nothing of it shows. Its border is not looked at.

## Limits

This is a prototype. Further false alarms on ordinary pages go in this list, and not
in the code.

- No iframes, shadow DOM, canvas or pseudo-elements.
- `stuck-under-bar` finds a bar by the order of the page, so it misses one that
  comes before the list. It also misses an `absolute` bar with only a text, when that
  is not along a side of the page but of a smaller box.
- `off-screen` misses what is completely below the screen on a page as high as the
  screen that can't scroll (`height: 100vh; overflow: hidden`). What the screen cuts in
  part is reported.
- `ragged-values` compares texts with one parent, such as a `dl`. It misses a table
  whose rows are elements of their own.
- `touch-target` also reports links in a paragraph, which are as high as a line.
- `overlap` also reports:
  - an `absolute` menu or tooltip that is open over texts
  - a button, a label or a prefix that is placed inside a field
  - a toast over the text or button of a page that can't scroll
  - a text that floats, with the paragraph that wraps around it
  - an element that an `overflow: hidden` box cuts in part, with what comes after
    the box
- `text-fit` and `off-screen` also report the cards that a carousel with
  `overflow: hidden` shows in part.
- While a dialog is open, or something else that is `fixed` covers the page, `off-screen` does not
  report what a page that can't scroll loses below the screen, and `overlap` does not
  compare the two.
- A menu that is `fixed` and off the screen by mistake is not reported, nor is a text
  that is completely left of the page.
- Vertical writing modes are read as lines that run across.
- A text for screen readers that only `clip-path` hides counts as one that shows.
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
turns on one of its planted bugs. `tests/playwright/` has tests that
`tests/playwright.test.ts` runs with Playwright Test, to see what is saved of them.
