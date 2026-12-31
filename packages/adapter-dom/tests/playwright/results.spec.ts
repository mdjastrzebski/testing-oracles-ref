import { expect, test } from './test.ts';

test.describe('group', () => {
  test.describe.configure({ retries: 1 });
  test('second try', async ({ page }, info) => {
    await page.setContent('<p>Text</p>');
    expect(info.retry).toBe(1);
  });
});
test('skipped', async ({ page }) => {
  test.skip(true, 'on purpose');
  await page.close();
});
test('has to fail', async ({ page }) => {
  test.fail();
  await page.setContent('<p>Text</p>');
  expect(1).toBe(2);
});
test('no element', async ({ page }) => {
  await page.setContent('<p>Text</p>');
  await page.getByTestId('none').click();
});
