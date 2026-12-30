import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Rect } from '../src/capture/format.ts';
import { colorsIn, contrast, parseHex, schemeOf, withoutEdges, type Color, type Pixels } from '../src/colors.ts';
import { loadDesign } from '../src/design.ts';
import { readable } from '../src/rules/contrast.ts';
import { loadSample } from '../src/sample.ts';
import { classifyElements, bottom, right, toScreen } from '../src/screen.ts';
import { specRules } from '../src/spec-rules.ts';
import { scaled } from '../src/text-size.ts';
import { widthOf } from '../src/text.ts';
import { parseSpec } from '../src/spec.ts';

const design = await loadDesign(new URL('../design.yaml', import.meta.url).pathname);
const { light, dark } = design.colors as { light: Record<string, Color>; dark: Record<string, Color> };

/** The check of a spec with one rule about one element. */
const colorRule = (testId: string, asks: string) =>
  specRules(parseSpec(`version: 0\nname: s\nprecondition: { visible: $x }\nelements:\n  $x: { test-id: "${testId}" }\nrules:\n  r: { expect: $x, ${asks} }\n`, 's.layout.yaml', design), design).find(
    ({ name }) => name.startsWith('s/r '),
  )!;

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
  assert.deepEqual(readable(design).check(darkCart(dark.text!)), { findings: [] });
  const { findings } = readable(design).check(darkCart(light.text!));
  assert.deepEqual(findings.map((finding) => Object.keys(finding.elements)), [['cart-total']]);
});

test('contrast: text scrolled behind the status bar, above the header, is not read', () => {
  const screen = toScreen(loadSample('checkout-scrolled-from-field').snapshot);
  const label = screen.elements.find((e) => e.kind === 'text' && e.label === 'Street and number')!;
  const faint = () => {
    screen.pixels = painted(light.surface!, light.text!, { box: label.box, background: light.surface!, text: 0xfeffff });
    classifyElements(screen);
    return readable(design).check(screen).findings.flatMap((finding) => Object.keys(finding.elements));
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
    classifyElements(screen);
    return readable(design).check(screen).findings.flatMap((finding) => Object.keys(finding.elements));
  };
  assert.deepEqual(faint(), [price.id], 'in its card it is read');
  price.box = { ...price.box, width: right(screen.box) - price.box.x };
  assert.ok(right(price.box) > right(card.box));
  assert.deepEqual(faint(), []);
});

test('spec: a colour by its name in the design, in the scheme of the screen', () => {
  const rule = colorRule('cart-total', 'text-color: color.text');
  assert.deepEqual(rule.check(darkCart(dark.text!)), { findings: [] });
  assert.match(rule.check(darkCart(dark.danger!)).findings[0]!.message, /the text of cart-total is #FF6B6B, expected text, #F2F2F5/);
});

test('colours without a screenshot are not checked', () => {
  assert.equal(readable(design).check(toScreen(loadSample('cart-full-discount').snapshot)).notChecked, 'the capture has no screenshot');
});

test('spec: a colour for each state of a control', () => {
  const rule = colorRule('cart-checkout', 'background: { default: color.surface, selected: color.primary }');
  const messages = (background: Color, state: { selected?: boolean; disabled?: boolean }) => {
    const screen = darkCart(dark.text!);
    const button = screen.elements.find((e) => e.id === 'cart-checkout')!;
    Object.assign(button, state);
    screen.pixels = painted(dark.background!, dark.text!, { box: withoutEdges(button.box), background, text: dark.text! });
    return rule.check(screen).findings.map(({ message }) => message);
  };
  assert.deepEqual(messages(dark.surface!, {}), []);
  assert.deepEqual(messages(dark.primary!, { selected: true }), []);
  assert.deepEqual(messages(dark.surface!, { selected: true }), ['the background of cart-checkout (selected) is #1A1A1F, expected primary, #6E95FF']);
  assert.deepEqual(messages(dark.danger!, { selected: true, disabled: true }), [], 'faded colours are not checked');
});

/** A screen with one element painted in colours of its own, and the ids that `contrast` reports. */
function unreadable(sample: string, id: string, text: Color, background: Color, state: { focused?: boolean } = {}) {
  const screen = toScreen(loadSample(sample).snapshot);
  const element = screen.elements.find((e) => e.id === id)!;
  Object.assign(element, state);
  screen.pixels = painted(light.surface!, light.text!, { box: withoutEdges(element.box), background, text });
  return readable(design).check(screen).findings.flatMap((finding) => Object.keys(finding.elements));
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

test('contrast: large text may have less, but only in a box of just its size', () => {
  // 3.5:1, between the two limits.
  const gray = parseHex('#8A8A8A');
  const [body, title, display] = ['body', 'title', 'display'].map((name) => design.styles.ios.find((style) => style.name === name)!);
  const least = (height: number, style = title!, wider = 0, label = 'Save', textFactor = 1) => {
    const screen = toScreen(loadSample('product-sold-out-end').snapshot);
    const element = screen.elements.find((e) => e.id === 'product-name')!;
    element.label = label;
    element.box = { ...element.box, y: 300, width: widthOf(label, style)! + wider, height };
    classifyElements(screen);
    // Alone on the screen, so that nothing lies over it.
    screen.elements = screen.elements.filter((e) => e === element);
    screen.textFactor = textFactor;
    element.seen = { state: 'whole', trusted: element.seen.trusted };
    screen.pixels = painted(light.surface!, gray);
    return readable(design).check(screen).findings[0]?.data.min;
  };
  assert.equal(least(26), undefined, 'a line of the 20 pt bold title');
  assert.equal(least(32, display), undefined, 'a line of the 26 pt display, too short to be two lines of caption');
  assert.equal(least(32, display, 40), 4.5, 'but not when stretched wider than its text');
  assert.equal(least(20, body), 4.5, 'a line of body text');
  assert.equal(least(80), 4.5, 'no title has this height, but four lines of body text do');
  assert.equal(least(26, body), 4.5, 'body text with 3 pt of padding above and below');
  assert.equal(least(26, body, 40), 4.5, 'and stretched wider than its text');
  assert.equal(least(26, title, 40), 4.5, 'so a stretched title cannot be told from it');
  assert.equal(least(52, title, 0, 'Save all of these for later'), 4.5, 'nor a wrapped one');
  const enlarged = (style: typeof body, factor: number) => least(style!.lineHeight * factor, scaled(style!, 'ios', factor), 0, 'Save', factor);
  assert.equal(enlarged(body, 1.786), 4.5, 'body text that the phone enlarges to 26.8 pt is not large');
  assert.equal(enlarged(title, 1.786), undefined, 'a title still is');
});

test('spec: the background of a bar is not the colour of the button on it', () => {
  const rule = colorRule('cart-summary', 'background: color.surface');
  const messages = (bar: Color) => {
    const screen = darkCart(dark.text!);
    const button = screen.elements.find((e) => e.id === 'cart-checkout')!.box;
    const isButton = (box: Rect) => JSON.stringify(box) === JSON.stringify(button);
    screen.pixels = {
      count: (box, except = []) =>
        box === screen.box ? [[dark.background!, 1000]] : [...(except.some(isButton) ? [] : [[dark.primary!, 900] as [Color, number]]), [bar, 500]],
    };
    return rule.check(screen).findings.map(({ message }) => message);
  };
  assert.deepEqual(messages(dark.surface!), []);
  assert.deepEqual(messages(light.surface!), ['the background of cart-summary is #FFFFFF, expected surface, #1A1A1F']);
});

test('differs-by-state: a selected chip must look different from the others, in any colours', () => {
  const screen = toScreen(loadSample('catalog').snapshot);
  const chips = screen.elements.filter((e) => e.id?.startsWith('category-') && e.seen.state === 'whole');
  const selected = chips.find((chip) => chip.selected)!;
  assert.ok(selected && chips.length > 2, 'the sample has a selected chip and others in view');
  const rule = specRules(
    parseSpec('version: 0\nname: s\nprecondition: { visible: $list }\nelements:\n  $list: { test-id: "catalog-list", scrolls: true }\n  $chip: { test-id: "category-{key}" }\nrules:\n  r: { expect: $chip, background: { differs-by-state: [default, selected] } }\n', 's.layout.yaml', design),
    design,
  ).find(({ name }) => name === 's/r (background)')!;
  const paint = (selectedColor: Color) => {
    screen.pixels = { count: (box) => [[JSON.stringify(box) === JSON.stringify(withoutEdges(selected.box)) ? selectedColor : light.surface!, 800], [light.text!, 100]] };
    return rule.check(screen);
  };
  assert.deepEqual(paint(light.primary!), { findings: [] });
  assert.deepEqual(paint(0x8a2be2), { findings: [] }, 'another colour is fine');
  const { findings } = paint(light.surface!);
  assert.equal(findings.length, 1);
  assert.deepEqual(findings[0]!.data.states, ['selected', 'default']);
});

test('differs-by-state needs two different states', () => {
  const asks = (value: string) => () => colorRule('x', `background: { differs-by-state: ${value} }`);
  assert.throws(asks('[default]'), /needs two of/);
  assert.throws(asks('[default, default]'), /needs two of/);
  assert.throws(asks('[default, hovered]'), /needs two of/);
});
