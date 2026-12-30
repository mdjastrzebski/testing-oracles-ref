import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Rect } from '../src/capture/format.ts';
import { loadSample } from '../src/sample.ts';
import { nameOf, toScreen, type Visibility } from '../src/screen.ts';

/** What the screen model says of one element of a sample. */
function seen(sample: string, name: string): Visibility {
  const { snapshot, scrolled } = loadSample(sample);
  const element = toScreen(snapshot, scrolled).elements.find((candidate) => nameOf(candidate) === name);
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
  const { snapshot } = loadSample('android-product-all-bugs');
  const image = (hiddenContentAbove: boolean) =>
    toScreen({ ...snapshot, nodes: snapshot.nodes.map((node) => (node.identifier === 'product-scroll' ? { ...node, hiddenContentAbove } : node)) })
      .elements.find((e) => e.id === 'product-image')!.seen;
  assert.deepEqual(image(false), { state: 'whole', trusted: ALL });
  assert.deepEqual(image(true), { state: 'clipped', trusted: { ...ALL, top: false }, cause: 'scroll view product-scroll' });
});

test('ios: the keyboard begins above its frame, at its rounded top or its suggestions', () => {
  const frame = { x: 0, y: 590, width: 402, height: 226 };
  const node = (index: number, kind: string, rect: Rect, identifier?: string) => ({ index, ...(index ? { parentIndex: 0 } : {}), kind, rect, ...(identifier ? { identifier } : {}) });
  const screen = (strip?: Rect) =>
    toScreen({
      nodes: [
        node(0, 'application', { x: 0, y: 0, width: 402, height: 874 }),
        // As on the shop's sign-up screen: it ends above the frame's edge, and its lower half is under the keyboard.
        node(1, 'button', { x: 16, y: 540, width: 370, height: 48 }, 'sign-in'),
        ...(strip ? [node(2, 'other', strip, 'SystemInputAssistantView')] : []),
      ],
      keyboard: { kind: 'visible', frame },
    });
  assert.deepEqual(screen().keyboard, { ...frame, y: 573, height: 243 });
  assert.equal(screen().elements.find(({ id }) => id === 'sign-in')!.seen.cause, 'the keyboard');
  assert.deepEqual(screen({ x: 0, y: 546, width: 402, height: 44 }).keyboard, { ...frame, y: 546, height: 270 });
});
