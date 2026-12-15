import { test } from '@e2e-dev/mobile';
import { expect } from 'e2e';

import { openLink, products, start } from './helpers.ts';
import { P2 } from './priority.ts';

test('[P2] a product link opens the product', P2, async ({ app, device, screen }) => {
  await start({ app, device, screen });
  await openLink({ device, screen }, `oracleshop://shop/product/${products.runner.id}`);
  await expect(screen.getByTestId('product-name')).toHaveText(products.runner.name);
});

test('[P2] a link to an unknown product shows "not found"', P2, async ({ app, device, screen }) => {
  await start({ app, device, screen });
  await openLink({ device, screen }, 'oracleshop://shop/product/p99');
  await expect(screen.getByTestId('product-not-found')).toBeVisible();
});

test('[P2] an order link opens the order when signed in', P2, async ({ app, device, screen }) => {
  await start({ app, device, screen }, { user: 'alex' });
  await openLink({ device, screen }, 'oracleshop://orders/1042');
  await expect(screen.getByTestId('order-details-title')).toHaveText('Order #1042');
});

test('[P2] an order link asks a guest to sign in', P2, async ({ app, device, screen }) => {
  await start({ app, device, screen });
  await openLink({ device, screen }, 'oracleshop://orders/1042');
  await expect(screen.getByTestId('order-signed-out')).toBeVisible();
});
