import { expect, test } from './test.ts';

test.describe.configure({ mode: 'serial' });
test('fails first', () => expect(1).toBe(2));
test('never starts', async ({ page }) => {
  await page.close();
});
