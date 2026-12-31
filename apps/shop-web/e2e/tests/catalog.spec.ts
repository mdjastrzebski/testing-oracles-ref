import { expect, test } from '../fixtures/test.ts';

test('filter products by category', async ({ page, open }) => {
  await open();
  await expect(page.getByTestId('product-card-p01')).toBeVisible();

  await page.getByTestId('category-shoes').click();

  await expect(page.getByTestId('category-shoes')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('product-card-p10-name')).toHaveText('Trail Hiking Shoes with Vibram Megagrip Outsole');
  await expect(page.getByTestId('product-card-p01')).toHaveCount(0);
});
