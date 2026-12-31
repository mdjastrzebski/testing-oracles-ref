# The web shop

A small web version of the [mobile shop](../shop/README.md), built with React and Vite.
It shows the [layout oracle](../../packages/README.md) on web pages, on a phone and a
desktop size, with ordinary [Playwright](https://playwright.dev) tests.

It has five screens: catalog, product, cart, checkout and confirmation. There is no
backend, and the cart is gone after a reload. The products, prices, texts and design
tokens are those of the mobile shop, see [`src/shared.ts`](src/shared.ts).

## Run it

```bash
bun install                                              # in the repo root
cd apps/shop-web
bun run dev
```

| In the address | Effect |
|---|---|
| `?lang=de` | The shop in German |
| `?bugs=<id,id>` | Turns on planted bugs, see [the list](../../docs/bugs.md#the-web-shop) |

They count for the page load, and the links in the shop keep them on.

## Test it

```bash
bun run playwright install chromium   # once
bun run e2e                           # 8 scenarios, each on `mobile` and `desktop`
bun run e2e:planted                   # the same with every planted bug on: they still pass
SHOP_BUGS=tiny-decrease bun run e2e   # one bug
```

The tests know nothing of the oracle. [`e2e/fixtures/test.ts`](e2e/fixtures/test.ts)
wraps Playwright's `test` once, and [`playwright.config.ts`](playwright.config.ts) says
where the screens go: `.layout/clean/<size>`, or `.layout/planted/<size>` with bugs.

## Check the layout

```bash
bun run layout check .layout/clean/mobile .layout/clean/desktop
bun run layout detection .layout/planted/mobile .layout/clean/mobile   # which bugs were found
```

| In `e2e/layout/` | What it is |
|---|---|
| `design.yaml` | The design. It points to the tokens of the mobile shop |
| `specs/` | What each screen must look like. The `-desktop` ones are only for a wide screen |
| `planted.yaml` | The findings that prove each planted bug |

A spec has no condition for a screen size. The `-desktop` specs apply when the offer in
the header is visible, which only a wide screen shows.

CI runs all of this in the `web` job, and fails when a test fails, a planted bug is
missed or the shop without bugs has a finding.
