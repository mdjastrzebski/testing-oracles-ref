/**
 * Planted layout bugs, off by default. `?bugs=id1,id2` in the address turns them on. Each one breaks something that no
 * test asserts on, so the tests stay green. docs/bugs.md describes them. The first 11 are also in the mobile shop.
 */
export const BUG_IDS = [
  'card-name-clipped',
  'sizes-off-screen',
  'image-stretched',
  'cart-row-overflow',
  'tiny-decrease',
  'summary-label-truncated',
  'dark-total-label',
  'confirmation-overlap',
  'summary-uneven',
  'checkout-wrong-color',
  'promo-error-gray',
  'grid-not-responsive',
  'header-covers-catalog',
  'summary-covers-cart',
  'checkout-columns-misaligned',
  'email-overflows',
] as const;

export type BugId = (typeof BUG_IDS)[number];

/** Turns the bugs in the address on. The style sheet finds them by the `data-bugs` of the page. */
export function plantBugs(address: URL) {
  const ids = (address.searchParams.get('bugs') ?? '').split(',').filter(Boolean);
  for (const id of ids) {
    // A typo would otherwise pass for a bug that no check finds.
    if (!(BUG_IDS as readonly string[]).includes(id)) throw new Error(`Unknown bug "${id}" in ?bugs`);
  }
  if (ids.length) document.documentElement.dataset.bugs = ids.join(' ');
}
