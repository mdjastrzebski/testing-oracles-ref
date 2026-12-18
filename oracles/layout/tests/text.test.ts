import assert from 'node:assert/strict';
import { test } from 'node:test';

import { androidSize } from '../src/text-size.ts';
import { loadDesign } from '../src/design.ts';
import { linesOf, widthOf } from '../src/text.ts';

const design = await loadDesign(new URL('../design.yaml', import.meta.url).pathname);
const style = (platform: 'android' | 'ios', name: string) => design.styles[platform].find((s) => s.name === name)!;

// Boxes of texts that are exactly as wide as their text, from real captures.
for (const [platform, text, name, box] of [
  ['android', '$151.00', 'body', 54.5],
  ['android', 'Subtotal', 'body', 56.8],
  ['ios', '$151.00', 'body', 53.7],
  ['ios', 'Subtotal', 'body', 57.7],
] as const) {
  test(`${platform}: "${text}" is as wide as on the phone`, () => {
    const width = widthOf(text, style(platform, name))!;
    assert.ok(Math.abs(width - box) / box < 0.04, `calculated ${width}, the phone shows ${box}`);
  });
}

test('breaks lines after spaces and hyphens, and inside a word that is too long', () => {
  const body = style('android', 'body');
  assert.equal(linesOf('Linen Shirt', body, 200), 1);
  assert.equal(linesOf('Linen Shirt', body, 60), 2);
  assert.equal(linesOf('Extra-Large', body, 60), 2);
  assert.equal(linesOf('Zwischensumme', body, 72), 2);
});

test('does not guess the width of characters the font table misses', () => {
  assert.equal(widthOf('棉 T 恤', style('ios', 'body')), undefined);
});

test('Android enlarges small text more than large text', () => {
  assert.equal(androidSize(16, 1), 16);
  // Line heights of the large text test, where the setting is 1.5.
  assert.deepEqual([16, 20, 22, 32].map((size) => Math.round(androidSize(size, 1.5))), [23, 26, 27, 32]);
});

test("counts the style's letter spacing once per character", () => {
  const body = style('ios', 'body');
  assert.ok(Math.abs(widthOf('CONTACT', { ...body, spacing: 0.5 })! - widthOf('CONTACT', body)! - 3.5) < 0.001);
});

test('a saved text size is a factor on Android and a name on iOS', async () => {
  const { factorOf } = await import('../src/text-size.ts');
  assert.equal(factorOf('1.5', 'android'), 1.5);
  assert.equal(factorOf('large', 'ios'), 1);
  assert.equal(factorOf('accessibility-medium', 'ios'), 1.786);
  assert.equal(factorOf('huge', 'ios'), undefined);
  assert.equal(factorOf(undefined, 'ios'), undefined);
});
