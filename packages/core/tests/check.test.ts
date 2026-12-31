import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { PNG } from 'pngjs';

import { checkTree, loadSpecs, parseSpec, type Rect, type TreeReport, type UiNode, type UiTree } from '../src/index.ts';
import { toScreen, whyNot } from '../src/layout/screen.ts';
import { checkScreens, design, SHOP, treeOf } from './helpers.ts';
import { SCREENS } from './screens.ts';

const specs = loadSpecs(`${SHOP}specs`, design);
const found = ({ findings }: TreeReport) => findings.map(({ rule, elements }) => `${rule}: ${Object.keys(elements).join(', ')}`);

/** The example of the README: a price that is clear, and a button under a sticky summary. */
const tree: UiTree = {
  platform: 'web',
  root: {
    role: 'group',
    rect: { x: 0, y: 0, width: 402, height: 874 },
    children: [
      { role: 'text', testId: 'item-price', text: '$42.00', rect: { x: 300, y: 80, width: 86, height: 22 }, coveredBy: [] },
      { role: 'button', testId: 'item-remove', text: 'Remove', rect: { x: 16, y: 800, width: 370, height: 20 }, coveredBy: ['cart-summary'] },
      { role: 'group', testId: 'cart-summary', rect: { x: 0, y: 780, width: 402, height: 94 } },
    ],
  },
};

test('a tree written by hand is checked without a run or an adapter', () => {
  const report = checkTree(tree, { design });
  assert.deepEqual(report.findings, [{
    rule: 'touch-target',
    elements: { 'item-remove': { x: 16, y: 800, width: 370, height: 20 } },
    message: 'item-remove is 370 pt × 20 pt, under 24 pt',
    data: { width: 370, height: 20, min: 24 },
  }]);
  assert.deepEqual(report.notChecked.find(({ rule }) => rule === 'contrast'), { rule: 'contrast', reason: 'the capture has no screenshot' });
  assert.throws(() => checkTree({ ...tree, root: { ...tree.root, role: 'page' as 'group' } }, { design }), /root\.role must be one of/);
});

test('a check does not change the tree', () => {
  const freeze = <T>(value: T): T => {
    if (typeof value === 'object' && value !== null) Object.values(Object.freeze(value)).forEach(freeze);
    return value;
  };
  for (const screen of Object.values(SCREENS)) checkTree(freeze(screen()), { design, specs, scrolledSinceFocus: false });
});

for (const [name, screen] of [...Object.entries(SCREENS), ['a screen with findings', () => tree]] as [string, () => UiTree][]) {
  test(`${name}: checkTree and checkRun find the same`, () => {
    const run = checkScreens([{ tree: screen(), scrolledSinceFocus: false }], { specs });
    const one = checkTree(screen(), { design, specs, scrolledSinceFocus: false });
    assert.deepEqual(one.findings, run.findings.map(({ rule, elements, message, data }) => ({ rule, elements, message, data })));
    for (const [rule, reasons] of Object.entries(run.unchecked)) for (const reason of reasons) assert.ok(one.notChecked.some((other) => other.rule === rule && other.reason === reason));
  });
}

test('checkTree reads the colours of a screenshot', () => {
  const dir = mkdtempSync(join(tmpdir(), 'layout-tree-'));
  try {
    const screenshot = join(dir, 'screen.png');
    const image = new PNG({ width: 402, height: 874 });
    image.data.fill(255);
    // A light bar in the price, on white.
    for (let y = 85; y < 95; y++) for (let x = 310; x < 340; x++) image.data.set([0xdd, 0xdd, 0xdd], (y * 402 + x) * 4);
    writeFileSync(screenshot, PNG.sync.write(image));
    assert.ok(found(checkTree(tree, { design, screenshot })).includes('contrast: item-price'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('checkTree says what one screen cannot tell: rules that compare screens, states and errors of a spec', () => {
  const parse = (name: string, visible: string, more: string) =>
    parseSpec(`version: 0\nname: ${name}\nprecondition: { visible: ${visible} }\nelements:\n  $price: { test-id: "item-price" }\n  $sold-out?: { test-id: "sold-out" }\n${more}\n`, `${name}.layout.yaml`, design);
  const item = parse('item', '$price', 'rules: { grows: { expect: $price, scales-with-text: true } }');
  const soldOut = parse('sold-out', '$sold-out', 'state-of: item\nrules: { big: { expect: $sold-out, min-size: 20 } }');
  const twins = [16, 20].map((min) => parse(`min-${min}`, '$price', `automatic: { touch-target: { min: ${min}, why: x } }`));
  const { notChecked } = checkTree({ ...tree, textScale: 1 }, { design, specs: [item, soldOut, ...twins] });
  const reason = (rule: string) => notChecked.find((one) => one.rule === rule)?.reason ?? '';
  assert.match(reason('item/grows (scales-with-text)'), /one text size only/);
  assert.match(reason('item'), /in a state that no spec describes/);
  assert.match(reason('spec error'), /touch-target is set differently for the whole screen/);
});

test('a field under the keyboard is only judged when the source says if the test scrolled', () => {
  const typing: UiTree = {
    platform: 'web',
    keyboard: { x: 0, y: 560, width: 402, height: 314 },
    root: { role: 'group', rect: { x: 0, y: 0, width: 402, height: 874 }, children: [{ role: 'text-field', testId: 'cvc', rect: { x: 16, y: 600, width: 370, height: 44 }, state: { focused: true } }] },
  };
  assert.deepEqual(found(checkTree(typing, { design, scrolledSinceFocus: false })), ['under-keyboard: cvc, $keyboard']);
  for (const [scrolledSinceFocus, reason] of [[true, /the test scrolled after typing in cvc/], [undefined, /does not say if the test scrolled/]] as const) {
    const { findings, notChecked } = checkTree(typing, { design, scrolledSinceFocus });
    assert.deepEqual(findings, []);
    assert.match(notChecked.find(({ rule }) => rule === 'under-keyboard')!.reason, reason);
  }
});

// ---- What the source knows of what lies on top

/** What the core says of a button, with what the source knows of it. A bar with a test id is drawn after the list, over y 700 and below. */
function seenAt(box: number[], node: Partial<UiNode>) {
  const [x, y, width, height] = box as [number, number, number, number];
  const button: UiNode = { role: 'button', testId: 'pay', rect: { x, y, width, height }, ...node };
  const list: UiNode = { role: 'group', testId: 'list', rect: { x: 0, y: 100, width: 402, height: 700 }, scroll: { axis: 'vertical' }, children: [button] };
  const bar: UiNode = { role: 'group', testId: 'bar', rect: { x: 0, y: 700, width: 402, height: 174 } };
  const screen = toScreen({ platform: 'web', root: { role: 'group', rect: { x: 0, y: 0, width: 402, height: 874 }, children: [list, bar] } });
  const { state, cause } = screen.elements.find(({ id }) => id === 'pay')!.seen;
  return { state, cause };
}

const UNDER_BAR = [16, 710, 370, 48];
const IN_VIEW = [16, 300, 370, 48];

test('coveredBy that is missing: the core estimates it from the boxes and their order', () => {
  assert.deepEqual(seenAt(UNDER_BAR, {}), { state: 'covered', cause: 'bar' });
  assert.deepEqual(seenAt(IN_VIEW, {}), { state: 'whole', cause: undefined });
});

test('coveredBy that is empty: the element is in view, whatever the boxes say', () => {
  assert.deepEqual(seenAt(UNDER_BAR, { coveredBy: [] }), { state: 'whole', cause: undefined });
});

test('coveredBy with names: the element is covered by all of them, whatever the boxes say', () => {
  for (const box of [UNDER_BAR, IN_VIEW]) assert.deepEqual(seenAt(box, { coveredBy: ['cart-summary', 'button "Pay"'] }), { state: 'covered', cause: 'cart-summary, button "Pay"' });
  assert.equal(whyNot({ state: 'covered', trusted: { left: true, right: true, top: true, bottom: true }, cause: 'cart-summary, button "Pay"' }), 'covered by cart-summary, button "Pay"');
});

test('coveredBy changes nothing for an element that is clipped or scrolled away', () => {
  for (const [box, node, state] of [
    [[16, 780, 370, 48], {}, 'clipped'],
    [[16, 1200, 370, 48], {}, 'scrolled-away'],
    [[16, 300, 370, 0], {}, 'scrolled-away'],
    [[16, 752, 370, 48], { clippedEdges: ['bottom'] }, 'clipped'],
    [[300, 300, 200, 48], {}, 'clipped'],
  ] as [number[], Partial<UiNode>, string][]) {
    const without = seenAt(box, node);
    assert.equal(without.state, state);
    for (const coveredBy of [[], ['cart-summary']]) assert.deepEqual(seenAt(box, { ...node, coveredBy }), without);
  }
});

// ---- Where the content of a scroll view ends

test('stuck-under-bar reads the end of the content from the scroll area', () => {
  const page = (content?: Rect): UiTree => ({
    platform: 'web',
    root: {
      role: 'group',
      rect: { x: 0, y: 0, width: 402, height: 874 },
      children: [
        // As in a browser: the rows are direct children, so none of them is all the content.
        {
          role: 'group', testId: 'list', rect: { x: 0, y: 100, width: 402, height: 774 }, scroll: { axis: 'vertical', ...(content ? { content } : {}) },
          children: [{ role: 'button', testId: 'last', rect: { x: 16, y: 810, width: 370, height: 48 } }],
        },
        { role: 'group', testId: 'bar', rect: { x: 0, y: 800, width: 402, height: 74 } },
      ],
    },
  });
  const stuck = (content?: Rect) => found(checkTree(page(content), { design })).filter((finding) => finding.startsWith('stuck-under-bar'));
  assert.deepEqual(stuck({ x: 0, y: -400, width: 402, height: 1274 }), ['stuck-under-bar: last, bar'], 'at its end');
  assert.deepEqual(stuck({ x: 0, y: -400, width: 402, height: 1400 }), [], 'there is more to scroll to');
  assert.deepEqual(stuck({ x: 0, y: -400, width: 402, height: 1275 }), ['stuck-under-bar: last, bar'], 'within the tolerance');
  assert.deepEqual(stuck(), ['stuck-under-bar: last, bar'], 'without it, the direct child stands for the content');
});

test('two elements of a tree that share one rect object are told apart', () => {
  const rect = { x: 16, y: 100, width: 20, height: 20 };
  const children = ['a', 'b'].map((testId): UiNode => ({ role: 'button', testId, rect }));
  const [a, b] = toScreen({ platform: 'web', root: { ...tree.root, children } }).elements.slice(1);
  assert.deepEqual(a!.box, b!.box);
  // Settings find the elements of a finding by their boxes.
  assert.notEqual(a!.box, b!.box);
});

test('drawOrder: only an approximate one lets what comes before a view, in its top-left corner, be on it', () => {
  const spec = parseSpec('version: 0\nname: map\nprecondition: { visible: $card }\nelements:\n  $card: { test-id: "card" }\nautomatic: { touch-target: { on: $card, min: 20, why: a } }\n', 'map.layout.yaml', design);
  const small = (drawOrder?: UiTree['drawOrder']) =>
    checkTree(treeOf([['button', 'X', [40, 200, 20, 20], 0, 'x'], ['group', '', [40, 200, 100, 60], 0, 'card']], drawOrder ? { drawOrder } : {}), { design, specs: [spec] });
  assert.deepEqual(found(small('approximate')), []);
  assert.deepEqual(small('approximate').adjusted!.map(({ heldBack }) => heldBack.length), [1], 'what the spec held back is told');
  for (const report of [small('exact'), small()]) {
    assert.deepEqual(found(report), ['touch-target: x']);
    assert.deepEqual(report.adjusted!.map(({ heldBack }) => heldBack.length), [0]);
  }
});

test('without a font for the platform, no rule guesses the size of a text', () => {
  const dir = mkdtempSync(join(tmpdir(), 'layout-size-'));
  try {
    const contrastOf = (grey: number) => {
      const image = new PNG({ width: 402, height: 874 });
      image.data.fill(255);
      for (let y = 105; y < 125; y++) for (let x = 20; x < 180; x += 4) for (const at of [x, x + 1]) image.data.fill(grey, (y * 402 + at) * 4, (y * 402 + at) * 4 + 3);
      const screenshot = join(dir, `${grey}.png`);
      writeFileSync(screenshot, PNG.sync.write(image));
      const report = checkTree({ ...treeOf([['text', 'Total price', [16, 100, 200, 30], 0, 'total']]), platform: 'web' }, { design, screenshot });
      return { found: found(report), reason: report.notChecked.find(({ rule }) => rule === 'contrast')?.reason, fit: report.notChecked.find(({ rule }) => rule === 'text-fit')?.reason };
    };
    // #888 on white is 3.5:1: enough for a large text, and not for a small one.
    assert.deepEqual(contrastOf(0x88), {
      found: [],
      reason: 'the size of the text is unknown, and only a large one is easy to read in these colours',
      fit: 'the design has no font for web, so the room that a text needs is unknown',
    });
    assert.deepEqual(contrastOf(0xbb).found, ['contrast: total']);
    assert.equal(contrastOf(0x33).reason, undefined);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
