import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Rect } from '../src/capture/format.ts';
import { colorsIn, contrast, parseHex, schemeOf, withoutEdges, type Color, type Pixels } from '../src/colors.ts';
import { loadDesign } from '../src/design.ts';
import { readable } from '../src/rules/contrast.ts';
import { loadSample } from '../src/sample.ts';
import { bottom, right, toScreen } from '../src/screen.ts';
import { parseSpec, specRules } from '../src/spec.ts';

const design = await loadDesign(new URL('../design.yaml', import.meta.url).pathname);
const { light, dark } = design.colors as { light: Record<string, Color>; dark: Record<string, Color> };

/** A screenshot of plain text in one colour on another, with the edges of its letters blended. `at` paints one element its own way. */
function painted(background: Color, text: Color, at?: { box: Rect; background: Color; text: Color }): Pixels {
  return {
    count: (box) => {
      const colors = at && JSON.stringify(at.box) === JSON.stringify(box) ? at : { background, text };
      return [[colors.background, 800], [colors.text, 100], [0x777777, 40], [0x999999, 30]];
    },
  };
}

test('contrast is what WCAG says', () => {
  assert.equal(contrast(0x000000, 0xffffff).toFixed(1), '21.0');
  assert.equal(contrast(parseHex('#777777'), 0xffffff).toFixed(2), '4.48');
});

test('a photo has no background to compare with', () => {
  const photo: Pixels = { count: () => [[1, 100], [2, 90], [3, 80], [4, 70]] };
  assert.equal(colorsIn(photo, { x: 0, y: 0, width: 1, height: 1 }), undefined);
});

test('tells light from dark mode by the colours that fill the screen', () => {
  const box = { x: 0, y: 0, width: 1, height: 1 };
  assert.equal(schemeOf(painted(light.background!, light.text!), box, design.colors), 'light');
  assert.equal(schemeOf(painted(dark.background!, dark.text!), box, design.colors), 'dark');
});

/** The cart in dark mode, with the total painted in a colour of its own. */
function darkCart(total: Color) {
  const screen = toScreen(loadSample('cart-full-discount').snapshot);
  const { box } = screen.elements.find((e) => e.id === 'cart-total')!;
  screen.pixels = painted(dark.surface!, dark.text!, { box, background: dark.surface!, text: total });
  return screen;
}

test('contrast: dark text in dark mode', () => {
  assert.deepEqual(readable.check(darkCart(dark.text!)), { findings: [] });
  const { findings } = readable.check(darkCart(light.text!));
  assert.deepEqual(findings.map((finding) => Object.keys(finding.elements)), [['cart-total']]);
});

test('contrast: text scrolled behind the status bar, above the header, is not read', () => {
  const screen = toScreen(loadSample('checkout-scrolled-from-field').snapshot);
  const label = screen.elements.find((e) => e.kind === 'text' && e.label === 'Street and number')!;
  const faint = () => {
    screen.pixels = painted(light.surface!, light.text!, { box: label.box, background: light.surface!, text: 0xfeffff });
    return readable.check(screen).findings.flatMap((finding) => Object.keys(finding.elements));
  };
  label.box = { ...label.box, y: bottom(screen.header!) + 10 };
  assert.deepEqual(faint(), ['text "Street and number"'], 'below the header it is in view');
  label.box = { ...label.box, y: screen.header!.y - label.box.height - 5 };
  assert.deepEqual(faint(), []);
});

test('contrast: text that sticks out of its card is not read, as the page behind it shows', () => {
  const screen = toScreen(loadSample('android-cart').snapshot);
  const price = screen.elements.find((e) => /^cart-line-.*-price$/.test(e.id ?? ''))!;
  const card = screen.elements.find((e) => e.id === price.id!.replace(/-price$/, ''))!;
  const faint = () => {
    screen.pixels = painted(light.surface!, light.text!, { box: price.box, background: light.surface!, text: light.background! });
    return readable.check(screen).findings.flatMap((finding) => Object.keys(finding.elements));
  };
  assert.deepEqual(faint(), [price.id], 'in its card it is read');
  price.box = { ...price.box, width: right(screen.box) - price.box.x };
  assert.ok(right(price.box) > right(card.box));
  assert.deepEqual(faint(), []);
});

test('spec: a colour by its name in the design, in the scheme of the screen', () => {
  const [rule] = specRules(parseSpec('screen: s\nwhen: w\nrules:\n  - text-color: [cart-total]\n    is: text\n', 's.layout.yaml'), design);
  assert.deepEqual(rule!.check(darkCart(dark.text!)), { findings: [] });
  assert.match(rule!.check(darkCart(dark.danger!)).findings[0]!.message, /the text of cart-total is #FF6B6B, expected text, #F2F2F5/);
});

test('colours without a screenshot are not checked', () => {
  assert.equal(readable.check(toScreen(loadSample('cart-full-discount').snapshot)).notChecked, 'the capture has no screenshot');
});

test('refuses a colour the design does not have', () => {
  const spec = parseSpec('screen: s\nwhen: w\nrules:\n  - background: [a]\n    is: pink\n', 's.layout.yaml');
  assert.throws(() => specRules(spec, design), /has no colour "pink"/);
});

test('spec: a colour for each state of a control', () => {
  const [rule] = specRules(parseSpec('screen: s\nwhen: w\nrules:\n  - background: [cart-checkout]\n    is: { default: surface, selected: primary }\n', 's.layout.yaml'), design);
  const messages = (background: Color, state: { selected?: boolean; disabled?: boolean }) => {
    const screen = darkCart(dark.text!);
    const button = screen.elements.find((e) => e.id === 'cart-checkout')!;
    Object.assign(button, state);
    screen.pixels = painted(dark.background!, dark.text!, { box: withoutEdges(button.box), background, text: dark.text! });
    return rule!.check(screen).findings.map(({ message }) => message);
  };
  assert.deepEqual(messages(dark.surface!, {}), []);
  assert.deepEqual(messages(dark.primary!, { selected: true }), []);
  assert.deepEqual(messages(dark.surface!, { selected: true }), ['the background of cart-checkout (selected) is #1A1A1F, expected primary, #6E95FF']);
  assert.deepEqual(messages(dark.danger!, { selected: true, disabled: true }), [], 'faded colours are not checked');
});

test('refuses a state that does not exist', () => {
  const spec = (is: string) => () => parseSpec(`screen: s\nwhen: w\nrules:\n  - background: [a]\n    is: ${is}\n`, 's.layout.yaml');
  assert.throws(spec('{ default: text, hovered: text }'), /does not know the state "hovered"/);
  assert.throws(spec('{ selected: text }'), /needs a "default" colour/);
});

/** A screen with one element painted in colours of its own, and the ids that `contrast` reports. */
function unreadable(sample: string, id: string, text: Color, background: Color, state: { focused?: boolean } = {}) {
  const screen = toScreen(loadSample(sample).snapshot);
  const element = screen.elements.find((e) => e.id === id)!;
  Object.assign(element, state);
  screen.pixels = painted(light.surface!, light.text!, { box: withoutEdges(element.box), background, text });
  return readable.check(screen).findings.flatMap((finding) => Object.keys(finding.elements));
}

test('contrast: the hint of a field', () => {
  const hint = parseHex('#C7C7CC');
  assert.deepEqual(unreadable('catalog', 'catalog-search', hint, light.surface!), ['catalog-search']);
  assert.deepEqual(unreadable('catalog', 'catalog-search', hint, light.surface!, { focused: true }), [], 'the cursor has a colour too');
});

test('contrast: the label of a button that iOS does not list, held to the limit for icons', () => {
  assert.deepEqual(unreadable('cart-full-discount', 'cart-checkout', parseHex('#8FB0FF'), light.primary!), ['cart-checkout']);
  assert.deepEqual(unreadable('cart-full-discount', 'cart-checkout', light.badge!, light.background!), []);
});

test('spec: the background of a bar is not the colour of the button on it', () => {
  const [rule] = specRules(parseSpec('screen: s\nwhen: w\nrules:\n  - background: [cart-summary]\n    is: surface\n', 's.layout.yaml'), design);
  const messages = (bar: Color) => {
    const screen = darkCart(dark.text!);
    const button = screen.elements.find((e) => e.id === 'cart-checkout')!.box;
    const isButton = (box: Rect) => JSON.stringify(box) === JSON.stringify(button);
    screen.pixels = {
      count: (box, except = []) =>
        box === screen.box ? [[dark.background!, 1000]] : [...(except.some(isButton) ? [] : [[dark.primary!, 900] as [Color, number]]), [bar, 500]],
    };
    return rule!.check(screen).findings.map(({ message }) => message);
  };
  assert.deepEqual(messages(dark.surface!), []);
  assert.deepEqual(messages(light.surface!), ['the background of cart-summary is #FFFFFF, expected surface, #1A1A1F']);
});
