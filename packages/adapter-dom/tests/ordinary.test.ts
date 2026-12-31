import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkTree, loadDesign, validateTree, type UiTree } from '@layout-oracle/core';

import { byId, found, nodesOf, page, PAGE_DIR, treeNow, treeOf } from './helpers.ts';

// What ordinary pages do that is no bug, each next to a bug that looks like it.
const design = await loadDesign(`${PAGE_DIR}design.yaml`);
const finds = (tree: UiTree) => found(checkTree(tree, { design }));
const rows = (count: number) => Array.from({ length: count }, (_, at) => `<p data-testid="row-${at}" style="height: 40px">Row number ${at}</p>`).join('');
const styleOf = async (body: string, style = '') => byId(await treeOf(body, style), 'it').style ?? {};

test('the colour of a table row is behind its cells', async () => {
  const table = (part: string, row: string) => treeOf(`<table><${part}><tr style="${row}"><th data-testid="it">Item</th></tr></${part.split(' ')[0]}></table>`);
  const dark = 'background: #222222; color: #ffffff';
  for (const tree of [await table('tbody', dark), await table(`thead style="${dark}"`, '')]) {
    assert.equal(byId(tree, 'it').style!.backgroundColor, '#222222');
    assert.deepEqual(finds(tree), []);
  }
});

test('the style of a control is that of the texts in it, when they agree', async () => {
  const button = (inside: string) => styleOf(`<button data-testid="it" style="color: #000000; background: #1e5cfa; font-size: 13px; width: 300px; height: 44px">${inside}</button>`);
  const white = (text: string, more = '') => `<span style="color: #ffffff; font-size: 20px; font-weight: 600; ${more}">${text}</span>`;
  const picked = ({ color, fontSize, fontWeight }: Awaited<ReturnType<typeof button>>) => [color, fontSize, fontWeight];
  assert.deepEqual(picked(await button(white('Pay now'))), ['#FFFFFF', 20, 600]);
  assert.deepEqual(picked(await button(white('Pay') + white('now', 'color: #eeeeee'))), [undefined, 20, 600]);
  assert.deepEqual(picked(await button(`Pay ${white('now')}`)), [undefined, undefined, undefined]);
  // What is typed in a field is its own.
  assert.equal((await styleOf(`<input data-testid="it" value="Tea" style="color: #222222">`)).color, '#222222');
});

test('a bar that holds only text is still a bar', async () => {
  for (const position of ['fixed', 'sticky']) {
    await treeOf(`${rows(20)}<div data-testid="bar" style="position: ${position}; bottom: 0; width: 100%; height: 60px; padding: 20px; background: #eeeeee">Total: $12.00</div>`);
    await page.evaluate(() => scrollTo(0, 9999));
    const tree = await treeNow();
    const bar = byId(tree, 'bar');
    assert.deepEqual([bar.rect.height, bar.children!.map(({ text }) => text)], [60, ['Total: $12.00']]);
    assert.equal(finds(tree).includes('stuck-under-bar: row-19, bar'), position === 'fixed', position);
  }
  await treeOf(`<div data-testid="list" style="height: 700px; overflow-y: auto">${rows(20)}</div><div data-testid="bar" style="position: absolute; bottom: 0; width: 100%; height: 60px; background: #eeeeee">Total: $12.00</div>`);
  await page.getByTestId('list').evaluate((list) => (list.scrollTop = 9999));
  assert.ok(finds(await treeNow()).includes('stuck-under-bar: row-19, bar'));
});

const dialog = `<div style="position: fixed; inset: 0; background: #00000080"><div style="margin: 130px 40px; padding: 10px; background: #ffffff"><p>Delete item?</p><button style="height: 40px">Cancel</button></div></div>`;

test('a dialog does not overlap the page under it, also when that can not scroll', async () => {
  assert.deepEqual(finds(await treeOf(rows(10) + dialog)), []);
  assert.deepEqual(finds(await treeOf(rows(30) + dialog, 'body { overflow: hidden }')), []);
  assert.deepEqual(finds(await treeOf(rows(10) + dialog.replace('background: #00000080', '').replace('<div', '<div class="dark"'), '.dark::before { content: ""; position: absolute; inset: 0; z-index: -1; background: #00000080 }')), []);
});

test('what is over a part of the page only is no dialog, and an empty layer is none', async () => {
  const lost = async (more: string) => finds(await treeOf(`<div style="height: 720px"></div><p data-testid="lost">Lost</p>${more}`, 'body { overflow: hidden }')).filter((one) => one.startsWith('off-screen'));
  const fixed = (style: string, inside = '') => `<div style="position: fixed; ${style}">${inside}</div>`;
  for (const more of [fixed('top: 0; width: 100%; height: 50px; background: #eeeeee', 'Shop'), fixed('left: 0; height: 100%; width: 80px; background: #eeeeee'), fixed('inset: 0; pointer-events: none', '<p>Saved</p>'), fixed('right: 16px; bottom: 80px; width: 56px; height: 56px; border-radius: 50%; background: #1e5cfa')]) {
    assert.deepEqual(await lost(more), ['off-screen: lost'], more);
  }
  assert.deepEqual(await lost(dialog), []);
});

test('a layer behind the page, or one that takes no taps, changes no finding', async () => {
  const tall = '<div style="height: 720px"><p data-testid="title">Your basket</p></div><p data-testid="lost">Lost</p>';
  const clash = '<p data-testid="under" style="position: absolute; top: 100px; left: 20px">Total</p><button data-testid="on" style="position: absolute; top: 100px; left: 20px; height: 40px">Pay now</button>';
  const at = async (more: string, main = '') => finds(await treeOf(`${more}<main style="${main}">${tall}${clash}</main>`, 'body { overflow: hidden }')).filter((one) => /^(off-screen|overlap)/.test(one)).sort();
  const without = await at('');
  assert.ok(without.includes('off-screen: lost') && without.includes('overlap: under, on'), without.join('; '));
  const layer = (style: string) => `<div style="position: fixed; inset: 0; background: #eeeeee; ${style}"></div>`;
  assert.deepEqual(await at(layer('z-index: -1')), without, 'a background');
  assert.deepEqual(await at(layer('z-index: -1; background: linear-gradient(#ffffff, #eeeeee)')), without, 'a gradient');
  assert.deepEqual(await at(layer('z-index: 0'), 'position: relative'), without, 'a background with a page that is put on it');
  assert.deepEqual(await at(layer('z-index: 9; opacity: 0.1; pointer-events: none')), without, 'a texture');
  assert.deepEqual((await at(layer('z-index: 9; background: #00000080'))).filter((one) => one.startsWith('off-screen')), [], 'the backdrop of a dialog');
});

test('a closed menu and a skip link are left out, and a text that runs past the side is not', async () => {
  const menu = (side: string, by: string) => `<nav data-testid="menu" style="position: fixed; top: 0; ${side}: 0; width: 280px; height: 100%; background: #ffffff; transform: translateX(${by})"><a href="#" style="display: block; height: 44px">Home</a></nav>`;
  const page = (more: string) => treeOf(`<a href="#main" style="position: absolute; left: -9999px">Skip to content</a>${more}${rows(3)}`);
  for (const closed of [menu('left', '-100%'), menu('right', '100%')]) {
    const tree = await page(closed);
    assert.deepEqual([finds(tree), nodesOf(tree).filter(({ text }) => text === 'Home' || text === 'Skip to content')], [[], []]);
  }
  assert.deepEqual(finds(await page(menu('left', '-20px'))).filter((one) => one.startsWith('off-screen')), ['off-screen: control "Home"', 'off-screen: text "Home"']);
  const sheet = await page(menu('left', '0').replace('display: block;', 'display: block; margin-left: 420px;'));
  assert.ok(finds(sheet).includes('off-screen: text "Home"'), 'the menu is open, and its link is lost');
  assert.ok(finds(await page('<p data-testid="note" style="position: absolute; left: 410px; white-space: nowrap">Past the side</p>')).includes('off-screen: note'));
});

test('what the page or a list has scrolled away is still there', async () => {
  await treeOf(`<div data-testid="cards" style="overflow-x: auto; white-space: nowrap">${'<button style="width: 200px; height: 44px">Card</button>'.repeat(4)}</div>${rows(30)}`);
  await page.evaluate(() => {
    document.querySelector('div')!.scrollLeft = 300;
    scrollTo(0, 200);
  });
  const tree = await treeNow();
  assert.equal(byId(tree, 'cards').children!.length, 4);
  assert.ok(byId(tree, 'row-0').rect.y < -100);
  await treeOf('<div style="width: 1000px"><p data-testid="start" style="width: 100px">The start</p></div>');
  await page.evaluate(() => scrollTo(300, 0));
  assert.equal(byId(await treeNow(), 'start').rect.x, -300);
});

test('what stands in the lines of a wrapped text does not overlap it', async () => {
  const text = (inside: string) => `<p data-testid="text" style="width: 300px; line-height: 30px">Your order will ${inside} at any time later on, or call us.</p>`;
  for (const [what, inside, id] of [
    ['an icon', 'show the icon <svg data-testid="in" width="16" height="16"><rect width="16" height="16" /></svg> of the shop on its box', 'in'],
    ['a chip', 'be cheaper with <code data-testid="in" style="display: inline-block; padding: 2px 6px; background: #eeeeee">SAVE10</code> before Friday at noon', 'in'],
    ['a field', 'have <input data-testid="in" value="2" style="width: 40px; height: 24px"> packs of this tea every month, and you can change it', 'in'],
    ['two phrases', '<b data-testid="in">arrive on Monday the fifth of January</b> and <b>be delivered to your neighbour next door</b>', 'in'],
  ] as const) {
    const tree = await treeOf(text(inside));
    assert.deepEqual(finds(tree), [], what);
    assert.ok(byId(tree, id), what);
    // An element with more than text in it has the size of its box.
    assert.equal(byId(tree, 'text').role, what === 'two phrases' ? 'text' : 'group', what);
  }
  // Links are as high as a line, so touch-target finds them.
  const links = (width: number) => treeOf(`<p data-testid="text" style="width: ${width}px">By creating an account you agree to our <a data-testid="terms" href="#">Terms of Service</a> and <a href="#">Privacy Policy</a>.</p>`);
  for (const width of [300, 340, 350]) assert.deepEqual(finds(await links(width)).filter((one) => !one.startsWith('touch-target')), [], `links at ${width}`);
  // The box of a phrase does not depend on what is next to it, and that of the whole text has all of its lines.
  const wraps = await links(340);
  const { rect } = byId(wraps, 'terms');
  assert.ok(rect.height < 21 && rect.x < 20 && rect.width < 120, JSON.stringify(rect));
  assert.equal(byId(wraps, 'text').rect.height, 40);
  const height = async (inside: string) => byId(await treeOf(`<div style="width: 200px">${inside}</div>`), 'it').rect.height;
  const long = '<a data-testid="it" href="#">A link with a long text that wraps</a>';
  assert.ok((await height(`See ${long}`)) < 21 && (await height(`${long} <a href="#">Another</a>`)) < 21);
  assert.equal(await height('<span data-testid="it">A text that is the only one in its box, and that wraps</span>'), 40);
  const over = await treeOf(`${text('arrive')}<p data-testid="next" style="margin-top: -20px">Another text</p>`);
  assert.deepEqual(finds(over), ['overlap: text, next']);
});

test('a control still says all that is in it', async () => {
  const tree = await treeOf('<button data-testid="it">Basket <span style="display: inline-block">3</span></button>');
  assert.equal(byId(tree, 'it').text, 'Basket 3');
});

test('overflow does nothing to an element that runs on in the line', async () => {
  const cut = (display: string) => treeOf(`<p style="font: 16px/24px Arial">Hello <span style="display: ${display}; width: 40px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">World wide</span></p>`);
  assert.deepEqual(finds(await cut('inline')), []);
  assert.deepEqual(finds(await cut('inline-block')).map((one) => one.split(':')[0]), ['text-fit']);
});

test('a dark scheme leaves the colour of the page out, unless it is certain', async () => {
  const behind = async (head: string, style = '') => (await styleOf(`${head}<p data-testid="it">Hello</p>`, style)).backgroundColor;
  assert.equal(await behind('', ':root { color-scheme: only dark }'), undefined);
  assert.equal(await behind('', ':root { color-scheme: dark }'), undefined);
  assert.equal(await behind('<meta name="color-scheme" content="dark">'), undefined);
  assert.equal(await behind('', ':root { color-scheme: light dark }'), '#FFFFFF');
  await page.emulateMedia({ colorScheme: 'dark' });
  try {
    assert.equal(await behind('', ':root { color-scheme: light dark }'), undefined);
    assert.equal(await behind('<meta name="color-scheme" content="light dark">'), undefined);
    assert.equal(await behind(''), '#FFFFFF');
  } finally {
    await page.emulateMedia({ colorScheme: null });
  }
});

test('the size of a text is as drawn, and left out when it is turned', async () => {
  const size = async (style: string) => {
    const { fontSize, lineHeight } = await styleOf(`<p data-testid="it" style="transform-origin: 0 0; font-size: 16px; ${style}">Hello</p>`);
    return [fontSize, lineHeight];
  };
  assert.deepEqual(await size(''), [16, 20]);
  assert.deepEqual(await size('transform: scale(2)'), [32, 40]);
  assert.deepEqual(await size('scale: 0.5'), [8, 10]);
  assert.deepEqual(await size('zoom: 2'), [32, 40]);
  assert.equal((await size('transform: rotate(20deg)'))[0], undefined);
  assert.equal((await size('rotate: 20deg'))[0], undefined);
  assert.equal((await size('transform: scaleX(2)'))[0], undefined);
  const list = byId(await treeOf(`<div data-testid="list" style="transform-origin: 0 0; scale: 0.5; height: 200px; overflow-y: auto">${rows(10)}</div>`), 'list');
  assert.deepEqual([list.rect.height, list.scroll!.content!.height], [100, 200]);
  // What is drawn flat, such as a menu that is closed, has no text to see.
  const flat = await treeOf('<div style="transform: scaleY(0)"><p data-testid="it">Hello</p></div>');
  validateTree(flat);
  assert.deepEqual(nodesOf(flat).filter(({ text }) => text), []);
});

test('the colour of a text is what its letters are filled with', async () => {
  assert.equal((await styleOf('<p data-testid="it" style="color: #000000; -webkit-text-fill-color: #eeeeee">Hello</p>')).color, '#EEEEEE');
});
