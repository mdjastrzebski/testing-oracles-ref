import { test } from '@e2e-dev/mobile';
import { expect } from 'e2e';

import { addProductToCart, fillPayment, goToCheckout, placeOrder, products, start, within } from './helpers.ts';
import { P0 } from './priority.ts';

test('[P0] guest checkout with a new address', P0, async ({ app, device, screen }) => {
  await start({ app, device, screen });
  await addProductToCart(screen, products.mug.id);
  await goToCheckout(screen);

  await expect(screen.getByTestId('checkout-guest')).toHaveText('Checking out as a guest');
  const checkout = within(screen, 'checkout');
  await checkout.fill('checkout-name', 'Jamie Fox');
  await checkout.fill('checkout-email', 'jamie.fox@example.com');
  await checkout.fill('checkout-street', '8 Princes Street');
  await checkout.fill('checkout-city', 'Edinburgh');
  await checkout.fill('checkout-postal-code', 'EH2 2AN');
  await fillPayment(screen);
  await placeOrder(screen);

  await expect(screen.getByTestId('confirmation-heading')).toHaveText('Thank you for your order!');
  await expect(screen.getByTestId('confirmation-guest-hint')).toBeVisible();
  await expect(screen.getByTestId('confirmation-view-order')).toBeHidden();

  // Guests have no order history.
  await screen.getByTestId('tab-orders').tap();
  await expect(screen.getByTestId('orders-signed-out')).toBeVisible();
});
