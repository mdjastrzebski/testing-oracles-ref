import { test } from '@e2e-dev/mobile';
import { expect } from 'e2e';

import { openProduct, pickSize, products, start, within } from './helpers.ts';
import { P0 } from './priority.ts';

test('[P0] add to cart needs a size and keeps the chosen quantity', P0, async ({ app, device, screen }) => {
  await start({ app, device, screen });
  await openProduct(screen, products.tee.id);

  await screen.getByTestId('add-to-cart').tap();
  await expect(screen.getByTestId('size-error')).toHaveText('Select a size');
  await expect(screen.getByTestId('tab-cart')).not.toHaveAccessibleName(/item/);

  await pickSize(screen, 'M');
  await within(screen, 'product').tap('product-quantity-increase');
  await expect(screen.getByTestId('product-quantity-value')).toHaveText('2');
  await screen.getByTestId('add-to-cart').tap();
  await expect(screen.getByTestId('tab-cart')).toHaveAccessibleName(/Cart, 2 items\b/);

  await screen.getByTestId('tab-cart').tap();
  await expect(screen.getByTestId('cart-line-p01-M-quantity-value')).toHaveText('2');
  await expect(screen.getByTestId('cart-line-p01-M-price')).toHaveText('$38.00');
});
