import { test } from '@e2e-dev/mobile';
import { expect } from 'e2e';

import { isAndroid, openProduct, pickSize, products, start, within } from './helpers.ts';
import { P2 } from './priority.ts';

test('[P2] a sold-out product offers a back-in-stock alert instead of add to cart', P2, async ({ app, device, screen }) => {
  await start({ app, device, screen });
  await screen.getByTestId('category-accessories').tap();
  // WORKAROUND (clipped-bounds): on Android a card that only peeks in reports
  // just its visible part as its size, so it counts as fully in view. Scroll
  // to the label at the card's bottom instead.
  await within(screen, 'catalog').scrollTo(`product-card-${products.watch.id}-sold-out`);
  await expect(screen.getByTestId(`product-card-${products.watch.id}-sold-out`)).toHaveText('Out of stock');

  await openProduct(screen, products.watch.id);
  await expect(screen.getByTestId('product-sold-out')).toHaveText('Out of stock');
  await expect(screen.getByTestId('add-to-cart')).toBeHidden();

  await screen.getByTestId('notify-me').tap();
  await expect(screen.getByTestId('notify-me')).toHaveText("We'll let you know when it's back");

  await screen.getByTestId('product-scroll').scrollTo('bottom');
  await expect(screen.getByTestId('reviews-summary')).toHaveText('No reviews yet');
});

test('[P2] sold-out sizes are disabled and quantity is capped by stock', P2, async ({ app, device, screen }) => {
  test.fixme(isAndroid(device), 'Android: the app once stayed in the foreground after close');
  await start({ app, device, screen });
  await screen.getByTestId('category-shoes').tap();
  await openProduct(screen, products.trail.id);

  await pickSize(screen, '42');
  await expect(screen.getByTestId('size-38')).toBeDisabled();
  await expect(screen.getByTestId('product-low-stock')).toHaveText('Only 2 left');

  await within(screen, 'product').tap('product-quantity-increase');
  await expect(screen.getByTestId('product-quantity-value')).toHaveText('2');
  await expect(screen.getByTestId('product-quantity-increase')).toBeDisabled();

  await screen.getByTestId('add-to-cart').tap();
  await screen.getByTestId('tab-cart').tap();
  await expect(screen.getByTestId('cart-line-p10-42-quantity-value')).toHaveText('2');
  await expect(screen.getByTestId('cart-line-p10-42-quantity-increase')).toBeDisabled();
});
