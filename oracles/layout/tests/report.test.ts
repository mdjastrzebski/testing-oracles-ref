import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { RunInfo } from '../src/capture/format.ts';
import type { ReportedFinding, RunReport } from '../src/check.ts';
import { groupFindings, renderReport } from '../src/report.ts';

const box = { x: 0, y: 0, width: 10, height: 10 };

const finding = (rule: string, elements: string[], seenOn: [attemptId: string, step: number][], message = `${elements.join(' and ')} are wrong`): ReportedFinding => ({
  rule,
  elements: Object.fromEntries(elements.map((name) => [name, box])),
  message,
  data: {},
  variants: [{ message, data: {} }],
  layer: 'generic',
  test: '[P0] buy',
  step: seenOn[0]![1],
  before: 'tap',
  seenOn: seenOn.map(([attemptId, step]) => ({ attemptId, step })),
});

const info = (change: Partial<RunInfo> = {}): RunInfo => ({
  bugs: [],
  tests: {
    a: { title: '[P0] buy', file: 'tests/buy.e2e.ts', status: 'passed', durationMs: 7900 },
    b: { title: '[P1] search', file: 'tests/search.e2e.ts', status: 'passed', durationMs: 1000 },
  },
  run: { status: 'passed', target: 'android', durationMs: 421_270, errors: [], notRun: [] },
  ...change,
});

const report = (change: Partial<RunReport> = {}): RunReport => ({
  bugs: [],
  screens: 5,
  screensOf: { a: 3, b: 2 },
  findings: [],
  unchecked: {},
  gaps: [],
  ...change,
});

const titleOf = (page: string) => page.split('\n')[0];

test('a run with nothing wrong is green, with every test folded away', () => {
  const page = renderReport(info(), report());
  assert.equal(titleOf(page), '## 🟢 Tests 2/2 passed · Layout: no problems');
  assert.match(page, /android · 5 screens · 7m 1s/);
  assert.match(page, /<summary>All 2 tests<\/summary>/);
  assert.match(page, /\| buy \| P0 \| ✅ \| ✅ \| 7\.9s \|/);
});

test('a finding makes a green run red, and shows on each test that saw it', () => {
  const page = renderReport(info(), report({ findings: [finding('overlap', ['cart-total'], [['a', 1], ['a', 2]])] }));
  assert.equal(titleOf(page), '## 🔴 Tests 2/2 passed · Layout: 1 problem');
  assert.match(page, /\| buy \| P0 \| ✅ \| 🔴 1 \|/);
  assert.match(page, /\| search \| P1 \| ✅ \| ✅ \|/);
  assert.match(page, /\| `cart-total` are wrong \| overlap \| buy, step 1 \| 2 \|/);
});

test('a spec error makes a green run red, and counts next to the problems', () => {
  const page = renderReport(info(), report({ specErrors: ['cart: two rows cannot both be first'] }));
  assert.equal(titleOf(page), '## 🔴 Tests 2/2 passed · Layout: 1 spec error');
  assert.match(page, /### Spec errors\n\n.*\n\n- cart: two rows cannot both be first/);

  const both = renderReport(info(), report({ findings: [finding('overlap', ['cart-total'], [['a', 1]])], specErrors: ['cart: one', 'cart: two'] }));
  assert.equal(titleOf(both), '## 🔴 Tests 2/2 passed · Layout: 1 problem, 2 spec errors');
});

test('a failed test comes first, with its error', () => {
  const failed = info();
  failed.tests.b = { ...failed.tests.b!, status: 'failed', error: 'ASSERTION_FAILED: expected\n"a | b"' };
  const page = renderReport(failed, report({ findings: [finding('overlap', ['x'], [['a', 1]])] }));
  assert.match(titleOf(page)!, /^## 🔴 Tests 1\/2 passed/);
  assert.ok(page.indexOf('| search |') < page.indexOf('| buy |'));
  assert.match(page, /\*\*search\*\* \(tests\/search\.e2e\.ts\): ASSERTION&#95;FAILED: expected "a &#124; b"/);
});

test('what did not run or was not checked never looks like a pass', () => {
  const skipped = info();
  skipped.run!.notRun = [{ title: '[P2] wishlist', reason: 'time limit' }];
  assert.equal(titleOf(renderReport(skipped, report())), '## 🔴 Tests 2/3 passed · Layout: no problems');

  const broken = info({ tests: {} });
  broken.run!.errors = ['NO_DEVICE: no emulator'];
  const page = renderReport(broken, report({ screens: 0, screensOf: {} }));
  assert.equal(titleOf(page), '## 🔴 Tests 0/0 passed · Layout: not checked');
  assert.match(page, /NO&#95;DEVICE: no emulator/);

  assert.match(renderReport(info(), report({ screensOf: { a: 5 } })), /\| search \| P1 \| ✅ \| not checked \|/);
});

test('findings that differ only in a number or a text are one problem', () => {
  const groups = groupFindings([
    finding('overlap', ['product-card-p01-price', 'text "Tee"'], [['a', 0]]),
    finding('overlap', ['product-card-p02-price', 'text "Mug"'], [['a', 0], ['b', 1]]),
    finding('touch-target', ['cart-line-p13-remove'], [['a', 2]]),
    finding('touch-target', ['cart-line-p07-42-remove'], [['a', 2]]),
    finding('touch-target', ['cart-line-p01-M-remove'], [['a', 2]]),
    finding('touch-target', ['product-remove'], [['a', 2]]),
  ]);
  assert.deepEqual(groups.map(({ findings, screens, tests }) => [findings.length, screens, tests.size]), [[2, 2, 2], [3, 1, 1], [1, 1, 1]]);
});

test('text from the app cannot change the page', () => {
  const page = renderReport(info(), report({ findings: [finding('text-fit', ['text "x"'], [['a', 0]], 'text "<img> | @someone" is cut off')] }));
  assert.match(page, /\| text "&#60;img&#62; &#124; &#64;someone" is cut off \|/);
});
