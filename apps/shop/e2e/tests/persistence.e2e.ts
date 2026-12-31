import { test } from '@e2e-dev/mobile';
import { expect } from 'e2e';

import { addProductToCart, products, start } from './helpers.ts';
import { P1 } from './priority.ts';

test('[P1] the cart and the session survive an app restart', P1, async ({ context, screen }) => {
  await start(context, { user: 'alex' });
  await addProductToCart(screen, products.mug.id);

  await context.app.open({ restart: true });

  await expect(screen.getByTestId('tab-cart')).toHaveAccessibleName(/Cart, 1 item\b/);
  await screen.getByTestId('tab-cart').tap();
  await expect(screen.getByTestId('cart-line-p13-name')).toHaveText(products.mug.name);
  await screen.getByTestId('tab-profile').tap();
  await expect(screen.getByTestId('profile-name')).toHaveText('Alex Morgan');
});
