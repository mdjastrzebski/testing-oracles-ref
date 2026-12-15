import { test } from '@e2e-dev/mobile';
import { expect } from 'e2e';

import { products, start } from './helpers.ts';
import { P1 } from './priority.ts';

test('[P1] search narrows the catalog and shows an empty state with no match', P1, async ({ app, device, screen }) => {
  await start({ app, device, screen });

  await screen.getByTestId('catalog-search').fill('mug');
  await expect(screen.getByTestId(`product-card-${products.mug.id}`)).toBeVisible();
  await expect(screen.getByTestId(`product-card-${products.tee.id}`)).toBeHidden();

  await screen.getByTestId('catalog-search').fill('unicorn');
  await screen.getByTestId('catalog-search').press('Enter');
  await expect(screen.getByTestId('catalog-empty')).toBeVisible();
  await expect(screen.getByText('No products found')).toBeVisible();

  await screen.getByTestId('catalog-clear-search').tap();
  await expect(screen.getByTestId(`product-card-${products.tee.id}`)).toBeVisible();
});

test('[P1] category filter shows only that category', P1, async ({ app, device, screen }) => {
  await start({ app, device, screen });
  await screen.getByTestId('category-home').tap();
  await expect(screen.getByTestId(`product-card-${products.mug.id}`)).toBeVisible();
  await expect(screen.getByTestId(`product-card-${products.tee.id}`)).toBeHidden();

  await screen.getByTestId('category-all').tap();
  await expect(screen.getByTestId(`product-card-${products.tee.id}`)).toBeVisible();
});
