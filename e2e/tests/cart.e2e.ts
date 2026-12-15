import { test } from '@e2e-dev/mobile';
import { expect } from 'e2e';

import { addProductToCart, products, start } from './helpers.ts';
import { P0 } from './priority.ts';

test('[P0] cart: change quantity, remove items, totals and free shipping', P0, async ({ app, device, screen }) => {
  await start({ app, device, screen });
  await addProductToCart(screen, products.mug.id);

  await screen.getByTestId('tab-cart').tap();
  await expect(screen.getByTestId('cart-line-p13-price')).toHaveText('$16.00');
  await expect(screen.getByTestId('cart-shipping')).toHaveText('$5.99');
  await expect(screen.getByTestId('cart-total')).toHaveText('$21.99');

  await screen.getByTestId('cart-line-p13-quantity-increase').tap();
  await expect(screen.getByTestId('cart-line-p13-quantity-value')).toHaveText('2');
  await expect(screen.getByTestId('cart-line-p13-price')).toHaveText('$32.00');
  await expect(screen.getByTestId('cart-total')).toHaveText('$37.99');

  // Orders from $100 ship free.
  await addProductToCart(screen, products.runner.id, '42');
  await screen.getByTestId('tab-cart').tap();
  await expect(screen.getByTestId('cart-subtotal')).toHaveText('$151.00');
  await expect(screen.getByTestId('cart-shipping')).toHaveText('Free');
  await expect(screen.getByTestId('cart-total')).toHaveText('$151.00');

  await screen.getByTestId('cart-line-p13-remove').tap();
  await expect(screen.getByTestId('cart-total')).toHaveText('$119.00');
  await screen.getByTestId('cart-line-p07-42-remove').tap();
  await expect(screen.getByTestId('cart-empty')).toBeVisible();
});
