import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkTree, loadDesign, type UiTree } from '@layout-oracle/core';

import { byId, found, page, PAGE_DIR, treeNow, treeOf, withoutCoverage } from './helpers.ts';

const design = await loadDesign(`${PAGE_DIR}design.yaml`);
/** The texts that are hard to read. A text that is covered is not judged, so this shows what the checks take as in view. */
const faint = (tree: UiTree) => found(checkTree(tree, { design })).filter((one) => one.startsWith('contrast'));

const box = (x: number, y: number, width: number, height: number, more = '') => `position: absolute; left: ${x}px; top: ${y}px; width: ${width}px; height: ${height}px; ${more}`;
const FAINT = 'color: #cccccc; background: #ffffff;';
const DARK = 'background: #222222;';

test('an overlay with a z-index covers what comes after it, which the order of the tree misses', async () => {
  const tree = await treeOf(`
    <div data-testid="notice" style="${box(0, 100, 402, 60, `z-index: 2; ${DARK}`)}"></div>
    <div style="${box(0, 0, 402, 400, 'overflow-y: auto')}"><p data-testid="price" style="margin-top: 110px; ${FAINT}">Price of this item</p></div>`);
  assert.deepEqual(byId(tree, 'price').coveredBy, ['notice']);
  assert.deepEqual(byId(tree, 'notice').coveredBy, []);
  assert.deepEqual(faint(tree), []);
  assert.deepEqual(faint(withoutCoverage(tree)), ['contrast: price']);
});

test('what a z-index puts on top is clear and is checked, though it comes before what the order of the tree has over it', async () => {
  const tree = await treeOf(`
    <div style="${box(0, 0, 402, 400, 'overflow-y: auto')}"><p data-testid="price" style="${FAINT} position: relative; z-index: 2; margin-top: 110px">Price of this item</p></div>
    <div data-testid="bar" style="${box(0, 100, 402, 60, DARK)}"></div>`);
  assert.deepEqual(byId(tree, 'price').coveredBy, []);
  assert.deepEqual(faint(tree), ['contrast: price']);
  assert.deepEqual(faint(withoutCoverage(tree)), []);
});

const big = `<div data-testid="big" style="${box(0, 0, 400, 400, 'background: #ffffff')}"></div>`;

test('an 8 px overlay between the centre and the corners of a large element is found', async () => {
  const tree = await treeOf(`${big}<div data-testid="dot" style="${box(90, 120, 8, 8, DARK)}"></div>`);
  assert.deepEqual(byId(tree, 'big').coveredBy, ['dot']);
});

test('two overlays give two names in the order of the tree, and one at many points gives one', async () => {
  const two = await treeOf(`${big}<div data-testid="last" style="${box(0, 0, 20, 20, DARK)}"></div><div data-testid="first" style="${box(190, 190, 20, 20, DARK)}"></div>`);
  assert.deepEqual(byId(two, 'big').coveredBy, ['last', 'first']);
  const one = await treeOf(`${big}<div data-testid="sheet" style="${box(0, 0, 400, 400, DARK)}"><p style="color: #ffffff">Hello</p><button data-testid="ok">OK</button></div>`);
  assert.deepEqual(byId(one, 'big').coveredBy, ['sheet']);
  assert.deepEqual(byId(one, 'sheet').coveredBy, [], 'its own content does not cover it');
});

test('two overlays with the same name are in the list once, and one without a test ID goes by what it is and says', async () => {
  const badge = (x: number) => `<button style="${box(x, 50, 60, 30, DARK)}">Pay</button>`;
  const tree = await treeOf(`${big}${badge(20)}${badge(120)}<div style="${box(300, 300, 20, 20, DARK)}"></div>`);
  assert.deepEqual(byId(tree, 'big').coveredBy, ['button "Pay"', 'group without a name']);
});

test('known limit: a small overlay that is a pseudo-element, between the points, is not found', async () => {
  const tree = await treeOf(`${big}<i data-testid="far" style="${box(0, 500, 20, 20)}"></i>`, `[data-testid=far]::after { content: ''; position: absolute; left: 90px; top: -380px; width: 8px; height: 8px; background: #222222 }`);
  assert.equal(await page.evaluate(() => document.elementFromPoint(94, 124)?.getAttribute('data-testid')), 'far', 'it is there');
  assert.deepEqual(byId(tree, 'big').coveredBy, []);
});

test('a pseudo-element at one of the points makes it unknown', async () => {
  const tree = await treeOf(`${big}<i data-testid="far" style="${box(0, 500, 20, 20)}"></i>`, `[data-testid=far]::after { content: ''; position: absolute; left: 150px; top: -350px; width: 100px; height: 100px; background: #222222 }`);
  assert.equal(byId(tree, 'big').coveredBy, undefined);
});

test('what an element draws with a pseudo-element in its box can not be told from its other parts', async () => {
  const layer = `[data-testid=layer]::before { content: ''; position: absolute; inset: 0; background: #000000cc }`;
  const under = await treeOf(`<p data-testid="price" style="${FAINT}">Price of this item</p><div data-testid="layer" style="position: fixed; inset: 0"><p style="position: relative; margin-top: 300px">Wait</p></div>`, layer);
  assert.deepEqual([byId(under, 'price').coveredBy, byId(under, 'price').style!.backgroundColor], [undefined, undefined]);
  assert.deepEqual(faint(under), []);

  const paints = `[data-testid=pay]::before { content: ''; position: absolute; inset: 0; z-index: -1; background: #1e5cfa }`;
  const button = await treeOf(`<button data-testid="pay" style="position: relative; z-index: 0; border: 0; width: 200px; height: 44px; background: none; color: #ffffff"><span>Pay now</span></button>`, paints);
  assert.equal(byId(button, 'pay').style!.backgroundColor, undefined);
  assert.deepEqual(faint(button), []);

  const veil = await treeOf(`<p data-testid="price" style="position: relative; ${FAINT}">Price of this item</p>`, `[data-testid=price]::after { content: ''; position: absolute; inset: 0; background: #222222 }`);
  assert.deepEqual([byId(veil, 'price').coveredBy, byId(veil, 'price').style!.backgroundColor], [undefined, undefined]);
  const filled = await treeOf(`<button data-testid="pay" style="background: #ffffff">Pay now</button>`, paints.replace('content', 'pointer-events: none; content'));
  assert.equal(byId(filled, 'pay').style!.backgroundColor, undefined);
  // One that has a place of its own in the line is beside the text.
  const dot = await treeOf(`<button data-testid="pay" style="background: #ffffff">Pay now</button>`, `[data-testid=pay]::before { content: ''; display: inline-block; width: 8px; height: 8px; background: #222222 }`);
  assert.equal(byId(dot, 'pay').style!.backgroundColor, '#FFFFFF');
});

test('the colour behind an element is unknown when a layer that takes no taps is there', async () => {
  const over = (layer: string) => treeOf(`<div style="position: relative; height: 40px"><div style="${box(0, 0, 402, 40, layer)}"></div><p data-testid="price" style="position: relative">Price of this item</p></div>`);
  assert.equal(byId(await over(DARK), 'price').style!.backgroundColor, '#222222');
  assert.equal(byId(await over(`${DARK} pointer-events: none`), 'price').style!.backgroundColor, undefined);
});

test('it is unknown out of the viewport, and where something that takes no taps lies over it or the element takes none', async () => {
  const tree = await treeOf(`
    <div data-testid="below" style="${box(0, 690, 100, 40, DARK)}"></div>
    <div data-testid="under" style="${box(0, 0, 100, 40, DARK)}"></div><div data-testid="glass" style="${box(50, 20, 100, 40, 'background: #00000080; pointer-events: none')}"></div>
    <div data-testid="next" style="${box(0, 100, 100, 40, DARK)}"></div><div data-testid="frame" style="${box(0, 90, 100, 60, 'pointer-events: none')}"></div>`);
  for (const id of ['below', 'under', 'glass']) assert.ok(!('coveredBy' in byId(tree, id)), id);
  assert.deepEqual(byId(tree, 'next').coveredBy, [], 'a view that draws nothing hides nothing');
  const inert = await treeOf(`<p data-testid="price">Price of this item</p><div inert style="${box(0, 0, 402, 40, DARK)}"></div>`);
  assert.ok(!('coveredBy' in byId(inert, 'price')), 'nor does what is inert take taps');
});

test('a modal dialog is over the page, and what is behind it is its backdrop', async () => {
  const open = async (style: string) => {
    await treeOf(`<p data-testid="price">Price of this item</p><p style="margin-top: 720px">More</p><dialog style="${style}"><p data-testid="ask" style="color: #ffffff">Delete item?</p></dialog>`, 'body { overflow: hidden; background: #fafafa } dialog { margin: 0; border: 0 } ::backdrop { background: #000000dd }');
    await page.evaluate(() => document.querySelector('dialog')!.showModal());
    return treeNow();
  };
  const [clear, filled] = [await open('background: none'), await open(DARK)];
  assert.deepEqual([byId(clear, 'ask').coveredBy, byId(clear, 'ask').style!.backgroundColor, byId(clear, 'price').coveredBy], [[], undefined, undefined]);
  assert.equal(byId(filled, 'ask').style!.backgroundColor, '#222222');
  for (const tree of [clear, filled]) assert.deepEqual(found(checkTree(tree, { design })), []);
});

test('a view that draws nothing does not cover, and a text in it does', async () => {
  const over = (text: string) => treeOf(`<p data-testid="price" style="${box(0, 0, 300, 20)}">Price of this item</p><div data-testid="layer" style="${box(0, 0, 402, 700)}">${text}</div>`);
  assert.deepEqual(byId(await over(''), 'price').coveredBy, []);
  assert.deepEqual(byId(await over('<p data-testid="other">Another text</p>'), 'price').coveredBy, ['other']);
});

test('the round corners of a button are no gap, and its label and its parents do not cover it', async () => {
  const tree = await treeOf(`<div data-testid="card" style="padding: 20px; ${DARK}"><button data-testid="pay" style="border-radius: 24px; width: 200px; height: 48px; background: #1e5cfa"><b>Pay</b></button></div>`);
  assert.deepEqual([byId(tree, 'card').coveredBy, byId(tree, 'pay').coveredBy], [[], []]);
  assert.equal(byId(tree, 'pay').style!.backgroundColor, '#1E5CFA');
});
