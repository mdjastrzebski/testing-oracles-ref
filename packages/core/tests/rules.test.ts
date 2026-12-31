import assert from 'node:assert/strict';
import { test } from 'node:test';

import { genericRules } from '../src/layout/rules/generic.ts';
import { possibleStyles, textFit } from '../src/layout/rules/text-fit.ts';
import { classifyElements, toScreen, WHOLE, type Element, type Screen } from '../src/layout/screen.ts';
import { appliesTo, specRules } from '../src/layout/spec-rules.ts';
import { loadSpecs } from '../src/layout/spec.ts';
import type { Rect, UiNode, UiRole, UiTree } from '../src/ui-tree/index.ts';
import { design, screenOf, SHOP, treeOf, type Shown } from './helpers.ts';
import { cart, catalog, product, SCREENS } from './screens.ts';

const specs = loadSpecs(`${SHOP}specs`, design);

/** Every finding on a screen, as `rule: elements`. Boxes may have changed, so it works out visibility again. */
function findings(screen: Screen) {
  classifyElements(screen);
  const rules = [...genericRules, textFit(design), ...specs.filter((spec) => appliesTo(spec, screen)).flatMap((spec) => specRules(spec, design))];
  return rules.flatMap((rule) => rule.check(screen).findings.map((f) => `${f.rule}: ${Object.keys(f.elements).join(', ')}`));
}

/** A clean screen with one element moved or resized, as a layout bug would. */
function broken(tree: UiTree, id: string, change: (box: Rect) => Partial<Rect>) {
  const screen = screenOf(tree);
  const element = screen.elements.find((e) => e.id === id);
  assert.ok(element, `the screen has no ${id}`);
  element.box = { ...element.box, ...change(element.box) };
  return findings(screen);
}

/** What the automatic checks find on a screen of its own, for layouts the shop does not have. */
function drawn(...shown: Shown[]) {
  const screen = toScreen(treeOf(shown), false);
  return genericRules.flatMap((rule) => rule.check(screen).findings.map((f) => `${f.rule}: ${Object.keys(f.elements).join(', ')}`));
}

const includes = (found: string[], text: string) =>
  assert.ok(found.some((finding) => finding.includes(text)), `expected "${text}" in:\n${found.join('\n') || '(no findings)'}`);

for (const [name, tree] of Object.entries(SCREENS)) test(`${name}: nothing is wrong`, () => assert.deepEqual(findings(screenOf(tree())), []));

test('generic: an element past the side of the screen', () => {
  includes(broken(cart(), 'cart-line-p13-remove', () => ({ x: 380 })), 'off-screen: cart-line-p13-remove');
});

test('generic: chips past the side of a sideways scroller are fine', () => {
  const screen = screenOf(catalog());
  const chip = screen.elements.find((e) => e.id === 'category-accessories')!;
  assert.ok(chip.box.x + chip.box.width > screen.box.width, 'the screen should have a chip that runs off it');
  assert.deepEqual(findings(screen), []);
});

test('generic: text over text', () => {
  includes(broken(cart(), 'cart-line-p13-price', (box) => ({ y: box.y - 12 })), 'overlap: cart-line-p13-name, cart-line-p13-price');
});

test('generic: a tiny button', () => {
  includes(broken(cart(), 'cart-line-p13-quantity-decrease', () => ({ width: 20, height: 20 })), 'touch-target: cart-line-p13-quantity-decrease');
});

test('generic: the clear button iOS draws in a text field is not the app\'s to size, a small button of the app is', () => {
  const screen = screenOf(cart({ typing: true }));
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
  includes(broken(cart({ typing: true }), 'promo-input', () => ({ y: 560 })), 'under-keyboard: promo-input');
});

test('spec: amounts that are not aligned', () => {
  includes(broken(cart(), 'cart-shipping', (box) => ({ x: box.x - 40 })), 'cart/summary-column (align)');
});

const moved = (dx: number, dy: number) => (box: Rect) => ({ x: box.x + dx, y: box.y + dy });
for (const [what, tree, id, change, rule] of [
  ['uneven gaps in the summary', cart(), 'cart-shipping', moved(0, 4), 'cart/summary-column (gap)'],
  ['a checkout button that is off centre', cart(), 'cart-checkout', moved(6, 0), 'cart/checkout-is-centred (align)'],
  ['a promo button that is lower than its field', cart({ typing: true }), 'promo-apply', moved(0, 5), 'cart/promo-row (align)'],
  ['a Remove button that has slipped down', cart(), 'cart-line-p13-remove', moved(0, 5), 'cart/line-controls (align)'],
  ['a heart that is lower than the name', product('sold-out'), 'wishlist-toggle', moved(0, 8), 'product/title-row (align)'],
  ['a quantity that is not level with its buttons', product('in-stock'), 'product-quantity-value', moved(0, 6), 'product-in-stock/stepper-row (align)'],
] as const) {
  test(`spec: ${what}`, () => {
    assert.ok(!findings(screenOf(tree)).some((finding) => finding.startsWith(rule)), 'the screen itself is right');
    includes(broken(tree, id, change), `${rule}: `);
  });
}

test('spec: uneven stepper buttons that are still big enough', () => {
  includes(broken(cart(), 'cart-line-p01-quantity-decrease', () => ({ width: 48 })), 'cart/stepper-buttons-match');
});

test('spec: the cart list running under the summary', () => {
  includes(broken(cart(), 'cart-list', (box) => ({ height: box.height + 60 })), 'cart/summary-between-list-and-tabs (column): cart-list, cart-summary, $system.tab-bar');
});

test('spec: a missing amount is found, and the rule about it is not checked', () => {
  const screen = screenOf(cart());
  screen.elements = screen.elements.filter((e) => e.id !== 'cart-shipping');
  assert.deepEqual(findings(screen), ['cart: $shipping: cart-shipping']);
  const rule = specs.flatMap((spec) => specRules(spec, design)).find((r) => r.name === 'cart/summary-column (align)')!;
  assert.deepEqual(rule.check(screen), { findings: [], notChecked: 'no cart-shipping' });
});

test('a field in focus without a keyboard on the screen is not checked', () => {
  const screen = screenOf(cart({ typing: true }));
  delete screen.keyboard;
  const rule = genericRules.find((r) => r.name === 'under-keyboard')!;
  assert.match(rule.check(screen).notChecked ?? '', /no keyboard/);
});

test('a field the test scrolled away from is not checked, covered or not', () => {
  const rule = genericRules.find((r) => r.name === 'under-keyboard')!;
  const under = (y: number, scrolled?: boolean) =>
    rule.check(toScreen(treeOf([['scroll-area', '', [0, 100, 402, 1200]], ['text-field', 'CVC', [16, y, 370, 44], 1, 'cvc', { state: { focused: true } }]], { keyboard: { x: 0, y: 546, width: 402, height: 328 } }), scrolled));
  for (const y of [300, 600]) assert.match(under(y, true).notChecked ?? '', /scrolled/);
  assert.deepEqual(under(600, false).findings.map((f) => Object.keys(f.elements)), [['cvc', '$keyboard']]);
});

/** On Android, a box stops at the side of the screen, and one that is completely past it has no width. */
const sizes: Shown[] = [
  ['button', '43', [310, 300, 48, 36], 0, 'size-43'],
  ['button', '44', [366, 300, 36, 36], 0, 'size-44', { clippedEdges: ['right'] }],
  ['button', '45', [422, 300, 0, 36], 0, 'size-45', { clippedEdges: ['right'] }],
];

test('android: controls past the side of the screen, cut or completely hidden', () => {
  assert.deepEqual(drawn(...sizes), ['off-screen: size-44', 'off-screen: size-45']);
});

test('controls past the left side of the screen, cut or completely hidden', () => {
  assert.deepEqual(drawn(
    ['button', '43', [44, 300, 48, 36], 0, 'size-43'],
    ['button', '44', [0, 300, 36, 36], 0, 'size-44', { clippedEdges: ['left'] }],
    ['button', '45', [-20, 300, 0, 36], 0, 'size-45', { clippedEdges: ['left'] }],
  ), ['off-screen: size-44', 'off-screen: size-45']);
});

test('the tab bar of the page says nothing about a dialog over it', () => {
  const found = (...shown: Shown[]) => findings(screenOf(treeOf(shown)));
  const dialog = (bar: UiRole): Shown[] => [[bar, '', [0, 791, 402, 83]], ['window', '', [0, 300, 402, 574]], ['scroll-area', '', [0, 300, 402, 574], 2], ['text', 'A long text that does not fit', [16, 820, 60, 20], 3, 'note']];
  assert.deepEqual(found(...dialog('group')), ['text-fit: note']);
  assert.deepEqual(found(...dialog('tab-bar')), ['text-fit: note']);
  assert.deepEqual(found(['tab-bar', '', [0, 791, 402, 83]], ['scroll-area', '', [0, 300, 402, 574]], ['text', 'A long text that does not fit', [16, 820, 60, 20], 2, 'note']), [], 'covered in the page itself');
});

test('overlap takes the word of the source on whether a dialog covers the page', () => {
  const overlaps = (more: Partial<UiNode>) => drawn(['button', 'Pay', [16, 400, 370, 48], 0, 'pay', more], ['window', '', [0, 300, 402, 300]], ['button', 'OK', [16, 400, 370, 48], 2, 'ok']);
  assert.deepEqual(overlaps({ coveredBy: ['ok'] }), []);
  assert.deepEqual(overlaps({ coveredBy: [] }), [], 'nor is there one when nothing lies on the page');
  assert.deepEqual(overlaps({}), ['overlap: pay, ok'], 'when the source does not know');
  assert.deepEqual(drawn(['button', 'Pay', [16, 400, 370, 48], 0, 'pay', { coveredBy: ['ok'] }], ['button', 'OK', [16, 400, 370, 48], 0, 'ok']), ['overlap: pay, ok'], 'on the page itself it is a bug');
});

test('a dialog at the bottom is no bar of the list behind it', () => {
  const list: Shown[] = [['scroll-area', '', [0, 100, 402, 774], 0, 'list'], ['group', '', [0, 100, 402, 774], 1], ['text', 'Last row', [16, 830, 370, 20], 2, 'last']];
  assert.deepEqual(drawn(...list, ['window', '', [0, 600, 402, 274], 0, 'dialog']), []);
  assert.deepEqual(drawn(...list, ['group', '', [0, 600, 402, 274], 0, 'bar']), ['stuck-under-bar: last, bar']);
});

test('a bar covers no content that the source says is clear', () => {
  const under = (more: Partial<UiNode>) => drawn(
    ['header', '', [0, 0, 402, 100]], ['scroll-area', '', [0, 0, 402, 874], 0, 'list'], ['group', '', [0, 0, 402, 874], 2],
    ['text', 'First row', [16, 40, 370, 20], 3, 'first', more], ['text', 'Last row', [16, 830, 370, 20], 3, 'last', more], ['group', '', [0, 800, 402, 74], 0, 'bar'],
  );
  assert.deepEqual(under({}), ['stuck-under-bar: last, bar']);
  assert.deepEqual(under({ coveredBy: ['bar'] }), ['stuck-under-bar: last, bar']);
  assert.deepEqual(under({ coveredBy: [] }), []);
});

test('android: a control that starts exactly at the side of the screen is out of view', () => {
  assert.deepEqual(drawn(['button', '45', [402, 300, 0, 36], 0, 'size-45', { clippedEdges: ['right'] }]), ['off-screen: size-45']);
});

test('android: chips past the side of a sideways scroller are fine', () => {
  const row: Shown = ['group', '', [0, 300, 402, 36], 0, '', { scroll: { axis: 'horizontal' } }];
  assert.deepEqual(drawn(row, ...sizes.map(([role, text, box, , id, more]): Shown => [role, text, box, 1, id, more])), []);
});

test('android: a control that is partly scrolled away is not too small', () => {
  const screen = screenOf(cart());
  const button = screen.elements.find((e) => e.id === 'cart-line-p01-quantity-decrease')!;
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
  const screen = screenOf(cart());
  const [first, ...others] = screen.elements.filter((e) => /^cart-line-.*-remove$/.test(e.id ?? ''));
  assert.ok(first && others.length, 'the screen should have several rows');
  screen.elements = screen.elements.filter((e) => e !== first);
  const last = others.at(-1)!;
  last.box = { ...last.box, x: 380 };
  includes(findings(screen), `cart/line-holds-content (inside): ${last.id}`);
});

test('generic: content that is too short to scroll out from under the header', () => {
  assert.deepEqual(
    drawn(
      ['header', '', [0, 47, 402, 54]],
      ['scroll-area', '', [0, 0, 402, 761], 0, 'list'],
      ['group', '', [0, 0, 402, 300], 2],
      ['button', 'Home', [16, 16, 370, 128], 3, 'home'],
      ['button', 'Work', [16, 156, 370, 128], 3, 'work'],
    ),
    ['stuck-under-bar: home, the header'],
  );
});

test('generic: content that can scroll out from under the header is fine', () => {
  // It ends in view, but with the header above it, it is higher than the list.
  const under = (height: number) => drawn(['header', '', [0, 47, 402, 54]], ['scroll-area', '', [0, 0, 402, 761], 0, 'list'], ['group', '', [0, 0, 402, height], 2], ['button', 'Home', [16, 16, 370, 128], 3, 'home']);
  assert.deepEqual(under(660), ['stuck-under-bar: home, the header']);
  assert.deepEqual(under(700), []);
});

/** A button in a list whose content ends here, with a sticky bar over the end of the list. */
const underBar = (contentEnds: number) =>
  drawn(
    ['scroll-area', '', [0, 100, 402, 774], 0, 'list'],
    ['group', '', [0, -400, 402, contentEnds + 400], 1],
    ['button', 'Write a review', [16, 810, 370, 48], 2, 'review'],
    ['group', '', [0, 798, 402, 76], 0, 'bar'],
  );

test('generic: a sticky bar over the end of the content', () => {
  assert.deepEqual(underBar(874), ['stuck-under-bar: review, bar']);
});

test('generic: content that passes under a bar while it scrolls is fine', () => {
  assert.deepEqual(underBar(1200), []);
});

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
  const screen = screenOf(product('sold-out'));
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

/** The texts of a cart at a large text size. The rows of its summary are as high as given. */
const largeCart = (platform: 'ios' | 'android', line: number, row: number, textScale?: number) => {
  const rows = [['Subtotal', '$16.00'], ['Shipping', '$5.99'], ['Total', '$21.99']].flatMap(([label, value], i): Shown[] => [
    ['text', label!, [16, 600 + i * 40, 200, row]],
    ['text', value!, [286, 600 + i * 40, 100, row], 0, `cart-${label!.toLowerCase()}`],
  ]);
  const tree = treeOf([['text', 'Ceramic Mug', [112, 144, 261, line]], ['text', '$16.00', [112, 184, 261, line]], ['text', '1', [157, 233, 28, line]], ...rows], { platform, ...(textScale ? { textScale } : {}) });
  return findings(screenOf(tree)).filter((finding) => finding.startsWith('text-fit'));
};

test('generic: summary rows cut off at a large text size, on Android', () => {
  // The smallest style, the caption, needs 23 dp at this size.
  includes(largeCart('android', 26.3, 21.7, 1.5), 'text-fit: cart-total');
  assert.deepEqual(largeCart('android', 26.3, 26.3, 1.5), []);
});

test('generic: summary rows cut off at a large text size, on iOS, with the saved text size', () => {
  includes(largeCart('ios', 36, 22, 1.786), 'text-fit: cart-subtotal');
  assert.deepEqual(largeCart('ios', 36, 36, 1.786), []);
  // Without it, the six cut rows outvote the rest, and their height passes for another text size.
  assert.deepEqual(largeCart('ios', 36, 22), []);
});

test('generic: without a saved text size on iOS, the lines of the texts give it', () => {
  const lineHeights = (...heights: number[]) => {
    const screen = screenOf(treeOf(heights.map((height, i): Shown => ['text', 'Mug', [16, 100 + i * 100, 370, height]])));
    return possibleStyles(screen, design)(screen.elements[1]!).map(({ lineHeight }) => Math.round(lineHeight * 10) / 10);
  };
  assert.deepEqual(lineHeights(80), [16, 20, 20], 'the normal size, though another takes fewer lines');
  assert.deepEqual(lineHeights(36), [17.9, 35.8], 'one line of a larger size, not two of a smaller one');
  assert.deepEqual(lineHeights(35.7, 35.7, 39.3, 20), [35.7, 35.7], 'the size that most texts have');
});

test('generic: a text that is hardly there or covered has no room to measure', () => {
  const fit = (...shown: Shown[]) => findings(screenOf(treeOf([['text', 'Total', [16, 100, 200, 20]], ...shown]))).filter((finding) => finding.startsWith('text-fit'));
  const long = 'A long text that does not fit';
  assert.deepEqual(fit(['text', long, [16, 200, 60, 20], 0, 'note']), ['text-fit: note']);
  assert.deepEqual(fit(['text', long, [16, 200, 0.5, 20], 0, 'note']), []);
  assert.deepEqual(fit(['text', long, [16, 200, 60, 0.5], 0, 'note']), []);
  assert.deepEqual(fit(['text', long, [16, 200, 60, 20], 0, 'note', { coveredBy: ['menu'] }]), []);
});

test('generic: a text that is wider than its box', () => {
  includes(broken(cart(), 'cart-total', () => ({ width: 30 })), 'text-fit: cart-total');
});

test('spec: a product name cut by the box around it', () => {
  includes(broken(catalog(), 'product-card-p01-name-box', () => ({ height: 20 })), 'catalog/name-fits-its-box');
});

test('spec: a stretched photo', () => {
  includes(broken(product('sold-out'), 'product-image', (box) => ({ height: box.height / 1.5 })), 'product/photo-is-square');
});
