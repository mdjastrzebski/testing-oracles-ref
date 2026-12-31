# Seeded layout and colour bugs

This is about the mobile shop. The bugs of the web shop are [at the end](#the-web-shop).

27 bugs, 19 in layout and 8 in colours, that the e2e tests do not catch. They are off by default, and
each turns on with a launch argument. The code is behind `bug('<id>')` calls;
the ids are in `apps/shop/src/bugs/index.ts`.

Each bug is on a screen that a test visits, but no test asserts on what it
breaks, so the tests stay green. If a bug turns a test red, change the bug,
not the test.

## Run

```bash
# the app by hand
xcrun simctl launch --terminate-running-process booted dev.testingoracles.shop -bugs sizes-off-screen

# from apps/shop/
E2E_BUGS=sizes-off-screen bun run e2e       # any e2e run with a bug on
bun run e2e:bugs                            # each bug, with the test that reaches it
bun run e2e:bugs none sizes-off-screen      # no bug, then one bug
bun run e2e:bugs --all                      # each bug, with the whole suite (slow)
```

Several ids can be combined with commas. An unknown id crashes the app at
launch, so a typo cannot pass for an undetected bug.

## Catalog

"Shows when" is the state a bug needs. The test is the one `bun run e2e:bugs`
uses, from `apps/shop/e2e/bugs.json`; others may pass the same screen.

| Bug | Kind | Screen | What is wrong | Shows when | Test |
|---|---|---|---|---|---|
| `card-name-clipped` | Clipping | Catalog | The second line of a long product name is cut in half. | Always | category filter |
| `card-price-overlap` | Overlap | Catalog | The price is drawn over the second line of a long name. | Always | category filter |
| `card-price-truncated` | Truncation | Catalog | Prices end in "…", such as "PLN 7…". | Longer currency (PLN) | dark mode with PLN |
| `sizes-off-screen` | Off-screen | Product | Sizes do not wrap. 45 is off-screen and cannot be reached. | Always | sold-out sizes |
| `image-stretched` | Distortion | Product | The photo is squashed to the wrong aspect ratio. | Always | a product link |
| `cart-row-overflow` | Off-screen | Cart | A long name pushes the Remove button off-screen. | Long product name | sold-out sizes |
| `tiny-decrease` | Touch target | Cart, product | The "−" button is 20 × 20 pt instead of 44 × 44. | Always | change quantity |
| `summary-label-truncated` | Truncation | Cart | Summary labels are cut: "Zwische…", "Versand…", "Gesamt…". | German | switch to German |
| `dark-total-label` | Contrast | Cart | The "Total" label is almost invisible. | Dark mode | dark mode with PLN |
| `confirmation-overlap` | Overlap | Confirmation | "Continue shopping" covers the lower part of "View order". | Signed in | signed-in purchase |
| `address-under-header` | Occlusion | Saved addresses | The first address is hidden under the navigation header. | Always | add an address |
| `switch-off-screen` | Off-screen | Settings | Long titles push their switches out of the card. | Always, for long titles | switch to German |
| `totals-misaligned` | Alignment | Order details | Subtotal and shipping values are not right-aligned with the total. | Always | open a past order |
| `bar-covers-review` | Occlusion | Product | The sticky bar covers "Write a review", even at the end of the page. | Sold-out product | sold-out product offers |
| `keyboard-covers-promo` | Occlusion | Cart | The keyboard covers the promo field while typing. | Full cart | full cart |
| `large-text-clipped` | Clipping | Cart | Summary rows are cut off. | Large system text | large system text |
| `remove-slipped` | Alignment | Cart | Remove sits lower than the quantity controls. | Nonempty cart | change quantity |
| `summary-uneven` | Spacing | Cart | The gap above Shipping is 6 pt smaller than the other gaps. | Nonempty cart | change quantity |
| `heart-slipped` | Alignment | Product | The wishlist heart starts below the top of the product name. | Always | a product link |
| `description-faint` | Contrast | Product | The description is light grey on white. | Light mode | guests are asked |
| `placeholder-faint` | Contrast | Cart | The hint in the empty promo field is hard to read. | Light mode | promo codes |
| `button-label-faint` | Contrast | Every screen | The labels of blue buttons are pale blue. | Always | change quantity |
| `dark-bar-light` | Wrong colour | Product | The bar at the bottom stays white in dark mode. | Dark mode | dark mode with PLN |
| `checkout-wrong-color` | Wrong colour | Cart | The checkout button is green instead of blue. | Always | change quantity |
| `low-stock-wrong-color` | Wrong colour | Product | The low-stock warning is green, as if all were well. | Low stock | sold-out sizes |
| `promo-error-gray` | Wrong colour | Cart | The promo code error is grey instead of red. | Invalid promo code | promo codes |
| `chip-selection-hidden` | Wrong colour | Catalog, product | The selected category or size looks like the others. | Always | category filter |

Two bugs do not show on Android: its header never covers the list
(`address-under-header`), and on a Pixel 7 sized screen the review button ends
above the bar (`bar-covers-review`). `keyboard-covers-promo` turns off a
setting that only iOS has.

To plant another bug, add its id to `apps/shop/src/bugs/index.ts`, its test to
`apps/shop/e2e/bugs.json`, and the finding that proves it to
[`apps/shop/e2e/layout/planted.yaml`](../apps/shop/e2e/layout/planted.yaml).

## Verified

On 2026-12-17, we enabled `remove-slipped`, `summary-uneven` and
`heart-slipped` one at a time on an iPhone 17 (iOS 27.2) and an Android 16
emulator. In all six runs the selected test passed and the oracle found the bug.

With all bugs enabled, the [full suite](layout-oracle.md#results) passed
on both platforms and the oracle found all 27 bugs on iOS and all 24
applicable bugs on Android.

Earlier runs verified each of the original 16 layout bugs individually on
iOS (2026-12-15) and each of the 8 colour bugs on both platforms (2026-12-16).

## Screenshots

[PR #2](https://github.com/mdjastrzebski/testing-oracles-ref/pull/2) shows the original
bugs. They are not in the repo, as they go stale. To see a bug in the current
app, record its test from `apps/shop/`:

```bash
bun run e2e:bugs sizes-off-screen --record /tmp/bugs
```

## The web shop

[`apps/shop-web`](../apps/shop-web/README.md) has 16 bugs of its own. The first 11
have the same id as in the mobile shop. "Size" is the screen size where the bug
shows: `mobile` is 390 × 844 and `desktop` is 1280 × 800.

| Bug | Kind | Screen | What is wrong | Size | Shows when |
|---|---|---|---|---|---|
| `card-name-clipped` | Clipping | Catalog | The second line of a long product name is cut in half. | Both | Always |
| `sizes-off-screen` | Off-screen | Product | Sizes do not wrap. The last ones are off-screen. | Mobile | Shoes |
| `image-stretched` | Distortion | Product | The photo is squashed to the wrong aspect ratio. | Both | Always |
| `cart-row-overflow` | Off-screen | Cart | A long name does not wrap, and pushes the price off-screen. | Mobile | Long product name |
| `tiny-decrease` | Touch target | Product, cart | The "−" button is 20 × 20 pixels. | Both | Always |
| `summary-label-truncated` | Truncation | Cart | Summary labels end in "…". | Both | German |
| `dark-total-label` | Contrast | Cart | "Total" is almost black on dark grey. | Both | Dark mode |
| `confirmation-overlap` | Overlap | Confirmation | "Continue shopping" covers the text above it. | Both | Always |
| `summary-uneven` | Spacing | Cart | The gap above Shipping is 6 pixels smaller than the others. | Both | Always |
| `checkout-wrong-color` | Wrong colour | Cart | The checkout button is green instead of blue. | Both | Always |
| `promo-error-gray` | Wrong colour | Cart | The promo code error is grey instead of red. | Both | Invalid promo code |
| `grid-not-responsive` | Off-screen | Catalog | The product grid keeps three wide columns. | Mobile | Always |
| `header-covers-catalog` | Occlusion | Catalog | The fixed header covers the title of the page. | Both | Always |
| `summary-covers-cart` | Overlap | Cart | The summary lies over the prices of the items. | Desktop | Always |
| `checkout-columns-misaligned` | Alignment | Checkout | The payment column starts 20 pixels lower than the delivery one. | Desktop | Always |
| `email-overflows` | Overflow | Confirmation | A long email address runs out of its card. | Mobile | Long email address |

To see one, add `?bugs=<id,id>` to the address of the shop. To plant another one, add
its id to `apps/shop-web/src/bugs.ts`, its style to the end of `src/styles.css`, and
the finding that proves it to `apps/shop-web/e2e/layout/planted.yaml`.
