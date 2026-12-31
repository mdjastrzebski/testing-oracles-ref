import { expect, test } from './test.ts';

const LOG = '<script>window.log = []; const say = (what) => log.push(what);</script>';

// Before a test of this file wraps anything.
const { prepareStackTrace } = Error;
test.afterAll(() => expect(Error.prepareStackTrace).toBe(prepareStackTrace));

test('two at once', async ({ page }) => {
  await page.setContent(`${LOG}<button id="a" onclick="say('a')">A</button><button id="b" onclick="say('b')">B</button>`);
  await Promise.all([page.locator('#a').click(), page.locator('#b').click()]);
  expect(await page.evaluate('log')).toEqual(['a', 'b']);
});

test('one that waits does not stop the others', async ({ page }) => {
  await page.setContent(`<button id="a" disabled>A</button><button id="b" onclick="this.previousSibling.disabled = false">B</button>`);
  const waiting = page.locator('#a').click();
  await page.locator('#b').click();
  await waiting;
});

test('the time of the captures is not that of the test', async ({ page }) => {
  test.setTimeout(1500);
  await page.setContent('<style>@keyframes slide { to { margin-left: 200px } } p { animation: slide 1s linear infinite alternate }</style><p>Moving</p><input>');
  for (let i = 0; i < 4; i++) await page.locator('input').press('a');
});

test.describe('with a long timeout', () => {
  const { LAYOUT_DIR: dir } = process.env;
  test.use({ layoutOracle: dir ? { dir, timeout: 8000 } : undefined });

  test('an element that may be missing', async ({ page }) => {
    await page.setContent('<p>Text</p>');
    const start = Date.now();
    await page.locator('#cookies').click({ timeout: 50 }).catch(() => {});
    expect(Date.now() - start).toBeLessThan(5000);
  });
});

test('closed by its context', async ({ page, context }) => {
  await page.setContent('<p>Text</p>');
  await page.getByText('Text').click();
  await context.close();
});
