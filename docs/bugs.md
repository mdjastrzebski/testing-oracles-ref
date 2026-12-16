# Seeded layout bugs

16 layout bugs that the e2e tests do not catch. They are off by default, and
each turns on with a launch argument. The code is behind `bug('<id>')` calls;
the ids are in `apps/shop/src/bugs/index.ts`.

Each bug is on a screen that a test visits, but no test asserts on what it
breaks, so the tests stay green. If a bug turns a test red, change the bug,
not the test.

## Run

```bash
# the app by hand
xcrun simctl launch --terminate-running-process booted dev.testingoracles.shop -bugs sizes-off-screen

# from e2e/
E2E_BUGS=sizes-off-screen bun run test      # any e2e run with a bug on
bun run bugs                                # each bug, with the test that reaches it
bun run bugs none sizes-off-screen          # no bug, then one bug
bun run bugs --all                          # each bug, with the whole suite (slow)
```

Several ids can be combined with commas. An unknown id crashes the app at
launch, so a typo cannot pass for an undetected bug.

## Catalog

"Shows when" is the state a bug needs. The test is the one `bun run bugs`
uses, from `e2e/bugs.json`; others may pass the same screen.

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

Two bugs do not show on Android: its header never covers the list
(`address-under-header`), and on a Pixel 7 sized screen the review button ends
above the bar (`bar-covers-review`). `keyboard-covers-promo` turns off a
setting that only iOS has.

## Verified

On 2026-12-15, on iPhone 17e and iPhone 17 (iOS 27.2), each bug was visible in
a recording of its test, and that test passed. The whole suite has not been run
per bug yet.

## Screenshots

[PR #2](https://github.com/mdjastrzebski/testing-oracles-ref/pull/2) shows each
bug. They are not in the repo, as they go stale. To see a bug in the current
app, record its test from `e2e/`:

```bash
bun run bugs sizes-off-screen --record /tmp/bugs
```
