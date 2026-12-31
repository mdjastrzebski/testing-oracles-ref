import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { PNG } from 'pngjs';

import { checkTree, type Design, type Size, type Spec, type TreeReport, type UiNode, type UiStyle } from '../src/index.ts';
import { parseSpec } from '../src/layout/spec.ts';
import { checkScreens, design } from './helpers.ts';

/** A screen with these elements, from a source for which the design has no font. */
const checked = (nodes: UiNode[], options: { design?: Design; screenshot?: string; specs?: Spec[] } = {}) =>
  checkTree({ platform: 'web', root: { role: 'group', rect: { x: 0, y: 0, width: 402, height: 874 }, children: nodes } }, { design, ...options });
const label = (more: Partial<UiNode>): UiNode => ({ role: 'text', testId: 'label', text: 'Delivery to your door', rect: { x: 16, y: 100, width: 60, height: 20 }, ...more });

const found = ({ findings }: TreeReport, rule: string) => findings.filter((finding) => finding.rule === rule);
const why = ({ notChecked }: TreeReport, rule: string) => notChecked.find((one) => one.rule === rule)?.reason;

/** Runs a test with a screenshot in one colour, with a bar of another across each text. */
function withPicture(background: number, bar: number, use: (screenshot: string) => void) {
  const dir = mkdtempSync(join(tmpdir(), 'layout-exact-'));
  try {
    const image = new PNG({ width: 402, height: 874 });
    for (let at = 0; at < 402 * 874; at++) {
      const color = Math.floor(at / 402) % 20 < 4 ? bar : background;
      image.data.set([color >> 16, (color >> 8) & 255, color & 255, 255], at * 4);
    }
    const screenshot = join(dir, 'screen.png');
    writeFileSync(screenshot, PNG.sync.write(image));
    use(screenshot);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const measured = (required: Size, available: Size) => label({ textMetrics: { required, available } });

test('text-fit: a text that was measured needs no font', () => {
  const wide = checked([measured({ width: 140, height: 20 }, { width: 60, height: 20 })]);
  assert.deepEqual(found(wide, 'text-fit').map(({ message, data }) => ({ message, data })), [
    { message: 'label is cut off: it is 140 pt wide, in a box of 60 pt', data: { width: 140, boxWidth: 60, height: 20, boxHeight: 20 } },
  ]);
  const high = checked([measured({ width: 60, height: 60 }, { width: 60, height: 40 })]);
  assert.match(found(high, 'text-fit')[0]!.message, /it is 60 pt high, in a box of 40 pt/);
  for (const available of [{ width: 140, height: 20 }, { width: 139, height: 19 }]) {
    const fits = checked([measured({ width: 140, height: 20 }, available)]);
    assert.deepEqual([found(fits, 'text-fit'), why(fits, 'text-fit')], [[], undefined]);
  }
});

test('text-fit: a text without a measure still needs a font, and a measured one that is covered was not checked', () => {
  assert.match(why(checked([label({})]), 'text-fit')!, /no font for web/);
  const covered = checked([{ ...measured({ width: 140, height: 20 }, { width: 60, height: 20 }), coveredBy: ['a sheet'] }]);
  assert.deepEqual([found(covered, 'text-fit'), why(covered, 'text-fit')], [[], 'no text was whole: completely in view, and not covered']);
});

test('text-fit: a measured text that may be shortened has to show the lines it keeps', () => {
  const cut = (height: number, lines: number) =>
    found(checked([{ ...measured({ width: 60, height: 60 }, { width: 60, height }), style: { fontSize: 15 } }], { design: { ...design, mayShorten: () => lines } }), 'text-fit').length;
  assert.deepEqual([cut(40, 2), cut(20, 2), cut(20, 1)], [0, 1, 0]);
});

test('text-fit: with the height of a line, a text that shows one line too few is found', () => {
  const cut = (height: number, style: UiStyle) =>
    found(checked([{ ...measured({ width: 60, height: 100 }, { width: 60, height }), style }], { design: { ...design, mayShorten: () => 3 } }), 'text-fit').length;
  assert.deepEqual([cut(40, { fontSize: 13, lineHeight: 20 }), cut(60, { fontSize: 13, lineHeight: 20 })], [1, 0]);
  // Without it the size of the letters is all there is, which is less than a line.
  assert.equal(cut(40, { fontSize: 13 }), 0);
});

test('text-fit: a text that may be shortened, without any size to go by, is not checked instead of passed', () => {
  const shortened = (required: number, height: number, lines: number, style?: UiStyle, ...more: UiNode[]) => {
    const report = checked([{ ...measured({ width: 60, height: required }, { width: 60, height }), ...(style ? { style } : {}) }, ...more], { design: { ...design, mayShorten: (id) => (id === 'label' ? lines : undefined) } });
    return [found(report, 'text-fit').length, why(report, 'text-fit'), why(report, 'text-fit (label)')];
  };
  const reason = 'label may be shortened, but nothing says how high its lines are';
  assert.deepEqual(shortened(100, 20, 3), [0, reason, undefined]);
  assert.deepEqual(shortened(100, 20, 3, { fontWeight: 700 }), [0, reason, undefined]);
  // Next to a text that was checked, it still does not pass without a word.
  const other: UiNode = { role: 'text', testId: 'other', text: 'Total', rect: { x: 16, y: 300, width: 60, height: 20 }, textMetrics: { required: { width: 40, height: 20 }, available: { width: 60, height: 20 } } };
  assert.deepEqual(shortened(100, 20, 3, undefined, other), [0, undefined, reason]);
  assert.deepEqual(shortened(100, 20, 1), [0, reason, undefined]);
  // A line is never higher than the whole text, so this shows its one line, however high that is.
  const wide = checked([measured({ width: 140, height: 20 }, { width: 60, height: 20 })], { design: { ...design, mayShorten: () => 1 } });
  assert.deepEqual([found(wide, 'text-fit'), why(wide, 'text-fit')], [[], undefined]);
});

test('text-fit: a shortened text that is judged on one screen of a run counts as checked', () => {
  const root = { role: 'group', rect: { x: 0, y: 0, width: 402, height: 874 } } as const;
  const other: UiNode = { role: 'text', testId: 'other', text: 'Total', rect: { x: 16, y: 300, width: 60, height: 20 }, textMetrics: { required: { width: 40, height: 20 }, available: { width: 60, height: 20 } } };
  const screen = (style?: UiStyle) => ({ tree: { platform: 'web' as const, root: { ...root, children: [{ ...measured({ width: 60, height: 100 }, { width: 60, height: 20 }), ...(style ? { style } : {}) }, other] } } });
  const options = { design: { ...design, mayShorten: (id?: string) => (id === 'label' ? 1 : undefined) } };
  const listed = (...screens: ReturnType<typeof screen>[]) => Object.keys(checkScreens(screens, options).unchecked).filter((name) => name.startsWith('text-fit'));
  assert.deepEqual(listed(screen()), ['text-fit (label)']);
  assert.deepEqual(listed(screen(), screen({ lineHeight: 20 })), []);
});

const contrastOf = (style: UiStyle, screenshot?: string) => {
  const report = checked([label({ style })], screenshot ? { screenshot } : {});
  return { data: found(report, 'contrast')[0]?.data, why: why(report, 'contrast') };
};

test('contrast: exact colours need no screenshot, and the exact size says what is large', () => {
  const grey = { color: '#888888', backgroundColor: '#FFFFFF' };
  assert.deepEqual(contrastOf({ ...grey, fontSize: 16 }).data, { text: '#888888', background: '#FFFFFF', ratio: 3.54, min: 4.5 });
  assert.deepEqual(contrastOf({ ...grey, fontSize: 24 }), { data: undefined, why: undefined });
  assert.deepEqual(contrastOf({ ...grey, fontSize: 19, fontWeight: 700 }), { data: undefined, why: undefined });
  assert.ok(contrastOf({ ...grey, fontSize: 19, fontWeight: 600 }).data);
  // Without a size, only a contrast that is too low for any text counts.
  assert.match(contrastOf(grey).why!, /size of the text is unknown/);
  assert.equal(contrastOf({ color: '#888888', fontSize: 16 }).why, 'the capture has no screenshot');
});

test('contrast: a control with an exact colour and size has the limit of a text, and else that of an icon', () => {
  const send = (style: UiStyle, more: Partial<UiNode> = {}) =>
    found(checked([{ role: 'button', testId: 'send', text: 'Send', rect: { x: 16, y: 100, width: 100, height: 44 }, style: { color: '#888888', backgroundColor: '#FFFFFF', ...style }, ...more }]), 'contrast').map(({ data }) => data.min);
  assert.deepEqual(send({ fontSize: 16 }), [4.5]);
  assert.deepEqual(send({ fontSize: 16 }, { testId: undefined }), [4.5]);
  assert.deepEqual([send({ fontSize: 24 }), send({}), send({ fontSize: 16 }, { text: '×' })], [[], [], []]);
});

test('contrast: an exact colour wins over the screenshot, which gives what is missing', () => {
  withPicture(0xffffff, 0xbbbbbb, (screenshot) => {
    assert.ok(contrastOf({ fontSize: 16 }, screenshot).data);
    assert.equal(contrastOf({ color: '#222222', fontSize: 16 }, screenshot).data, undefined);
    assert.deepEqual(contrastOf({ backgroundColor: '#EEEEEE', fontSize: 16 }, screenshot).data, { text: '#BBBBBB', background: '#EEEEEE', ratio: 1.65, min: 4.5 });
  });
});

test('a spec reads the exact colour of an element, and else the screenshot', () => {
  const rules = `version: 0\nname: s\nprecondition: { visible: $pay }\nelements:\n  $pay: { test-id: "pay" }\nrules:\n  r: { expect: $pay, background: color.primary }\n`;
  const specs = [parseSpec(rules, 's.layout.yaml', design)];
  const rule = 's/r (background)';
  const pay = (backgroundColor?: string, { page = '#F7F7F8', screenshot }: { page?: string; screenshot?: string } = {}) => {
    const rect = { x: 0, y: 200, width: 402, height: 400 };
    const button: UiNode = { role: 'button', testId: 'pay', rect: { x: 16, y: 300, width: 370, height: 50 }, ...(backgroundColor ? { style: { backgroundColor } } : {}) };
    const report = checked([{ role: 'group', rect, ...(backgroundColor ? { style: { backgroundColor: page } } : {}), children: [button] }], { specs, ...(screenshot ? { screenshot } : {}) });
    return found(report, rule)[0]?.data.measured ?? why(report, rule);
  };
  assert.equal(pay('#1E5CFA'), undefined);
  assert.equal(pay('#2E7D32'), '#2E7D32');
  // Without a screenshot, the exact colours of the screen tell its scheme.
  assert.equal(pay('#6E95FF', { page: '#0E0E11' }), undefined);
  assert.equal(pay('#1E5CFA', { page: '#0E0E11' }), '#1E5CFA');
  assert.equal(pay(), 'the capture has no screenshot');
  withPicture(0xc62828, 0xc62828, (screenshot) => {
    assert.equal(pay('#1E5CFA', { screenshot }), undefined);
    assert.equal(pay(undefined, { screenshot }), '#C62828');
  });
});

/** What a spec that wants the button in `primary` measures instead, or nothing when it is right. Light has #1E5CFA for it, and dark #6E95FF. */
function primaryOn(nodes: UiNode[]) {
  const rules = `version: 0\nname: s\nprecondition: { visible: $pay }\nelements:\n  $pay: { test-id: "pay" }\nrules:\n  r: { expect: $pay, background: color.primary }\n`;
  return found(checked(nodes, { specs: [parseSpec(rules, 's.layout.yaml', design)] }), 's/r (background)')[0]?.data.measured;
}

test('the scheme of a screen comes from what shows behind things, not from the colour of a text or how often a colour is said', () => {
  const [light, dark] = [design.colors.light!, design.colors.dark!].map((palette) => (name: string) => `#${palette[name]!.toString(16).padStart(6, '0')}`) as [(name: string) => string, (name: string) => string];
  const box = (y: number, height: number) => ({ x: 0, y, width: 402, height });
  const pay = (color: string): UiNode => ({ role: 'button', testId: 'pay', rect: { x: 16, y: 800, width: 370, height: 50 }, style: { backgroundColor: color } });
  const view = (y: number, height: number, backgroundColor: string, children: UiNode[] = []): UiNode => ({ role: 'group', rect: box(y, height), style: { backgroundColor }, children });

  // A large text in a colour that the dark palette has too, on a light page.
  const text: UiNode = { role: 'text', text: 'Terms', rect: box(0, 780), style: { color: dark('background'), backgroundColor: light('background') } };
  assert.equal(primaryOn([view(0, 874, light('background'), [text, pay(light('primary'))])]), undefined);

  // A dark card on less than half of a light page. Views around its content that draw nothing have its colour behind them.
  const card = (depth: number): UiNode => view(100, 350, dark('background'), depth ? [card(depth - 1)] : []);
  for (const depth of [0, 1, 6]) assert.equal(primaryOn([view(0, 874, light('background'), [card(depth), pay(light('primary'))])]), undefined, `${depth} views`);

  // What a list has scrolled away does not show, and what is said to lie on top does.
  const list: UiNode = { role: 'group', rect: box(0, 100), scroll: { axis: 'vertical' }, children: [view(0, 780, dark('background'))] };
  assert.equal(primaryOn([view(0, 874, light('background'), [list, pay(light('primary'))])]), undefined);
  const over: UiNode = { ...view(0, 780, light('background')), testId: 'over' };
  assert.equal(primaryOn([over, { ...view(0, 780, dark('background')), coveredBy: ['over'] }, pay(light('primary'))]), undefined);

  // Over a picture, only the texts say it.
  const words: UiNode = { role: 'text', text: 'Hello', rect: box(0, 20), style: { color: dark('text') } };
  assert.equal(primaryOn([words, pay(dark('primary'))]), undefined);
});
