import { expect, test } from '../fixtures/test.ts';

const EMAIL = 'maximiliane.featherstonehaugh@customer-mail.example.com';

test('buy a product as a guest', async ({ page, open }) => {
  await open();
  await page.getByTestId('product-card-p02').click();
  await page.getByTestId('size-M').click();
  await page.getByTestId('add-to-cart').click();
  await page.getByTestId('nav-cart').click();
  await page.getByTestId('cart-checkout').click();

  await page.getByTestId('checkout-name').fill('Max Featherstonehaugh');
  await page.getByTestId('checkout-email').fill(EMAIL);
  await page.getByTestId('checkout-street').fill('1 Main Street');
  await page.getByTestId('checkout-city').fill('Springfield');
  await page.getByTestId('checkout-postal-code').fill('12345');
  await page.getByTestId('checkout-card').fill('4242 4242 4242 4242');
  await page.getByTestId('checkout-expiry').fill('12/40');
  await page.getByTestId('checkout-cvc').fill('123');
  await page.getByTestId('checkout-place-order').click();

  await expect(page.getByTestId('confirmation-body')).toContainText('1043');
  await expect(page.getByTestId('confirmation-email')).toHaveText(EMAIL);
  await page.getByTestId('confirmation-continue').click();
  await expect(page.getByTestId('catalog-list')).toBeVisible();
});

test('see what is missing in an empty checkout form', async ({ page, buy }) => {
  await buy('p13');
  await page.getByTestId('cart-checkout').click();

  await page.getByTestId('checkout-place-order').click();

  for (const field of ['name', 'email', 'street', 'city', 'postal-code', 'card', 'expiry', 'cvc']) {
    await expect(page.getByTestId(`checkout-${field}-error`)).toBeVisible();
  }
});
