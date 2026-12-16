import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { test } from 'node:test';

import type { Rect } from '../src/capture/format.ts';
import { genericRules } from '../src/rules/generic.ts';
import { loadSample } from '../src/sample.ts';
import { toScreen, type Screen } from '../src/screen.ts';
import { appliesTo, loadSpecs, specRules } from '../src/spec.ts';

const root = new URL('..', import.meta.url).pathname;
const specs = loadSpecs(`${root}specs`);
const samples = readdirSync(`${root}samples`).map((file) => file.replace('.json', ''));

/** Every finding on a screen, as `rule: elements`. */
function findings(screen: Screen) {
  const rules = [...genericRules, ...specs.filter((spec) => appliesTo(spec, screen)).flatMap(specRules)];
  return rules.flatMap((rule) => rule.check(screen).findings.map((f) => `${f.rule}: ${Object.keys(f.elements).join(', ')}`));
}

/** A clean screen with one element moved or resized, as a layout bug would. */
function broken(sample: string, id: string, change: (box: Rect) => Partial<Rect>) {
  const screen = toScreen(loadSample(sample).snapshot);
  const element = screen.elements.find((e) => e.id === id);
  assert.ok(element, `${sample} has no ${id}`);
  element.box = { ...element.box, ...change(element.box) };
  return findings(screen);
}

const includes = (found: string[], text: string) =>
  assert.ok(found.some((finding) => finding.includes(text)), `expected "${text}" in:\n${found.join('\n') || '(no findings)'}`);

for (const name of samples) {
  const sample = loadSample(name);
  test(`${name}: ${sample.bugs.length ? `finds ${sample.bugs.join(', ')}` : 'nothing is wrong'}`, () => {
    const found = findings(toScreen(sample.snapshot));
    if (sample.bugs.length) assert.notDeepEqual(found, []);
    else assert.deepEqual(found, []);
  });
}

test('generic: an element past the side of the screen', () => {
  includes(broken('cart-full-discount', 'cart-line-p13-remove', () => ({ x: 380 })), 'off-screen: cart-line-p13-remove');
});

test('generic: chips past the side of a sideways scroller are fine', () => {
  const screen = toScreen(loadSample('catalog').snapshot);
  const chip = screen.elements.find((e) => e.id === 'category-accessories')!;
  assert.ok(chip.box.x + chip.box.width > screen.box.width, 'the sample should have a chip that runs off-screen');
  assert.deepEqual(findings(screen), []);
});

test('generic: text over text', () => {
  includes(broken('cart-full-discount', 'cart-line-p13-price', (box) => ({ y: box.y - 12 })), 'overlap: cart-line-p13-name, cart-line-p13-price');
});

test('generic: a tiny button', () => {
  includes(broken('cart-full-discount', 'cart-line-p13-quantity-decrease', () => ({ width: 20, height: 20 })), 'touch-target: cart-line-p13-quantity-decrease');
});

test('generic: the keyboard over the field being typed in', () => {
  includes(broken('cart-full-keyboard', 'promo-input', () => ({ y: 560 })), 'under-keyboard: promo-input');
});

test('spec: amounts that are not aligned', () => {
  includes(broken('cart-full-discount', 'cart-shipping', (box) => ({ x: box.x - 40 })), 'cart: align-right');
});

test('spec: uneven stepper buttons that are still big enough', () => {
  includes(broken('cart-full-discount', 'cart-line-p01-M-quantity-decrease', () => ({ width: 48 })), 'same-size');
});

test('spec: the cart list running under the summary', () => {
  includes(broken('cart-large-text', 'cart-list', (box) => ({ height: box.height + 60 })), 'cart: stacked [cart-list, cart-summary, $tab-bar]');
});

test('a missing element is reported as not checked, not as fine', () => {
  const screen = toScreen(loadSample('cart-full-discount').snapshot);
  screen.elements = screen.elements.filter((e) => e.id !== 'cart-shipping');
  const rule = specs.flatMap(specRules).find((r) => r.name.includes('align-right'))!;
  assert.deepEqual(rule.check(screen), { findings: [], notChecked: 'no cart-shipping' });
});

test('a field in focus without a keyboard on the screen is not checked', () => {
  const screen = toScreen(loadSample('cart-full-keyboard').snapshot);
  delete screen.keyboard;
  const rule = genericRules.find((r) => r.name === 'under-keyboard')!;
  assert.match(rule.check(screen).notChecked ?? '', /no keyboard/);
});
