import { test } from '@e2e-dev/mobile';
import { expect } from 'e2e';

import { addProductToCart, goToCheckout, products, start, within } from './helpers.ts';
import { P1 } from './priority.ts';

test('[P1] add an address and pick it at checkout', P1, async ({ app, device, screen }) => {
  await start({ app, device, screen }, { user: 'alex' });
  await screen.getByTestId('tab-profile').tap();
  await screen.getByTestId('profile-addresses').tap();
  await within(screen, 'addresses').tap('addresses-add');

  const address = within(screen, 'address');
  await address.fill('address-label', 'Studio');
  await address.fill('address-street', '12 Shoreditch High Street');
  await address.fill('address-city', 'London');
  await address.fill('address-postal-code', 'E1 6JE');
  await address.tap('address-save');

  // New addresses get ids from a100 plus the number of addresses (3 seeded).
  await expect(screen.getByTestId('address-a103')).toContainText('Studio');

  await addProductToCart(screen, products.mug.id);
  await goToCheckout(screen);
  await screen.getByTestId('checkout-address-a103').tap();
  await expect(screen.getByTestId('checkout-selected-address')).toContainText('12 Shoreditch High Street');
});
