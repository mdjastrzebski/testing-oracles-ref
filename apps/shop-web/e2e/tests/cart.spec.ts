import { expect, test } from '../fixtures/test.ts';

test('change the quantity and remove an item', async ({ page, buy }) => {
  await buy('p15');
  await page.getByTestId('cart-line-p15-quantity-increase').click();
  await expect(page.getByTestId('cart-line-p15-price')).toHaveText('$158.00');
  await page.getByTestId('cart-line-p15-quantity-decrease').click();
  await expect(page.getByTestId('cart-line-p15-quantity-value')).toHaveText('1');

  await page.getByTestId('cart-line-p15-remove').click();

  await expect(page.getByTestId('cart-empty')).toBeVisible();
});

test('try a wrong and a right promo code', async ({ page, buy }) => {
  await buy('p20');
  await page.getByTestId('promo-input').fill('NOPE');
  await page.getByTestId('promo-apply').click();
  await expect(page.getByTestId('promo-error')).toBeVisible();

  await page.getByTestId('promo-input').fill('SAVE10');
  await page.getByTestId('promo-apply').click();

  await expect(page.getByTestId('promo-applied')).toBeVisible();
  await expect(page.getByTestId('cart-discount')).toHaveText('−$2.90');
});

test('read the cart in German', async ({ page, buy }) => {
  await buy('p20', { lang: 'de' });
  await expect(page.getByTestId('cart-summary')).toContainText('Zwischensumme');
  await expect(page.getByTestId('cart-subtotal')).toHaveText(/^29,00\s\$$/);
});

test.describe('dark mode', () => {
  test.use({ colorScheme: 'dark' });

  test('read the cart in dark mode', async ({ page, buy }) => {
    await buy('p01', { size: 'M' });
    await expect(page.getByTestId('cart-line-p01-M-name')).toHaveText('Classic Cotton Tee');
    await expect(page.getByTestId('cart-total')).toBeVisible();
  });
});
