import { test } from '@e2e-dev/mobile';
import { expect } from 'e2e';

import { addToCart, fillPayment, goToCheckout, placeOrder, products, start } from './helpers.ts';
import { P0 } from './priority.ts';

test('[P0] signed-in purchase: browse, add to cart, pay and find the order', P0, async ({ app, device, screen }) => {
  await start({ app, device, screen }, { user: 'alex' });

  await screen.getByTestId('category-shoes').tap();
  await expect(screen.getByTestId(`product-card-${products.tee.id}`)).toBeHidden();
  await screen.getByTestId(`product-card-${products.runner.id}`).tap();
  await expect(screen.getByTestId('product-name')).toHaveText(products.runner.name);
  await expect(screen.getByTestId('product-price')).toHaveText(products.runner.price);
  await addToCart(screen, '42');
  await expect(screen.getByTestId('tab-cart')).toHaveAccessibleName(/Cart, 1 item\b/);

  await goToCheckout(screen);
  // The default saved address is preselected.
  await expect(screen.getByTestId('checkout-selected-address')).toContainText('221 Baker Street');
  await fillPayment(screen);
  await placeOrder(screen);

  await expect(screen.getByTestId('confirmation-heading')).toHaveText('Thank you for your order!');
  await expect(screen.getByTestId('confirmation-body')).toContainText('Order #1043');

  await screen.getByTestId('confirmation-view-order').tap();
  await expect(screen.getByTestId('order-details-title')).toHaveText('Order #1043');
  await expect(screen.getByTestId('order-details-status')).toContainText('Processing');
  await expect(screen.getByTestId('order-details-total')).toHaveText(products.runner.price);

  await screen.getByTestId('tab-cart').tap();
  await expect(screen.getByTestId('cart-empty')).toBeVisible();
});
