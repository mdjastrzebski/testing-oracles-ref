import { expect, test } from '../fixtures/test.ts';

test('choose a size when some are sold out', async ({ page, open }) => {
  await open('/product/p10');
  await expect(page.getByTestId('size-39')).toBeDisabled();

  await page.getByTestId('add-to-cart').click();
  await expect(page.getByTestId('size-error')).toHaveText('Select a size');

  await page.getByTestId('size-42').click();
  await expect(page.getByTestId('product-low-stock')).toHaveText('Only 2 left');
  await page.getByTestId('product-quantity-increase').click();
  await expect(page.getByTestId('product-quantity-increase')).toBeDisabled();
  await page.getByTestId('add-to-cart').click();

  await expect(page.getByTestId('product-added')).toBeVisible();
  await expect(page.getByTestId('nav-cart')).toContainText('2');
});
