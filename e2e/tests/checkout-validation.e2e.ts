import { test } from '@e2e-dev/mobile';
import { expect } from 'e2e';

import { addProductToCart, goToCheckout, placeOrder, products, start, within } from './helpers.ts';
import { P0 } from './priority.ts';

test('[P0] checkout shows validation errors for missing and invalid fields', P0, async ({ app, device, screen }) => {
  await start({ app, device, screen }, { user: 'alex' });
  await addProductToCart(screen, products.mug.id);
  await goToCheckout(screen);

  await placeOrder(screen);
  await expect(screen.getByTestId('checkout-error-summary')).toHaveText('Please fix the highlighted fields');
  await expect(screen.getByTestId('checkout-card-error')).toHaveText('This field is required');

  const checkout = within(screen, 'checkout');
  await checkout.fill('checkout-card', '1234');
  await checkout.fill('checkout-expiry', '13/30');
  await placeOrder(screen);
  await expect(screen.getByTestId('checkout-card-error')).toHaveText('Enter a 16-digit card number');
  await expect(screen.getByTestId('checkout-expiry-error')).toHaveText('Use the format MM/YY');

  // A new address needs its own fields.
  await checkout.tap('checkout-address-new', 'up');
  await placeOrder(screen);
  await checkout.scrollTo('checkout-street-error', 'up');
  await expect(screen.getByTestId('checkout-street-error')).toHaveText('This field is required');
  await expect(screen.getByTestId('confirmation')).toBeHidden();
});
