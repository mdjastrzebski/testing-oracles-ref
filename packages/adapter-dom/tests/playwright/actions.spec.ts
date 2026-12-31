import { BASKET, expect, test } from './test.ts';

const FORM = '<input id="text"><input id="box" type="checkbox"><input id="file" type="file"><select id="list"><option>a<option>b</select><button id="button" ondragover="event.preventDefault()">Go</button><p id="end">End</p>';

test('locator', async ({ page }) => {
  await page.setContent(FORM);
  const [text, box, button] = [page.locator('#text'), page.locator('#box'), page.locator('#button')];
  await text.fill('a');
  await text.clear();
  await text.press('b');
  await text.pressSequentially('cd');
  await text.selectText();
  await text.focus();
  await text.blur();
  await box.check();
  await box.uncheck();
  await box.setChecked(true);
  await page.locator('#list').selectOption('b');
  await page.locator('#file').setInputFiles([]);
  await button.hover();
  await button.click();
  await button.dblclick();
  await button.tap();
  await button.dispatchEvent('click');
  await button.dragTo(page.locator('#end'));
  await button.drop({ data: { 'text/plain': 'a' } });
  await page.locator('#end').scrollIntoViewIfNeeded();
  await expect(text).toHaveValue('bcd');
});

test('page', async ({ page }) => {
  await page.setContent(FORM);
  await page.fill('#text', 'a');
  await page.press('#text', 'b');
  await page.type('#text', 'c');
  await page.focus('#text');
  await page.check('#box');
  await page.uncheck('#box');
  await page.setChecked('#box', true);
  await page.selectOption('#list', 'b');
  await page.setInputFiles('#file', []);
  await page.hover('#button');
  await page.click('#button');
  await page.dblclick('#button');
  await page.tap('#button');
  await page.dispatchEvent('#button', 'click');
  await page.dragAndDrop('#button', '#end');
  await page.mainFrame().click('#button');
});

test('devices', async ({ page }) => {
  await page.setContent(FORM);
  await page.keyboard.press('Tab');
  await page.keyboard.type('a');
  await page.keyboard.insertText('b');
  await page.keyboard.down('Shift');
  await page.keyboard.up('Shift');
  await page.mouse.click(5, 5);
  await page.mouse.dblclick(5, 5);
  await page.mouse.move(6, 6);
  await page.mouse.down();
  await page.mouse.up();
  await page.mouse.wheel(0, 10);
  await page.touchscreen.tap(5, 5);
});

test('navigation', async ({ page }) => {
  await page.goto(BASKET);
  await page.goto('data:text/html,<p>Next</p>');
  await page.goBack();
  await page.goForward();
  await page.reload();
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.setViewportSize({ width: 500, height: 500 });
  await page.setContent('<p>New</p>');
  await page.close();
});

test('no page', async () => {});

test('nothing opened', async ({ page }) => {
  expect(page.url()).toBe('about:blank');
});

test('late', async ({ page }) => {
  await page.setContent(`<button onclick="this.remove(); setTimeout(() => document.body.innerHTML = '<button data-testid=late onclick=this.remove()>Late</button>', 250)">Start</button>`);
  await page.getByText('Start').click();
  await page.getByTestId('late').click();
});

test('moving', async ({ page }) => {
  await page.setContent('<style>@keyframes slide { to { margin-left: 200px } } p { animation: slide 1s linear infinite alternate }</style><p>Moving</p>');
});

test('other page', async ({ page, context }) => {
  await page.setContent(FORM);
  const other = await context.newPage();
  await other.setContent(FORM);
  await other.click('#button');
});
