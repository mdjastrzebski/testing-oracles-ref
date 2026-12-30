import assert from 'node:assert/strict';
import { test } from 'node:test';

import { genericRules } from '../src/layout/rules/generic.ts';
import { textFit } from '../src/layout/rules/text-fit.ts';
import { classifyElements, toScreen, WHOLE, type Element, type Screen } from '../src/layout/screen.ts';
import { appliesTo, specRules } from '../src/layout/spec-rules.ts';
import { loadSpecs } from '../src/layout/spec.ts';
import { loadSample, sampleNames } from '../src/samples.ts';
import { overlap, type Rect } from '../src/ui-tree/index.ts';
import { design, screenOf, SHOP, treeOf, type Shown } from './helpers.ts';

const specs = loadSpecs(`${SHOP}specs`, design);

/** Every finding on a screen, as `rule: elements`. Boxes may have changed, so it works out visibility again. */
function findings(screen: Screen) {
  classifyElements(screen);
  const rules = [...genericRules, textFit(design), ...specs.filter((spec) => appliesTo(spec, screen)).flatMap((spec) => specRules(spec, design))];
  return rules.flatMap((rule) => rule.check(screen).findings.map((f) => `${f.rule}: ${Object.keys(f.elements).join(', ')}`));
}

/** A clean screen with one element moved or resized, as a layout bug would. */
function broken(sample: string, id: string, change: (box: Rect) => Partial<Rect>) {
  const screen = screenOf(sample);
  const element = screen.elements.find((e) => e.id === id);
  assert.ok(element, `${sample} has no ${id}`);
  element.box = { ...element.box, ...change(element.box) };
  return findings(screen);
}

const includes = (found: string[], text: string) =>
  assert.ok(found.some((finding) => finding.includes(text)), `expected "${text}" in:\n${found.join('\n') || '(no findings)'}`);

for (const name of sampleNames()) {
  const sample = loadSample(name);
  test(`${name}: ${sample.bugs.length ? `finds ${sample.bugs.join(', ')}` : 'nothing is wrong'}`, () => {
    const found = findings(toScreen(sample.tree, sample.scrolledSinceFocus));
    if (sample.bugs.length) assert.notDeepEqual(found, []);
    else assert.deepEqual(found, []);
  });
}

test('generic: an element past the side of the screen', () => {
  includes(broken('cart-full-discount', 'cart-line-p13-remove', () => ({ x: 380 })), 'off-screen: cart-line-p13-remove');
});

test('generic: chips past the side of a sideways scroller are fine', () => {
  const screen = screenOf('catalog');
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

test('generic: the clear button iOS draws in a text field is not the app\'s to size, a small button of the app is', () => {
  const screen = screenOf('cart-full-keyboard');
  const field = screen.elements.find((e) => e.id === 'promo-input')!;
  const box = { x: field.box.x + 5, y: field.box.y + 5, width: 18, height: 18 };
  const clear: Element = { role: 'button', label: 'Clear text', box, focused: false, disabled: false, selected: false, checked: false, parent: field, seen: WHOLE };
  screen.elements.push(clear);
  const touch = () => findings(screen).filter((f) => f.startsWith('touch-target'));
  assert.deepEqual(touch(), []);
  clear.id = 'own-button';
  assert.equal(touch().length, 1);
  clear.id = undefined;
  clear.parent = field.parent;
  assert.equal(touch().length, 1);
});

test('generic: the keyboard over the field being typed in', () => {
  includes(broken('cart-full-keyboard', 'promo-input', () => ({ y: 560 })), 'under-keyboard: promo-input');
});

test('spec: amounts that are not aligned', () => {
  includes(broken('cart-full-discount', 'cart-shipping', (box) => ({ x: box.x - 40 })), 'cart/summary-column (align)');
});

const moved = (dx: number, dy: number) => (box: Rect) => ({ x: box.x + dx, y: box.y + dy });
for (const [what, sample, id, change, rule] of [
  ['uneven gaps in the summary', 'cart-full-discount', 'cart-shipping', moved(0, 4), 'cart/summary-column (gap)'],
  ['a checkout button that is off centre', 'cart-full-discount', 'cart-checkout', moved(6, 0), 'cart/checkout-is-centred (align)'],
  ['a promo button that is lower than its field', 'cart-full-keyboard', 'promo-apply', moved(0, 5), 'cart/promo-row (align)'],
  ['a Remove button that has slipped down', 'cart-full-discount', 'cart-line-p13-remove', moved(0, 5), 'cart/line-controls (align)'],
  ['a heart that is lower than the name', 'product-sold-out-end', 'wishlist-toggle', moved(0, 8), 'product/title-row (align)'],
  ['a quantity that is not level with its buttons', 'android-product-all-bugs', 'product-quantity-value', moved(0, 6), 'product-in-stock/stepper-row (align)'],
] as const) {
  test(`spec: ${what}`, () => {
    assert.ok(!findings(screenOf(sample)).some((finding) => finding.startsWith(rule)), 'the sample itself is right');
    includes(broken(sample, id, change), `${rule}: `);
  });
}

test('spec: uneven stepper buttons that are still big enough', () => {
  includes(broken('cart-full-discount', 'cart-line-p01-M-quantity-decrease', () => ({ width: 48 })), 'cart/stepper-buttons-match');
});

test('spec: the cart list running under the summary', () => {
  includes(broken('cart-large-text', 'cart-list', (box) => ({ height: box.height + 60 })), 'cart/summary-between-list-and-tabs (column): cart-list, cart-summary, $system.tab-bar');
});

test('spec: a missing amount is found, and the rule about it is not checked', () => {
  const screen = screenOf('cart-full-discount');
  screen.elements = screen.elements.filter((e) => e.id !== 'cart-shipping');
  assert.deepEqual(findings(screen), ['cart: $shipping: cart-shipping']);
  const rule = specs.flatMap((spec) => specRules(spec, design)).find((r) => r.name === 'cart/summary-column (align)')!;
  assert.deepEqual(rule.check(screen), { findings: [], notChecked: 'no cart-shipping' });
});

test('a field in focus without a keyboard on the screen is not checked', () => {
  const screen = screenOf('cart-full-keyboard');
  delete screen.keyboard;
  const rule = genericRules.find((r) => r.name === 'under-keyboard')!;
  assert.match(rule.check(screen).notChecked ?? '', /no keyboard/);
});

test('a field the test scrolled away from is not checked, covered or not', () => {
  const rule = genericRules.find((r) => r.name === 'under-keyboard')!;
  for (const name of ['checkout-scrolled-from-field', 'cart-full-keyboard']) {
    assert.match(rule.check(toScreen(loadSample(name).tree, true)).notChecked ?? '', /scrolled/);
  }
  // Runs saved before captures told about scrolls are checked as they were.
  const old = rule.check(screenOf('checkout-scrolled-from-field'));
  assert.deepEqual(old.findings.map((f) => Object.keys(f.elements)), [['checkout-expiry', '$keyboard']]);
});

test('android: controls past the side of the screen, cut or completely hidden', () => {
  const found = findings(screenOf('android-product-all-bugs'));
  includes(found, 'off-screen: size-44');
  includes(found, 'off-screen: size-45');
  assert.ok(!found.some((finding) => finding.includes('size-43')));
});

test('android: a control that starts exactly at the side of the screen is out of view', () => {
  assert.ok(broken('android-product-all-bugs', 'size-45', () => ({ x: screenOf('android-product-all-bugs').box.width, width: 0 })).includes('off-screen: size-45'));
});

test('android: chips past the side of a sideways scroller are fine', () => {
  const screen = screenOf('android-catalog');
  const chip = screen.elements.find((e) => e.id === 'category-accessories')!;
  assert.equal(Math.round(chip.box.x + chip.box.width), Math.round(screen.box.width), 'the sample should have a chip that is cut');
  assert.deepEqual(findings(screen), []);
});

test('android: a control that is partly scrolled away is not too small', () => {
  const screen = screenOf('android-cart');
  const button = screen.elements.find((e) => e.id === 'cart-line-p01-M-quantity-decrease')!;
  button.box = { ...button.box, height: 10 };
  const touch = (found: string[]) => found.filter((finding) => finding.startsWith('touch-target') || finding.includes('-size'));
  assert.notDeepEqual(touch(findings(screen)), []);
  // Partly scrolled away at the bottom of the list, so its height says nothing.
  const list = screen.elements.find((e) => e.id === 'cart-list')!;
  button.scroller = list;
  button.clippedEdges = ['bottom'];
  button.box = { ...button.box, y: list.box.y + list.box.height - 10 };
  assert.deepEqual(touch(findings(screen)), []);
});

test('a row with a missing element does not hide problems in the rows after it', () => {
  const screen = screenOf('cart-full-discount');
  const [first, ...others] = screen.elements.filter((e) => /^cart-line-.*-remove$/.test(e.id ?? ''));
  assert.ok(first && others.length, 'the sample should have several rows');
  screen.elements = screen.elements.filter((e) => e !== first);
  const last = others.at(-1)!;
  last.box = { ...last.box, x: 380 };
  includes(findings(screen), `cart/line-holds-content (inside): ${last.id}`);
});

test('generic: content that is too short to scroll out from under the header', () => {
  includes(findings(screenOf('addresses-under-header')), 'stuck-under-bar: address-a1, the header');
});

test('generic: a sticky bar over the end of the content', () => {
  includes(findings(screenOf('product-bar-covers-review')), 'stuck-under-bar: write-review, product-bar');
});

test('generic: content that passes under a bar while it scrolls is fine', () => {
  const screen = screenOf('product-sold-out-scrolling');
  const [review, bar] = ['write-review', 'product-bar'].map((id) => screen.elements.find((e) => e.id === id)!);
  assert.ok(overlap(review!.box, bar!.box) > 0 || review!.box.y > bar!.box.y, 'the sample should have content behind the bar');
  assert.deepEqual(findings(screen), []);
});

test('generic: amounts that line up on neither side', () => {
  includes(findings(screenOf('android-order-totals-misaligned')), 'ragged-values');
});

/** What the automatic checks find on a screen of its own, for layouts the shop does not have. */
function drawn(...shown: Shown[]) {
  const screen = toScreen(treeOf(shown), false);
  return genericRules.flatMap((rule) => rule.check(screen).findings.map((f) => `${f.rule}: ${Object.keys(f.elements).join(', ')}`));
}

test('generic: only amounts have to line up', () => {
  const rows = (...values: [string, string][]) =>
    drawn(...values.flatMap(([label, value], i): Shown[] => [['text', label, [16, 100 + i * 24, label.length * 8, 20]], ['text', value, [24 + label.length * 8, 100 + i * 24, value.length * 8, 20]]]));
  assert.deepEqual(rows(['Name:', 'Ann'], ['Email address:', 'ann@example.com'], ['City:', 'Berlin']), []);
  assert.deepEqual(rows(['Ordered', '30.12.2026'], ['Order number', '1042'], ['Items', '3']), []);
  assert.deepEqual(rows(['Departs', '12 MAR 2026'], ['Returns on', '3 APR 2026'], ['Gate', 'ABC B12']), []);
  assert.deepEqual(rows(['Subtotal', 'PLN 7'], ['Shipping cost', '120 EUR'], ['Sum', 'USD 1200']).length, 1);
  assert.deepEqual(rows(['Subtotal', '$120.00'], ['Shipping', 'Free'], ['Total amount', '$120.00']), ['ragged-values: text "Subtotal", text "Shipping", text "Total amount"']);
  assert.deepEqual(rows(['Zwischensumme', '1.234,50 zł'], ['Versand', 'PLN 7'], ['Summe', '1.241,50 zł']).length, 1);
  assert.deepEqual(rows(['Delsumma', '100 kr'], ['Frakt', '20 kr'], ['Att betala', '120 kr']).length, 1);
});

test('generic: a count on the corner of a button is a badge, other text over a button is not', () => {
  const cart = ['button', 'Cart', [300, 64, 44, 44], 0, 'cart'] as Shown;
  assert.deepEqual(drawn(cart, ['text', '3', [330, 60, 16, 16]]), []);
  assert.deepEqual(drawn(cart, ['text', '99+', [322, 60, 28, 16]]), []);
  assert.deepEqual(drawn(cart, ['text', '3', [314, 78, 16, 16]]), ['overlap: cart, text "3"'], 'in the middle it hides the icon');
  assert.deepEqual(drawn(cart, ['text', 'Sale', [330, 60, 16, 16]]), ['overlap: cart, text "Sale"']);
});

test('generic: a button below a screen that does not scroll', () => {
  const page: Shown = ['group', '', [0, 0, 402, 960]];
  assert.deepEqual(drawn(page, ['button', 'Pay', [16, 850, 370, 48], 1, 'pay']), ['off-screen: pay']);
  assert.deepEqual(drawn(page, ['button', 'Pay', [16, 900, 370, 48], 1, 'pay']), ['off-screen: pay']);
  assert.deepEqual(drawn(page, ['button', 'Pay', [16, 900, 370, 48], 0, 'pay']), ['off-screen: pay'], 'iOS lists it next to the page');
  assert.deepEqual(drawn(['header', '', [0, 62, 402, 54]], ['group', '', [0, 116, 402, 850]], ['button', 'Pay', [16, 900, 370, 48], 2, 'pay']), ['off-screen: pay'], 'a page below its header');
  assert.deepEqual(drawn(['button', 'Pay', [16, 850, 370, 48], 0, 'pay']), ['off-screen: pay'], 'cut, in no view');
  assert.deepEqual(drawn(['scroll-area', '', [0, 100, 402, 774]], ['button', 'Pay', [16, 900, 370, 48], 1, 'pay']), [], 'scrolling brings it in view');
  assert.deepEqual(drawn(['group', '', [0, 840, 402, 60]], ['button', 'Pay', [16, 845, 370, 48], 1, 'pay']), ['off-screen: pay'], 'a row that is cut');
});

test('generic: what waits below the screen to slide in', () => {
  const toast: Shown = ['text', 'Saved to your list', [16, 894, 370, 17]];
  assert.deepEqual(drawn(['group', '', [0, 874, 402, 300]], ['button', 'Close', [16, 900, 370, 48], 1, 'close']), []);
  assert.deepEqual(drawn(['group', '', [0, 0, 402, 874]], toast), [], 'iOS leaves out its view');
  assert.deepEqual(drawn(toast, ['group', '', [16, 894, 370, 48], 0, 'toast']), [], 'iOS lists its view next to it');
});

test('generic: a sheet that is partly open', () => {
  const pay = (y: number, parent: number): Shown => ['button', 'Pay', [16, y, 370, 48], parent, 'pay'];
  for (const y of [850, 900]) {
    assert.deepEqual(drawn(['group', '', [0, 600, 402, 600]], pay(y, 1)), []);
    assert.deepEqual(drawn(['group', '', [0, 131, 402, 874]], pay(y, 1)), [], 'most of the way');
    assert.deepEqual(drawn(['group', '', [0, 600, 402, 600], 0, 'sheet'], pay(y, 0)), [], 'iOS lists its content next to it');
  }
});

test('generic: a floating button over the last row', () => {
  const list = (end: number, float: number[]): Shown[] => [
    ['group', '', [0, 0, 402, 874]],
    ['scroll-area', '', [0, 100, 402, 774], 1, 'list'],
    ['group', '', [0, -400, 402, end + 400], 2],
    ['button', 'Delete', [300, 810, 86, 48], 3, 'delete'],
    ['button', '+', float, 1, 'add'],
  ];
  assert.deepEqual(drawn(...list(874, [320, 800, 56, 56])), ['stuck-under-bar: delete, add']);
  assert.deepEqual(drawn(...list(1200, [320, 800, 56, 56])), [], 'there is more to scroll to');
  assert.deepEqual(drawn(...list(874, [346, 800, 56, 56])), [], 'the middle of the button is free');
  // A button higher up: scrolling back moves the row down, out from under it, when there is room below and content above.
  const higher = (top: number, row: number): Shown[] => [
    ['group', '', [0, 0, 402, 874]],
    ['scroll-area', '', [0, 100, 402, 774], 1, 'list'],
    ['group', '', [0, top, 402, 874 - top], 2],
    ['button', 'Delete', [300, row, 86, 48], 3, 'delete'],
    ['button', '+', [320, 600, 56, 56], 1, 'add'],
  ];
  assert.deepEqual(drawn(...higher(-400, 605)), []);
  assert.deepEqual(drawn(...higher(90, 605)), ['stuck-under-bar: delete, add'], 'it can only scroll back by 10');
  // The same button in a sheet over the page.
  assert.deepEqual(drawn(...list(874, [0, 0, 0, 0]), ['group', '', [0, 400, 402, 474]], ['group', '', [0, 400, 402, 474], 6], ['group', '', [0, 400, 402, 474], 7], ['button', 'OK', [320, 800, 56, 56], 8, 'ok']), []);
});

test('generic: a button of a dialog or a menu over the list is no floating button', () => {
  const over = (...nodes: Shown[]) =>
    drawn(
      ['group', '', [0, 0, 402, 874]],
      ['scroll-area', '', [0, 100, 402, 774], 1, 'list'],
      ['group', '', [0, 100, 402, 774], 2],
      ['button', 'Delete', [150, 400, 100, 48], 3, 'delete'],
      ...nodes,
    ).filter((finding) => finding.startsWith('stuck-under-bar'));
  const ok = (parent: number, box = [60, 390, 282, 60]): Shown => ['button', 'OK', box, parent, 'ok'];
  for (const view of [[40, 300, 322, 300], [0, 0, 402, 874]]) {
    assert.deepEqual(over(['group', '', view, 1, 'dialog'], ok(5)), []);
    assert.deepEqual(over(['group', '', view, 1, 'dialog'], ok(1)), [], 'iOS lists its content next to it');
  }
  assert.deepEqual(over(['button', 'Close', [0, 0, 402, 874], 1, 'backdrop']), []);
  const add = (parent: number): Shown => ['button', '+', [180, 396, 56, 56], parent, 'add'];
  const wrapper: Shown = ['group', '', [168, 384, 80, 80], 1];
  assert.deepEqual(over(add(1)), ['stuck-under-bar: delete, add']);
  assert.deepEqual(over(wrapper, add(5)), ['stuck-under-bar: delete, add'], 'in a wrapper that fits closely');
  assert.deepEqual(over(wrapper, add(1)), ['stuck-under-bar: delete, add'], 'iOS lists it next to the wrapper');
});

test('generic: a title and the title of the sheet over it are on two screens', () => {
  const screen = screenOf('product-sold-out-end');
  const bar = screen.elements.find((e) => e.role === 'header')!;
  const title = screen.elements.find((e) => e.parent === bar && e.role === 'text')!;
  const add = (parent: Element, role: Element['role'], box: Rect): Element => {
    const element: Element = { role, label: 'Sheet', box, focused: false, disabled: false, selected: false, checked: false, parent, seen: WHOLE };
    screen.elements.push(element);
    return element;
  };
  const sheet = add(bar.parent!, 'header', { ...bar.box, y: bar.box.y + 16 });
  add(sheet, 'text', { ...title.box, y: title.box.y + 10 });
  const overlaps = () => findings(screen).filter((finding) => finding.startsWith('overlap'));
  assert.deepEqual(overlaps(), []);
  add(bar, 'text', { ...title.box, y: title.box.y + 10 });
  assert.notDeepEqual(overlaps(), []);
});

test('generic: summary rows cut off at a large text size, on Android', () => {
  // The rows are 22 dp. Captions need 23 at this size, which the other rows pass within the tolerance.
  includes(findings(screenOf('android-cart-large-text-clipped')), 'text-fit: cart-total');
});

test('generic: summary rows cut off at a large text size, on iOS, with the saved text size', () => {
  // The bug's rows are 22 pt high, and iOS reports the texts cut to that.
  const clipped = (textScale?: number) => {
    const { tree } = loadSample('cart-large-text');
    const screen = toScreen(textScale ? { ...tree, textScale } : tree, false);
    for (const element of screen.elements) if (element.role === 'text' && element.box.y > 580 && element.box.y < 720) element.box = { ...element.box, height: 22 };
    return findings(screen).filter((finding) => finding.startsWith('text-fit'));
  };
  includes(clipped(1.786), 'text-fit: cart-subtotal');
  // Without it, the six cut rows outvote the rest, and their height passes for another text size.
  assert.deepEqual(clipped(), []);
});

test('generic: a text that is wider than its box', () => {
  includes(broken('cart-full-discount', 'cart-total', () => ({ width: 30 })), 'text-fit: cart-total');
});

test('generic: the same at a large text size', () => {
  includes(broken('cart-large-text', 'cart-total', () => ({ width: 60 })), 'text-fit: cart-total');
});

test('spec: a product name cut by the box around it', () => {
  includes(findings(screenOf('catalog-names-clipped')), 'catalog/name-fits-its-box');
});

test('spec: a stretched photo', () => {
  includes(findings(screenOf('android-product-all-bugs')), 'product/photo-is-square (aspect-ratio): product-image');
  includes(broken('product-sold-out-end', 'product-image', (box) => ({ height: box.height / 1.5 })), 'product/photo-is-square');
});
