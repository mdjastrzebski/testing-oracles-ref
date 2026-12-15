import { test } from '@e2e-dev/mobile';
import { expect } from 'e2e';

import { start } from './helpers.ts';
import { P1, P2 } from './priority.ts';

test('[P1] open a past order from the order history', P1, async ({ app, device, screen }) => {
  await start({ app, device, screen }, { user: 'alex' });
  await screen.getByTestId('tab-orders').tap();

  await expect(screen.getByTestId('order-1042-status')).toContainText('Shipped');
  await expect(screen.getByTestId('order-1041-total')).toHaveText('$34.99');

  await screen.getByTestId('order-1042').tap();
  await expect(screen.getByTestId('order-details-title')).toHaveText('Order #1042');
  await expect(screen.getByTestId('order-line-p07')).toContainText('Everyday Runner');
  await expect(screen.getByTestId('order-line-p13')).toContainText('Ceramic Mug');
  await expect(screen.getByTestId('order-details-total')).toHaveText('$151.00');
});

test('[P2] order history shows an empty state when there are no orders', P2, async ({ app, device, screen }) => {
  await start({ app, device, screen }, { user: 'alex', orders: 'none' });
  await screen.getByTestId('tab-orders').tap();
  await expect(screen.getByTestId('orders-empty')).toBeVisible();
});
