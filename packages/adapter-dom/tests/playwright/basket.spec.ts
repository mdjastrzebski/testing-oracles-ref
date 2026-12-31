import { BASKET, expect, test } from './test.ts';

for (const name of ['one', 'two', 'three', 'four']) {
  test(`basket ${name}`, async ({ page }) => {
    await page.goto(BASKET);
    await page.getByTestId('basket-pay').click();
    await expect(page.getByTestId('basket-pay')).toBeVisible();
  });
}
