import { launchArg } from '@/launch-args';

/**
 * Seeded layout and colour bugs, off by default. `-bugs id1,id2` turns them on. Each one
 * breaks something no e2e test asserts on, so the journey tests stay green.
 * docs/bugs.md describes them and the tests that reach them.
 */
export const BUG_IDS = [
  'card-name-clipped',
  'card-price-overlap',
  'card-price-truncated',
  'sizes-off-screen',
  'image-stretched',
  'cart-row-overflow',
  'tiny-decrease',
  'summary-label-truncated',
  'dark-total-label',
  'confirmation-overlap',
  'address-under-header',
  'switch-off-screen',
  'totals-misaligned',
  'bar-covers-review',
  'keyboard-covers-promo',
  'large-text-clipped',
  'remove-slipped',
  'summary-uneven',
  'heart-slipped',
  'description-faint',
  'placeholder-faint',
  'button-label-faint',
  'dark-bar-light',
  'checkout-wrong-color',
  'low-stock-wrong-color',
  'promo-error-gray',
  'chip-selection-hidden',
] as const;

export type BugId = (typeof BUG_IDS)[number];

const active = new Set((launchArg('bugs') ?? '').split(',').filter(Boolean));

for (const id of active) {
  // A typo would otherwise pass for a bug that no check detects.
  if (!(BUG_IDS as readonly string[]).includes(id)) throw new Error(`Unknown bug "${id}" in -bugs`);
}

export function bug(id: BugId): boolean {
  return active.has(id);
}
