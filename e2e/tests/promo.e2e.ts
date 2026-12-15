import { test } from '@e2e-dev/mobile';
import { expect, type Screen } from 'e2e';

import { addProductToCart, fillPayment, goToCheckout, placeOrder, products, start } from './helpers.ts';
import { P2 } from './priority.ts';

async function applyCode(screen: Screen, code: string) {
  await screen.getByTestId('promo-input').fill(code);
  await screen.getByTestId('promo-apply').tap();
}

test('[P2] promo codes: invalid, expired, minimum spend, then a valid code', P2, async ({ app, device, screen }) => {
  await start({ app, device, screen }, { user: 'alex' });
  await addProductToCart(screen, products.mug.id);
  await screen.getByTestId('tab-cart').tap();

  await applyCode(screen, 'BOGUS');
  await expect(screen.getByTestId('promo-error')).toHaveText('This code is not valid');
  await applyCode(screen, 'SUMMER24');
  await expect(screen.getByTestId('promo-error')).toHaveText('This code has expired');
  await applyCode(screen, 'WELCOME5');
  await expect(screen.getByTestId('promo-error')).toHaveText('Spend at least $25.00 to use this code');

  await applyCode(screen, 'save10');
  await expect(screen.getByTestId('promo-applied')).toHaveText('Code SAVE10 applied');
  await expect(screen.getByTestId('cart-discount')).toHaveText('−$1.60');
  await expect(screen.getByTestId('cart-total')).toHaveText('$20.39');

  await goToCheckout(screen);
  await fillPayment(screen);
  await placeOrder(screen);
  await screen.getByTestId('confirmation-view-order').tap();
  await expect(screen.getByTestId('order-details-discount')).toHaveText('−$1.60');
  await expect(screen.getByTestId('order-details-total')).toHaveText('$20.39');
});
