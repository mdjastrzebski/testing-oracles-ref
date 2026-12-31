import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkTree, loadDesign, type UiTree } from '@layout-oracle/core';

import { byId, found, nodesOf, PAGE_DIR, page, treeNow, treeOf } from './helpers.ts';

const design = await loadDesign(`${PAGE_DIR}design.yaml`);
const cut = (tree: UiTree) => found(checkTree(tree, { design })).filter((one) => one.startsWith('text-fit'));
const near = (a: number, b: number) => Math.abs(a - b) <= 1;

test('the role is that of the role attribute, and else of the tag', async () => {
  const tree = await treeOf(`
    <header data-testid="top">Top</header><article><header data-testid="part"><p>Part</p><p>Two</p></header></article>
    <button data-testid="button">A</button><a data-testid="link" href="#">B</a><input type="checkbox" data-testid="check" checked>
    <input data-testid="field" value="Ann"><textarea data-testid="area"></textarea><input type="search" data-testid="search" placeholder="Find">
    <input type="submit" data-testid="send" value="Send"><select data-testid="select"><option>One</option></select>
    <svg data-testid="icon" width="20" height="20"><title>Star</title></svg><p data-testid="text">C</p><h2 data-testid="title">D</h2>
    <div data-testid="fake" role="button">E</div><button data-testid="tab" role="tab">F</button><button data-testid="odd" role="presentation"><i>G</i><br>H</button><div data-testid="bar" role="banner">I</div>`);
  const roles = Object.fromEntries(nodesOf(tree).filter(({ testId }) => testId).map(({ testId, role }) => [testId, role]));
  assert.deepEqual(roles, {
    top: 'header', part: 'group', button: 'button', link: 'control', check: 'control', field: 'text-field', area: 'text-field', search: 'text-field',
    send: 'button', select: 'control', icon: 'image', text: 'text', title: 'text', fake: 'button', tab: 'control', odd: 'text', bar: 'header',
  });
  assert.deepEqual(byId(tree, 'check').state, { checked: true });
  assert.deepEqual(['field', 'search', 'send', 'select', 'button'].map((id) => byId(tree, id).text), ['Ann', 'Find', 'Send', 'One', 'A']);
  assert.equal(byId(tree, 'search').style?.color, undefined, 'a hint has a colour of its own');
  assert.ok(byId(tree, 'field').style?.color);
});

test('states come from the element or from its aria attributes, and a password is never read', async () => {
  await treeOf(`<button data-testid="off" disabled>A</button><div data-testid="off-too" role="button" aria-disabled="true">B</div><div data-testid="on" role="tab" aria-selected="true">C</div><div data-testid="switch" role="switch" aria-checked="true">D</div><input data-testid="secret" type="password" value="hunter2">`);
  await page.getByTestId('secret').focus();
  const tree = await treeNow();
  assert.deepEqual(['off', 'off-too', 'on', 'switch', 'secret'].map((id) => byId(tree, id).state), [{ disabled: true }, { disabled: true }, { selected: true }, { checked: true }, { focused: true }]);
  assert.equal(byId(tree, 'secret').role, 'password-field');
  assert.ok(!JSON.stringify(tree).includes('hunter2'));
});

test('a button that is pressed and the link of this page are selected', async () => {
  const tree = await treeOf('<button data-testid="on" aria-pressed="true">Bold</button><button data-testid="off" aria-pressed="false">Italic</button><a data-testid="here" href="#" aria-current="page">Home</a><a data-testid="there" href="#" aria-current="false">Orders</a>');
  assert.deepEqual(['on', 'off', 'here', 'there'].map((id) => byId(tree, id).state?.selected), [true, undefined, true, undefined]);
});

test('an element with only text is that text, where the text is drawn', async () => {
  const tree = await treeOf('<div data-testid="label" style="padding: 10px; width: 300px">Total  <b>price</b>\n</div>');
  const label = byId(tree, 'label');
  assert.deepEqual([label.role, label.text], ['text', 'Total price']);
  assert.ok(near(label.rect.x, 10) && near(label.rect.y, 10) && near(label.rect.height, 20) && label.rect.width < 120, JSON.stringify(label.rect));
  assert.deepEqual(label.children?.map(({ role, text }) => [role, text]), [['text', 'price']]);
  assert.equal(label.children![0]!.style!.fontWeight, 700);
});

test('a link in a wrapped paragraph does not overlap it, and a control next to a text is beside it', async () => {
  const tree = await treeOf('<p style="width: 200px">Read all of <a data-testid="terms" href="#">the terms of use of this shop</a> before you pay for anything</p><div style="margin-top: 20px">Coupon <button data-testid="add" style="height: 30px; width: 60px">Add</button></div>');
  assert.deepEqual(found(checkTree(tree, { design })).filter((one) => one.startsWith('overlap')), []);
  assert.ok(nodesOf(tree).some(({ text }) => text === 'Read all of the terms of use of this shop before you pay for anything'));
  assert.ok(nodesOf(tree).some(({ text }) => text === 'Coupon'));
});

test('what nobody can see is left out, and what is in it and shows is kept', async () => {
  const tree = await treeOf(`
    <p style="display: none">none</p><div style="visibility: hidden">hidden <p style="visibility: visible" data-testid="shown">shown</p></div><p style="opacity: 0">clear</p>
    <span style="position: absolute; width: 1px; height: 1px; overflow: hidden">for screen readers</span><div style="height: 0; overflow: hidden"><p>folded</p></div>
    <details><summary>More</summary><p>closed</p></details><div style="display: contents">loose</div><script>'script'</script>`);
  assert.deepEqual(nodesOf(tree).flatMap(({ role, text }) => (role === 'text' ? [text] : [])), ['shown', 'More', 'loose']);
});

test('text-fit: a label that ends with "…" is cut, and the same one in a wider box is not', async () => {
  const label = (width: number, more = 'overflow: hidden; text-overflow: ellipsis; white-space: nowrap') =>
    treeOf(`<p data-testid="label" style="width: ${width}px; padding: 0 4px; ${more}">Delivery to your door</p>`);
  const narrow = await label(80);
  assert.deepEqual(cut(narrow), ['text-fit: label']);
  const { rect, textMetrics } = byId(narrow, 'label');
  assert.equal(textMetrics!.available.width, 72, 'the space inside its padding');
  assert.ok(textMetrics!.required.width > 120 && rect.width <= 72);
  assert.deepEqual(cut(await label(300)), []);
  // Nothing cuts this one, so it runs out of its box. That is for other checks.
  const runsOut = await label(80, 'white-space: nowrap');
  assert.deepEqual(cut(runsOut), []);
  assert.deepEqual(byId(runsOut, 'label').textMetrics!.available, byId(runsOut, 'label').textMetrics!.required);
});

test('text-fit: a text that is cut in height, by its lines or by the box around it', async () => {
  const text = 'Picked by hand in the spring, and dried on the day it was picked';
  const clamp = await treeOf(`<p data-testid="note" style="width: 160px; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden">${text}</p>`);
  assert.deepEqual(cut(clamp), ['text-fit: note']);
  assert.equal(byId(clamp, 'note').textMetrics!.available.height, 40);
  assert.ok(byId(clamp, 'note').textMetrics!.required.height >= 60);
  assert.deepEqual(cut(await treeOf(`<div style="width: 160px; height: 50px; overflow: hidden"><p data-testid="note">${text}</p></div>`)), ['text-fit: note']);
  // The letters of a tight line are higher than the line, and reach into the padding of the button. Neither is a cut.
  assert.deepEqual(cut(await treeOf('<p data-testid="note" style="line-height: 1; overflow: hidden">Tight</p><button style="height: 28px; padding: 8px; overflow: hidden">Pay</button>')), []);
});

test('text-fit: what is placed freely is cut by the box that it is placed in', async () => {
  const cut = async (position: string, holds: string) => {
    const tree = await treeOf(`<div style="overflow: hidden; width: 120px; height: 40px; ${holds}"><div style="position: ${position}; white-space: nowrap"><p data-testid="note">A text that is longer than its box</p></div></div>`);
    return found(checkTree(tree, { design })).includes('text-fit: note');
  };
  for (const holds of ['transform: translateX(0)', 'scale: 1', 'filter: blur(0)', 'perspective: 100px', 'contain: paint', 'will-change: transform']) {
    assert.deepEqual([await cut('absolute', holds), await cut('fixed', holds)], [true, true], holds);
  }
  assert.deepEqual([await cut('absolute', ''), await cut('fixed', ''), await cut('absolute', 'position: relative'), await cut('fixed', 'position: relative')], [false, false, true, false]);
});

test('text-fit: a text that starts late in its box, and one that is placed out of the box around it', async () => {
  const icon = '<i style="display: inline-block; width: 60px; height: 10px"></i>';
  assert.deepEqual(cut(await treeOf(`<div style="width: 180px; overflow: hidden; white-space: nowrap">${icon}<span data-testid="label">Delivery to your door</span></div>`)), ['text-fit: label']);
  assert.deepEqual(cut(await treeOf('<div style="width: 50px; height: 20px; overflow: hidden"><p data-testid="label" style="position: absolute; white-space: nowrap">Delivery to your door</p></div>')), []);
});

const ROWS = Array.from({ length: 12 }, (_, i) => `<p data-testid="row-${i}" style="height: 40px">Row ${i}</p>`).join('');

test('the content of a scroll area moves with it, and has the padding at its end', async () => {
  await treeOf(`<div data-testid="list" style="margin-top: 100px; height: 200px; padding: 10px 0 70px; border: 1px solid; overflow-y: auto">${ROWS}</div>`);
  const scroll = async (top: number) => {
    await page.getByTestId('list').evaluate((list, to) => (list.scrollTop = to), top);
    return byId(await treeNow(), 'list').scroll;
  };
  assert.deepEqual(await scroll(0), { axis: 'vertical', content: { x: 1, y: 101, width: 400, height: 560 } });
  assert.deepEqual((await scroll(30))!.content!.y, 71);
  const end = (await scroll(9999))!.content!;
  assert.equal(end.y + end.height, 299, 'its end is that of the list');
});

test('a row of cards scrolls sideways, and a box that only cuts does not scroll', async () => {
  const cards = '<i style="display: inline-block; width: 300px; height: 50px"></i>'.repeat(3);
  const tree = await treeOf(`<div data-testid="cards" style="overflow-x: auto; white-space: nowrap">${cards}</div><div data-testid="cut" style="overflow: hidden; white-space: nowrap">${cards}</div>`);
  assert.equal(byId(tree, 'cards').scroll!.axis, 'horizontal');
  assert.equal(byId(tree, 'cut').scroll, undefined);
});

test('a page that scrolls is a scroll area, and what stays in place over it is not in it', async () => {
  await treeOf(`<div data-testid="sticky" style="position: sticky; top: 0; height: 40px; background: #ffffff">Menu</div>${ROWS}${ROWS.replaceAll('row-', 'more-')}<div data-testid="fixed" style="position: fixed; bottom: 0; width: 100%; height: 60px; background: #ffffff"><button>Pay</button></div>`);
  await page.evaluate(() => scrollTo(0, 100));
  const { root } = await treeNow();
  const [area, sticky, fixed, ...more] = root.children!;
  assert.deepEqual([area!.rect, area!.scroll!.axis, area!.scroll!.content!.y], [root.rect, 'vertical', -100]);
  assert.deepEqual([sticky!.testId, fixed!.testId, more.length], ['sticky', 'fixed', 0]);
  assert.deepEqual(byId({ platform: 'web', root }, 'row-2').coveredBy, ['sticky']);
  // Under the fixed bar at the end of the page, nothing can bring the last rows out.
  await page.evaluate(() => scrollTo(0, 9999));
  assert.ok(found(checkTree(await treeNow(), { design })).includes('stuck-under-bar: more-11, fixed'));
});

test('what stays in place comes before what stays in place in it', async () => {
  const stays = (position: string) => `<div data-testid="outer" style="position: ${position}; top: 0; height: 80px; background: #ffffff"><button data-testid="inner" style="position: ${position}; top: 0; height: 40px">Close</button></div>${ROWS}`;
  for (const position of ['fixed', 'sticky']) {
    const names = nodesOf(await treeOf(`${stays(position)}${ROWS.replaceAll('row-', 'more-')}`)).map(({ testId }) => testId).filter((id) => id === 'outer' || id === 'inner');
    assert.deepEqual(names, ['outer', 'inner'], position);
  }
});

test('from right to left, what is scrolled sideways keeps its place', async () => {
  const cards = '<button style="width: 200px; height: 44px">Card</button>'.repeat(3);
  await treeOf(`<div style="width: 1000px"><p data-testid="start" style="width: 80px">Start</p><p data-testid="end" style="width: 80px; margin-right: 920px">End</p></div><div data-testid="cards" style="width: 300px; overflow-x: auto; white-space: nowrap">${cards}</div>`);
  await page.evaluate(() => {
    document.body.dir = 'rtl';
    document.querySelector('[data-testid=cards]')!.scrollLeft = -50;
    scrollTo(-300, 0);
  });
  const tree = await treeNow();
  assert.deepEqual([byId(tree, 'end').rect.x < 0, byId(tree, 'start').rect.x > 402], [true, true]);
  const { rect, scroll } = byId(tree, 'cards');
  assert.equal(scroll!.content!.x, rect.x - (600 - 300 - 50));
});

test('a page that can not scroll loses what is below the screen', async () => {
  const body = `<div style="height: 720px"></div><p data-testid="lost">Lost</p>`;
  const finds = async (style: string) => found(checkTree(await treeOf(body, style), { design }));
  assert.deepEqual(await finds(''), []);
  assert.deepEqual(await finds('body { overflow: hidden }'), ['off-screen: lost']);
});

test('colours are exact in any notation, and only there when one solid colour is what people see', async () => {
  const p = (id: string, style: string, around = '') => `<div style="${around}"><p data-testid="${id}" style="${style}">Some words</p></div>`;
  const tree = await treeOf(`
    ${p('plain', 'color: rgb(200 0 0); font-size: 18px; font-weight: 600')}${p('modern', 'color: oklch(1 0 0); background: color(srgb 0 0 0)')}${p('inherits', '', 'background: #eeeeee')}
    ${p('gradient', '', 'background: linear-gradient(#ffffff, #000000)')}${p('glass', '', 'background: #00000080')}${p('see-through', 'color: #00000080')}${p('faded', 'opacity: 0.5; background: #ff0000')}
    <div style="position: relative; height: 40px"><img alt="" style="position: absolute; width: 200px; height: 40px"><p data-testid="on-photo" style="position: relative">Some words</p></div>
    <div style="position: relative; height: 40px"><div style="position: absolute; width: 30px; height: 40px; background: #ff0000"></div><p data-testid="on-two" style="position: relative">Some words</p></div>`,
    'body { background: #fafafa }');
  const style = (id: string) => byId(tree, id).style;
  assert.deepEqual(style('plain'), { color: '#C80000', backgroundColor: '#FAFAFA', fontSize: 18, lineHeight: 20, fontWeight: 600 });
  assert.deepEqual([style('modern')!.color, style('modern')!.backgroundColor], ['#FFFFFF', '#000000']);
  assert.equal(style('inherits')!.backgroundColor, '#EEEEEE');
  for (const id of ['gradient', 'glass', 'faded', 'on-photo', 'on-two']) assert.equal(style(id)!.backgroundColor, undefined, id);
  for (const id of ['see-through', 'faded']) assert.equal(style(id)!.color, undefined, id);
});
