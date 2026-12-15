import { test } from '@e2e-dev/mobile';
import { expect } from 'e2e';

import { addProductToCart, fillPayment, goToCheckout, openSettings, placeOrder, products, start } from './helpers.ts';
import { P2 } from './priority.ts';

test('[P2] switch to German, then browse and check out', P2, async ({ app, device, screen }) => {
  await start({ app, device, screen }, { user: 'alex' });
  await openSettings(screen);
  await screen.getByTestId('settings-language-de').tap();
  await expect(screen.getByTestId('tab-cart')).toContainText('Warenkorb');

  await addProductToCart(screen, products.tee.id, 'M');
  await expect(screen.getByTestId('add-to-cart')).toHaveText('In den Warenkorb legen');

  await screen.getByTestId('tab-cart').tap();
  await expect(screen.getByTestId('cart-checkout')).toHaveText('Zur Kasse gehen');
  await goToCheckout(screen);
  await fillPayment(screen);
  await placeOrder(screen);

  await expect(screen.getByTestId('confirmation-heading')).toHaveText('Vielen Dank für Ihre Bestellung!');
});

test('[P2] dark mode with PLN prices in the cart', P2, async ({ app, device, screen }) => {
  await start({ app, device, screen });
  await openSettings(screen);
  await screen.getByTestId('settings-appearance-dark').tap();
  await screen.getByTestId('settings-currency-PLN').tap();
  await expect(screen.getByTestId('settings-appearance-dark')).toBeChecked();
  await expect(screen.getByTestId('settings-currency-PLN')).toBeChecked();

  await addProductToCart(screen, products.mug.id);
  await screen.getByTestId('tab-cart').tap();

  // $16.00 + $5.99 shipping at the demo rate of 3.95 PLN per USD.
  await expect(screen.getByTestId('cart-line-p13-price')).toHaveText('PLN 63.20');
  await expect(screen.getByTestId('cart-total')).toHaveText('PLN 86.86');
});
