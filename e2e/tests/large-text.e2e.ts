import { test } from '@e2e-dev/mobile';
import { expect } from 'e2e';

import { addProductToCart, goToCheckout, products, start } from './helpers.ts';
import { P2 } from './priority.ts';

test('[P2] large system text: add to cart and open checkout', P2, async ({ app, device, screen }) => {
  await start({ app, device, screen }, { user: 'alex', largeText: true });
  await addProductToCart(screen, products.mug.id);

  await screen.getByTestId('tab-cart').tap();
  await expect(screen.getByTestId('cart-line-p13-price')).toHaveText(products.mug.price);

  await goToCheckout(screen);
  await expect(screen.getByTestId('checkout-selected-address')).toContainText('221 Baker Street');
});
