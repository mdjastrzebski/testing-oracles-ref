import { test } from '@e2e-dev/mobile';
import { expect } from 'e2e';

import { addProductToCart, cards, fillPayment, goToCheckout, placeOrder, products, start, within } from './helpers.ts';
import { P1 } from './priority.ts';

test('[P1] a declined card shows an error and another card succeeds', P1, async ({ app, device, screen }) => {
  await start({ app, device, screen }, { user: 'alex' });
  await addProductToCart(screen, products.mug.id);
  await goToCheckout(screen);

  await fillPayment(screen, cards.declined);
  await placeOrder(screen);
  await expect(screen.getByTestId('checkout-payment-error')).toHaveText('Your card was declined. Try another card.');
  await expect(screen.getByTestId('confirmation')).toBeHidden();

  const checkout = within(screen, 'checkout');
  await checkout.fill('checkout-card', cards.insufficientFunds);
  await placeOrder(screen);
  await expect(screen.getByTestId('checkout-payment-error')).toHaveText('Insufficient funds. Try another card.');

  await checkout.fill('checkout-card', cards.success);
  await placeOrder(screen);
  await expect(screen.getByTestId('confirmation-heading')).toHaveText('Thank you for your order!');
});
