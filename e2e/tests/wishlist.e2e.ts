import { test } from '@e2e-dev/mobile';
import { expect } from 'e2e';

import { openProduct, products, start, within } from './helpers.ts';
import { P2 } from './priority.ts';

test('[P2] save a product to the wishlist and remove it', P2, async ({ app, device, screen }) => {
  await start({ app, device, screen });
  await openProduct(screen, products.runner.id);
  await screen.getByTestId('wishlist-toggle').tap();
  await expect(screen.getByTestId('wishlist-toggle')).toHaveAccessibleName('Remove from wishlist');

  await screen.getByTestId('tab-profile').tap();
  await within(screen, 'profile').tap('profile-wishlist');
  await expect(screen.getByTestId(`wishlist-item-${products.runner.id}`)).toContainText(products.runner.name);

  await screen.getByTestId(`wishlist-remove-${products.runner.id}`).tap();
  await expect(screen.getByTestId('wishlist-empty')).toBeVisible();
});
