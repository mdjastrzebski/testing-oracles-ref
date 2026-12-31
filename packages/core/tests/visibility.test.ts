import assert from 'node:assert/strict';
import { test } from 'node:test';

import { nameOf, toScreen, type Visibility } from '../src/layout/screen.ts';
import { loadSample } from '../src/samples.ts';
import type { Edge, UiNode } from '../src/ui-tree/index.ts';
import { treeOf } from './helpers.ts';

/** What the screen model says of one element of a sample. */
function seen(sample: string, name: string): Visibility {
  const { tree, scrolledSinceFocus } = loadSample(sample);
  const element = toScreen(tree, scrolledSinceFocus).elements.find((candidate) => nameOf(candidate) === name);
  assert.ok(element, `${sample} has no ${name}`);
  return element.seen;
}

const ALL = { left: true, right: true, top: true, bottom: true };

test('an element in view is whole, with real edges', () => {
  assert.deepEqual(seen('cart-full-discount', 'cart-total'), { state: 'whole', trusted: ALL });
  assert.deepEqual(seen('android-product-all-bugs', 'size-43'), { state: 'whole', trusted: ALL });
});

test('ios: a sticky bar over content covers it', () => {
  assert.deepEqual(seen('product-bar-covers-review', 'write-review'), { state: 'covered', trusted: ALL, cause: 'product-bar' });
  assert.deepEqual(seen('product-bar-covers-review', 'product-bar'), { state: 'whole', trusted: ALL });
});

test('ios: the header covers content under it, and the keyboard what is behind it', () => {
  assert.deepEqual(seen('addresses-under-header', 'address-a1'), { state: 'covered', trusted: ALL, cause: 'the header' });
  assert.deepEqual(seen('addresses-under-header', 'address-a2'), { state: 'whole', trusted: ALL });
  assert.deepEqual(seen('cart-full-keyboard', 'cart-total'), { state: 'covered', trusted: ALL, cause: 'the keyboard' });
});

test('ios: a chip past the side of a sideways scroll view is clipped by it, with its real edges, and is not off-screen', () => {
  const chip = seen('catalog', 'category-accessories');
  assert.deepEqual(chip, { state: 'clipped', trusted: ALL, cause: 'a scroll view' });
  assert.equal(chip.offScreen, undefined);
});

test('android: a box that ends at the side of the screen is cut there, and one past it has no width', () => {
  assert.deepEqual(seen('android-product-all-bugs', 'size-44'), { state: 'clipped', trusted: { ...ALL, right: false }, cause: 'the screen', offScreen: {} });
  const past = seen('android-product-all-bugs', 'size-45');
  assert.deepEqual({ ...past, offScreen: { past: Math.round(past.offScreen!.past!) } }, {
    state: 'clipped',
    trusted: { ...ALL, left: false, right: false },
    cause: 'the screen',
    offScreen: { past: 21 },
  });
  assert.deepEqual(seen('android-cart-all-bugs', 'cart-line-p10-42-remove'), { state: 'clipped', trusted: { ...ALL, right: false }, cause: 'the screen', offScreen: {} });
});

test('android: content at the top of a page is only cut when the page has more above it', () => {
  const { tree } = loadSample('android-product-all-bugs');
  const image = (clippedEdges?: Edge[]) => {
    const change = (node: UiNode): UiNode => ({
      ...node,
      ...(node.testId === 'product-image' ? { clippedEdges } : {}),
      ...(node.children ? { children: node.children.map(change) } : {}),
    });
    return toScreen({ ...tree, root: change(tree.root) }, false).elements.find((e) => e.id === 'product-image')!.seen;
  };
  assert.deepEqual(image(), { state: 'whole', trusted: ALL });
  assert.deepEqual(image(['top']), { state: 'clipped', trusted: { ...ALL, top: false }, cause: 'scroll view product-scroll' });
});

test('ios: the keyboard covers a button that ends above the edge of its frame', () => {
  // As on the shop's sign-up screen. The adapter adds the rounded top to the keyboard.
  const tree = treeOf([['button', 'Sign in', [16, 540, 370, 48], 0, 'sign-in']], { keyboard: { x: 0, y: 573, width: 402, height: 243 } });
  assert.equal(toScreen(tree, false).elements.find(({ id }) => id === 'sign-in')!.seen.cause, 'the keyboard');
});
