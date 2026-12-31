import assert from 'node:assert/strict';
import { test } from 'node:test';

import { toScreen, type Visibility } from '../src/layout/screen.ts';
import type { Edge, UiTree } from '../src/ui-tree/index.ts';
import { screenOf, treeOf, type Shown } from './helpers.ts';
import { cart, catalog } from './screens.ts';

/** What the screen model says of one element of a tree. */
function seen(tree: UiTree, id: string): Visibility {
  const element = screenOf(tree).elements.find((candidate) => candidate.id === id);
  assert.ok(element, `the screen has no ${id}`);
  return element.seen;
}

const ALL = { left: true, right: true, top: true, bottom: true };

test('an element in view is whole, with real edges', () => {
  assert.deepEqual(seen(cart(), 'cart-total'), { state: 'whole', trusted: ALL });
});

test('a sticky bar over content covers it', () => {
  const tree = treeOf([['scroll-area', '', [0, 100, 402, 774]], ['button', 'Write a review', [16, 760, 370, 48], 1, 'review'], ['group', '', [0, 798, 402, 76], 0, 'bar']]);
  assert.deepEqual(seen(tree, 'review'), { state: 'covered', trusted: ALL, cause: 'bar' });
  assert.deepEqual(seen(tree, 'bar'), { state: 'whole', trusted: ALL });
});

test('the header covers content under it, and the keyboard what is behind it', () => {
  const tree = treeOf([['header', '', [0, 47, 402, 54]], ['scroll-area', '', [0, 0, 402, 874]], ['button', 'Home', [16, 16, 370, 128], 2, 'home'], ['button', 'Work', [16, 156, 370, 128], 2, 'work']]);
  assert.deepEqual(seen(tree, 'home'), { state: 'covered', trusted: ALL, cause: 'the header' });
  assert.deepEqual(seen(tree, 'work'), { state: 'whole', trusted: ALL });
  assert.deepEqual(seen(cart({ typing: true }), 'cart-total'), { state: 'covered', trusted: ALL, cause: 'the keyboard' });
});

test('a chip past the side of a sideways scroll view is clipped by it, with its real edges, and is not off-screen', () => {
  const chip = seen(catalog(), 'category-accessories');
  assert.deepEqual(chip, { state: 'clipped', trusted: ALL, cause: 'a scroll view' });
  assert.equal(chip.offScreen, undefined);
});

test('android: a box that ends at the side of the screen is cut there, and one past it has no width', () => {
  const tree = treeOf([['button', '44', [366, 300, 36, 36], 0, 'size-44', { clippedEdges: ['right'] }], ['button', '45', [423, 300, 0, 36], 0, 'size-45', { clippedEdges: ['right'] }]], { platform: 'android' });
  assert.deepEqual(seen(tree, 'size-44'), { state: 'clipped', trusted: { ...ALL, right: false }, cause: 'the screen', offScreen: {} });
  assert.deepEqual(seen(tree, 'size-45'), { state: 'clipped', trusted: { ...ALL, left: false, right: false }, cause: 'the screen', offScreen: { past: 21 } });
});

test('a box that is cut at the left side of the screen is the mirror of one at the right', () => {
  const tree = treeOf([['button', '44', [0, 300, 36, 36], 0, 'size-44', { clippedEdges: ['left'] }], ['button', '45', [-21, 300, 0, 36], 0, 'size-45', { clippedEdges: ['left'] }]]);
  assert.deepEqual(seen(tree, 'size-44'), { state: 'clipped', trusted: { ...ALL, left: false }, cause: 'the screen', offScreen: {} });
  assert.deepEqual(seen(tree, 'size-45'), { state: 'clipped', trusted: { ...ALL, left: false, right: false }, cause: 'the screen', offScreen: { past: 21 } });
});

test('a box that is cut at the bottom of the screen goes on below it, by an unknown length', () => {
  const tree = treeOf([['button', 'Pay', [16, 834, 100, 40], 0, 'pay', { clippedEdges: ['bottom'] }], ['button', 'Help', [16, 884, 100, 0], 0, 'help', { clippedEdges: ['bottom'] }]]);
  assert.deepEqual(seen(tree, 'pay'), { state: 'clipped', trusted: { ...ALL, bottom: false }, cause: 'the screen', offBottom: {} });
  assert.deepEqual(seen(tree, 'help'), { state: 'clipped', trusted: { ...ALL, top: false, bottom: false }, cause: 'the screen', offBottom: { past: 10 } });
});

test('a box is cut by a sideways scroll view only where that view ends', () => {
  const cause = (x: number) => seen(treeOf([['group', '', [0, 100, 300, 36], 0, 'row', { scroll: { axis: 'horizontal' } }], ['button', 'Shoes', [x, 100, 60, 36], 1, 'chip', { clippedEdges: ['right'] }]]), 'chip').cause;
  assert.equal(cause(240), 'scroll view row');
  assert.equal(cause(200), 'the screen');
});

test('what goes on past the side of its card is clipped by it', () => {
  const badge = (x: number, y: number, width: number) => seen(treeOf([['group', '', [16, 100, 200, 60], 0, 'card'], ['text', 'New', [x, y, width, 20], 0, 'badge']]), 'badge');
  assert.deepEqual(badge(100, 120, 150), { state: 'clipped', trusted: ALL, cause: 'its card card' });
  assert.equal(badge(16, 100, 250).state, 'clipped', 'from its corner');
  assert.equal(badge(15.5, 99.5, 250).state, 'clipped', 'from its corner, rounded');
  assert.equal(badge(100, 140.5, 150).state, 'clipped', 'at its end, rounded');
  for (const [x, y, width] of [[100, 120, 116], [100, 120, 116.5], [10, 120, 250], [216, 120, 50], [100, 90, 150], [100, 150, 150]] as const) assert.equal(badge(x, y, width).state, 'whole', `${x}, ${y}, ${width}`);
});

test('a view that lies over the side of a card is not cut by it, when the source says what covers what', () => {
  const button = (parent: number, more: object) => seen(treeOf([['group', '', [16, 100, 200, 60], 0, 'card'], ['button', 'Pay', [100, 120, 150, 20], parent, 'pay', more]]), 'pay').state;
  assert.equal(button(0, { coveredBy: [] }), 'whole');
  assert.equal(button(1, { coveredBy: [] }), 'clipped', 'in the card');
  assert.equal(button(0, {}), 'clipped', 'a source that does not know');
});

test('only what does not scroll, in a view with a size, is past the bottom of the screen', () => {
  const pay = (...views: Shown[]) => seen(treeOf([...views, ['button', 'Pay', [16, 850, 370, 48], views.length, 'pay']]), 'pay').offBottom;
  assert.deepEqual(pay(), { past: 24 });
  assert.equal(pay(['scroll-area', '', [0, 100, 402, 774]]), undefined);
  assert.equal(pay(['group', '', [0, 850, 402, 0]]), undefined);
});

test('the headers and cards of the page say nothing about a dialog over it, and a dialog covers only what is behind it', () => {
  const page: Shown[] = [
    ['group', '', [0, 0, 402, 874]], ['header', 'Cart', [0, 47, 402, 54], 1], ['text', 'Total', [16, 200, 100, 20], 1, 'total'], ['text', 'Tax', [16, 760, 100, 20], 1, 'tax'],
    ['group', '', [16, 400, 200, 60], 0, 'card'],
  ];
  const sheet: Shown[] = [['group', '', [0, 100, 402, 774]], ['header', 'Pay', [0, 100, 402, 54], 6]];
  const dialog = (at: number, header: boolean): Shown[] => [['window', '', [0, 180, 402, 400]], ...(header ? [['header', 'Sure?', [0, 180, 402, 20], at] as Shown] : []), ['text', 'Delete it?', [30, 420, 300, 20], at, 'question']];
  assert.equal(seen(treeOf([...page, ...sheet, ...dialog(8, false)]), 'question').state, 'whole', 'over a page and a sheet');
  assert.equal(seen(treeOf([...page, ...dialog(6, true)]), 'question').state, 'whole', 'over a page with a card');
  assert.equal(seen(treeOf([...page, ...dialog(6, true)]), 'total').cause, 'another page');
  assert.equal(seen(treeOf([...page, ...dialog(6, true)]), 'tax').state, 'whole', 'next to the dialog');
  assert.equal(seen(treeOf([...page, ...sheet]), 'total').cause, 'another page', 'behind a sheet');
});

test('content at the top of a page is only cut when the page has more above it', () => {
  const image = (clippedEdges?: Edge[]) => {
    const shown: Shown[] = [['scroll-area', '', [0, 108, 402, 766], 0, 'page'], ['image', 'Watch', [0, 108, 402, 274], 1, 'photo', clippedEdges ? { clippedEdges } : {}]];
    return seen(treeOf(shown, { platform: 'android' }), 'photo');
  };
  assert.deepEqual(image(), { state: 'whole', trusted: ALL });
  assert.deepEqual(image(['top']), { state: 'clipped', trusted: { ...ALL, top: false }, cause: 'scroll view page' });
});

test('ios: the keyboard covers a button that ends above the edge of its frame', () => {
  // As on the shop's sign-up screen. The adapter adds the rounded top to the keyboard.
  const tree = treeOf([['button', 'Sign in', [16, 540, 370, 48], 0, 'sign-in']], { keyboard: { x: 0, y: 573, width: 402, height: 243 } });
  assert.equal(toScreen(tree, false).elements.find(({ id }) => id === 'sign-in')!.seen.cause, 'the keyboard');
});
