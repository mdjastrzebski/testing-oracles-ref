import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import type { RunInfo } from '../src/capture/format.ts';
import type { ReportedFinding, RunReport } from '../src/check.ts';
import { renderDetection, type CheckedRun } from '../src/detection.ts';
import { detect, loadPlanted, type PlantedBugs } from '../src/planted.ts';
import { checkGap, type Problem } from '../src/rules/relations.ts';

const planted: PlantedBugs = {
  'price-overlap': { what: 'Prices over names', kind: 'Overlap', 'found-by': [{ rule: 'overlap', on: 'card-*-price' }] },
  'tiny-button': { what: 'A tiny button', kind: 'Touch target', 'found-by': [{ rule: 'touch-target', on: 'minus' }], explains: [{ rule: 'cart: same-size', on: 'minus' }] },
  'under-header': { what: 'Content under the header', kind: 'Occlusion', 'not-on': ['android'], 'found-by': [{ rule: 'stuck-under-bar', on: '*' }] },
};

const finding = (rule: string, ...elements: string[]): ReportedFinding => ({
  rule,
  elements: Object.fromEntries(elements.map((name) => [name, { x: 0, y: 0, width: 1, height: 1 }])),
  message: `${elements.join(' and ')} are wrong`,
  data: {},
  variants: [{ message: `${elements.join(' and ')} are wrong`, data: {} }],
  layer: 'generic',
  test: '[P0] buy',
  step: 2,
  before: 'tap',
  seenOn: [{ attemptId: 'a', step: 2 }],
});
/** The finding, with what these screens said and measured, the first one first. */
const saying = (first: Problem, finding: ReportedFinding, ...later: Problem[]): ReportedFinding => ({ ...finding, ...first, variants: [first, ...later] });
const overlap = finding('overlap', 'card-p01-price', 'text "Mug"');
const tiny = finding('touch-target', 'minus');

function run(findings: ReportedFinding[], bugs: string[] = [], change: Partial<RunInfo> = {}, screens = 5): CheckedRun {
  const report: RunReport = { bugs, screens, screensOf: { a: screens }, findings, unchecked: {}, gaps: [] };
  const info: RunInfo = {
    bugs,
    tests: { a: { title: '[P0] buy', file: 'buy.e2e.ts', status: 'passed', durationMs: 1000 } },
    run: { status: 'passed', target: 'android', durationMs: 60_000, errors: [], notRun: [] },
    ...change,
  };
  return { info, report };
}
const all = Object.keys(planted);
const titleOf = (page: string) => page.split('\n')[0];

test('planted.yaml has every bug that can be turned on', () => {
  const ids = Object.keys(JSON.parse(readFileSync(new URL('../../../e2e/bugs.json', import.meta.url), 'utf8')));
  assert.deepEqual(Object.keys(loadPlanted()), ids);
});

test('only a background failure proves the checkout colour bug', () => {
  const detectCheckout = (check: string) => detect(
    run([finding(`cart/checkout (${check})`, 'cart-checkout')], ['checkout-wrong-color']).report,
    run([]).report, loadPlanted(), 'ios',
  ).bugs[0]!.proof;
  assert.ok(detectCheckout('background'));
  assert.equal(detectCheckout('inside'), undefined);
});

test('Remove must fail alignment with the quantity controls', () => {
  const proof = (rule: string, id: string) =>
    detect(run([finding(rule, id)], ['remove-slipped']).report, run([]).report, loadPlanted(), 'ios').bugs[0]!.proof;
  assert.ok(proof('cart/line-controls (align)', 'cart-line-p01-M-remove'));
  assert.equal(proof('cart/line-controls (row)', 'cart-line-p01-M-remove'), undefined);
  assert.equal(proof('cart/line-controls (align)', 'cart-line-p01-M-quantity-value'), undefined);
});

test('only the smallest gap above shipping proves uneven spacing, even when fixed rows also affect gaps', () => {
  const summary = (firstGap: number) => {
    const ids = ['cart-subtotal', 'cart-shipping', 'cart-total'];
    const rows = [0, 20 + firstGap, 48 + firstGap].map((y, i) => ({ name: ids[i]!, box: { x: 0, y, width: 80, height: 20 } }));
    const [problem] = checkGap('column', { equal: true })(rows);
    assert.ok(problem);
    const gap = saying(problem, finding('cart/summary-column (gap)', ...ids));
    return detect(run([gap], ['summary-uneven', 'large-text-clipped']).report, run([]).report, loadPlanted(), 'android');
  };
  const compressed = summary(2);
  assert.deepEqual(compressed.bugs.filter(({ proof }) => proof).map(({ id }) => id), ['summary-uneven']);
  assert.deepEqual(compressed.unexpected, []);
  const fixed = summary(10);
  assert.ok(fixed.bugs.every(({ proof }) => !proof));
  assert.deepEqual(fixed.unexpected, [], 'fixed heights explain the gap but a gap alone does not prove clipping');
});

test('uneven spacing is proven when a later screen shows it, even if the first shows only fixed rows', () => {
  const ids = ['cart-subtotal', 'cart-shipping', 'cart-total'];
  const messageAt = (firstGap: number) => {
    const rows = [0, 20 + firstGap, 48 + firstGap].map((y, i) => ({ name: ids[i]!, box: { x: 0, y, width: 80, height: 20 } }));
    return checkGap('column', { equal: true })(rows)[0]!;
  };
  const gap = saying(messageAt(10), finding('cart/summary-column (gap)', ...ids), messageAt(2));
  const result = detect(run([gap], ['summary-uneven', 'large-text-clipped']).report, run([]).report, loadPlanted(), 'android');
  const proof = result.bugs.find(({ id }) => id === 'summary-uneven')?.proof;
  assert.equal(proof?.message, messageAt(2).message, 'the proof says what proved it');
  assert.deepEqual(result.unexpected, []);
});

test('uneven spacing is also proven on a discounted cart', () => {
  const ids = ['cart-subtotal', 'cart-discount', 'cart-shipping', 'cart-total'];
  const rows = [0, 30, 52, 82].map((y, i) => ({ name: ids[i]!, box: { x: 0, y, width: 80, height: 20 } }));
  const [problem] = checkGap('column', { equal: true })(rows);
  assert.deepEqual(problem?.data.smallest, { between: ['cart-discount', 'cart-shipping'], measured: 2 });
  if (!problem) return;
  const gap = saying(problem, finding('cart/summary-column (gap)', ...ids));
  const result = detect(run([gap], ['summary-uneven']).report, run([]).report, loadPlanted(), 'android');
  assert.deepEqual(result.bugs.filter(({ proof }) => proof).map(({ id }) => id), ['summary-uneven']);
  assert.deepEqual(result.unexpected, []);
});

test('a reworded message proves the same bugs, as only data is matched', () => {
  const ids = ['cart-subtotal', 'cart-shipping', 'cart-total'];
  const rows = [0, 22, 48].map((y, i) => ({ name: ids[i]!, box: { x: 0, y, width: 80, height: 20 } }));
  const [problem] = checkGap('column', { equal: true })(rows);
  const found = (message: string) =>
    detect(run([saying({ ...problem!, message }, finding('cart/summary-column (gap)', ...ids))], ['summary-uneven']).report, run([]).report, loadPlanted(), 'ios')
      .bugs.filter(({ proof }) => proof).map(({ id }) => id);
  assert.deepEqual(found(problem!.message), ['summary-uneven']);
  assert.deepEqual(found('Abstände ungleich'), ['summary-uneven']);
});

test('planted.yaml refuses a match field it does not know', () => {
  const dir = mkdtempSync(join(tmpdir(), 'planted-'));
  try {
    writeFileSync(join(dir, 'planted.yaml'), 'a:\n  what: A\n  kind: B\n  found-by:\n    - { rule: overlap, on: x, saying: y }\n');
    assert.throws(() => loadPlanted(join(dir, 'planted.yaml')), /does not know "saying"/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the wishlist heart must fail alignment with the product name', () => {
  const proof = (rule: string, id: string) =>
    detect(run([finding(rule, id)], ['heart-slipped']).report, run([]).report, loadPlanted(), 'android').bugs[0]!.proof;
  assert.ok(proof('product/title-row (align)', 'wishlist-toggle'));
  assert.equal(proof('product/title-row (row)', 'wishlist-toggle'), undefined);
  assert.equal(proof('product/title-row (align)', 'product-name'), undefined);
});

test('green tests and every bug found', () => {
  const { page, ok } = renderDetection(run([overlap, tiny], all), run([]), planted);
  assert.ok(ok);
  assert.equal(titleOf(page), '## ✅ Tests: 1 of 1 passed · 🎯 Layout oracle: 2 of 2 bugs found');
  assert.match(page, /\| Prices over names \| Overlap \| 🎯 \| `card-p01-price` and text "Mug" are wrong \| buy \|/);
  assert.match(page, /Not counted, as they don't show on android: Content under the header/);
  assert.match(page, /### ✅ False alarms: 0/);
});

test('a missed bug fails, and comes first', () => {
  const { page, ok } = renderDetection(run([overlap], all), run([]), planted);
  assert.ok(!ok);
  assert.match(titleOf(page)!, /❌ Layout oracle: 1 of 2 bugs found$/);
  assert.ok(page.indexOf('- ❌ **A tiny button** (Touch target) was missed') < page.indexOf('<summary>All 2 planted bugs</summary>'), 'in view, above the folded table');
  assert.ok(page.indexOf('| A tiny button | Touch target | ❌ missed |') < page.indexOf('| Prices over names |'));
});

test('a finding proves a bug only when it is about that bug', () => {
  const found = (findings: ReportedFinding[], clean: ReportedFinding[] = []) =>
    detect(run(findings, all).report, run(clean).report, planted, 'android').bugs.filter(({ proof }) => proof).map(({ id }) => id);
  assert.deepEqual(found([finding('overlap', 'other')]), []);
  assert.deepEqual(found([finding('touch-target', 'minus-sign')]), []);
  assert.deepEqual(found([finding('cart: same-size', 'minus')]), [], 'a side effect is no proof');
  assert.deepEqual(found([tiny], [tiny]), [], 'it is there without the bug too');
  assert.deepEqual(found([tiny]), ['tiny-button']);
});

test('what no bug explains is listed, and does not count as found', () => {
  const { page, ok } = renderDetection(run([overlap, tiny, finding('cart: same-size', 'minus'), finding('text-fit', 'title')], all), run([]), planted);
  assert.ok(ok);
  assert.match(page, /⚠️ 1 other finding that no planted bug explains/);
  assert.match(page, /- `title` are wrong \(text-fit; buy, step 2\)/);
});

test('a false alarm fails', () => {
  const { page, ok } = renderDetection(run([overlap, tiny], all), run([finding('contrast', 'title')]), planted);
  assert.ok(!ok);
  assert.match(page, /### ❌ False alarms: 1/);
});

test('a spec error fails, in either run, even with every bug found', () => {
  const withErrors = ({ info, report }: CheckedRun, ...specErrors: string[]): CheckedRun => ({ info, report: { ...report, specErrors } });
  const bugs = run([overlap, tiny], all);
  const { page, ok } = renderDetection(withErrors(bugs, 'cart: one', 'cart: <two>'), withErrors(run([]), 'cart: one', 'cart: three'), planted);
  assert.ok(!ok);
  assert.equal(titleOf(page), '## ✅ Tests: 1 of 1 passed · 🎯 Layout oracle: 2 of 2 bugs found · ❌ 3 spec errors');
  assert.match(page, /### ❌ Spec errors: 3\n/);
  assert.match(page, /- cart: one \(both runs\)\n- cart: &#60;two&#62; \(with bugs\)\n- cart: three \(without bugs\)/);

  assert.ok(!renderDetection(withErrors(bugs, 'cart: one'), run([]), planted).ok);
  assert.ok(!renderDetection(bugs, withErrors(run([]), 'cart: one'), planted).ok);
  assert.doesNotMatch(renderDetection(bugs, run([]), planted).page, /spec error/i);
});

test('a failed or missing test fails, in either run', () => {
  const failed = { tests: { a: { title: '[P0] buy', file: 'buy.e2e.ts', status: 'failed', durationMs: 1, error: 'no button' } } };
  const { page, ok } = renderDetection(run([overlap, tiny], all, failed), run([]), planted);
  assert.ok(!ok);
  assert.match(titleOf(page)!, /^## ❌ Tests: 0 of 1 passed/);
  assert.doesNotMatch(page, /noticed none/);
  assert.match(page, /\*\*buy\*\* \(buy\.e2e\.ts\): no button/);
  assert.ok(!renderDetection(run([overlap, tiny], all), run([], [], failed), planted).ok);
  assert.ok(!renderDetection(run([overlap, tiny], all), run([], [], { tests: {} }), planted).ok);
});

test('a run that saved nothing is no pass', () => {
  assert.ok(!renderDetection(run([overlap, tiny], all), run([], [], {}, 0), planted).ok);
  const { page, ok } = renderDetection(undefined, run([]), planted);
  assert.ok(!ok);
  assert.match(page, /The run with the planted bugs wrote no results/);
  assert.throws(() => detect(run([], all).report, run([], ['tiny-button']).report, planted, 'android'), /had bugs on/);
});
