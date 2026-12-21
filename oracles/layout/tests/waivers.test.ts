import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import type { RunInfo } from '../src/capture/format.ts';
import type { ReportedFinding, RunReport } from '../src/check.ts';
import { renderDetection } from '../src/detection.ts';
import { renderReport } from '../src/report.ts';
import { loadSample } from '../src/sample.ts';
import { applyWaivers, loadWaivers, parseWaivers, type Waiver } from '../src/waivers.ts';

const today = new Date('2026-12-18T12:00:00Z');
const root = new URL('..', import.meta.url).pathname;

const finding = (rule: string, ...elements: string[]): ReportedFinding => ({
  rule,
  elements: Object.fromEntries(elements.map((name) => [name, { x: 0, y: 0, width: 1, height: 1 }])),
  message: `${elements.join(' and ')} are wrong`,
  data: {},
  variants: [{ message: `${elements.join(' and ')} are wrong`, data: {} }],
  layer: 'spec',
  test: '[P0] buy',
  step: 2,
  before: 'tap',
  seenOn: [{ attemptId: 'a', step: 2 }],
});

const waiver = (change: Partial<Waiver> = {}): Waiver => ({ rule: 'cart/amounts-line-up', on: 'cart-discount', why: 'redesigned soon', until: '2027-01-31', ...change });
const yaml = (...waivers: Record<string, string>[]) => waivers.map((w) => `- ${JSON.stringify(w)}`).join('\n');

test('the shop has a valid waivers file', () => {
  assert.ok(Array.isArray(loadWaivers(undefined, today)));
});

test('reads waivers, and an empty file has none', () => {
  assert.deepEqual(parseWaivers(yaml({ ...waiver() }), 'w.yaml', today), [waiver()]);
  assert.deepEqual(parseWaivers('# nothing yet\n', 'w.yaml', today), []);
  // A waiver that is past its date is still valid: the report says it expired.
  assert.deepEqual(parseWaivers(yaml({ ...waiver({ until: '2026-01-01' }) }), 'w.yaml', today), [waiver({ until: '2026-01-01' })]);
});

for (const [what, text, message] of [
  ['a missing why', yaml({ rule: 'r', on: 'a', until: '2027-01-01' }), /waiver 1: needs "why"/],
  ['an empty rule', yaml({ ...waiver(), rule: ' ' }), /needs "rule"/],
  ['an unknown key', yaml({ ...waiver(), platform: 'ios' }), /does not know "platform"/],
  ['a bare *', yaml({ ...waiver(), on: '*' }), /a bare \* would waive the rule everywhere/],
  ['only stars', yaml({ ...waiver(), on: '**' }), /a bare \*/],
  ['a date that is no day', yaml({ ...waiver(), until: '2027-02-30' }), /must be a day as YYYY-MM-DD/],
  ['a date with a time', yaml({ ...waiver(), until: '2027-01-01T10:00' }), /must be a day as YYYY-MM-DD/],
  ['a date too far ahead', yaml({ ...waiver(), until: '2027-06-17' }), /more than 180 days ahead; the latest is 2027-06-16/],
  ['a map in place of a list', 'rule: r', /must be a list of waivers/],
] as const) {
  test(`a waiver with ${what} is refused`, () => assert.throws(() => parseWaivers(text, 'w.yaml', today), message));
}

test('a waiver takes out the findings of its rule on its elements, and still lists them', () => {
  const discount = finding('cart/amounts-line-up (align)', 'cart-discount', 'cart-total');
  const other = finding('cart/amounts-line-up (align)', 'cart-shipping', 'cart-total');
  const price = finding('overlap', 'cart-line-p01-price', 'text "Mug"');
  const prices = waiver({ rule: 'overlap', on: 'cart-line-*-price' });
  const result = applyWaivers([discount, other, price], [waiver(), prices], today);
  assert.deepEqual(result.findings, [other]);
  assert.deepEqual(result.waived, [{ finding: discount, waiver: waiver() }, { finding: price, waiver: prices }]);
  assert.deepEqual([result.expired, result.unused], [[], []]);
  // The rule is a whole name or one check of it, not any rule that starts the same.
  assert.deepEqual(applyWaivers([finding('cart/amounts-line-up-2 (align)', 'cart-discount')], [waiver()], today).waived, []);
});

test('after its date a waiver takes nothing out and is reported as expired', () => {
  const discount = finding('cart/amounts-line-up (align)', 'cart-discount');
  const result = applyWaivers([discount], [waiver({ until: '2026-12-17' })], today);
  assert.deepEqual(result.findings, [discount]);
  assert.deepEqual(result.expired, [waiver({ until: '2026-12-17' })]);
  // Its last day still counts.
  assert.deepEqual(applyWaivers([discount], [waiver({ until: '2026-12-18' })], today).findings, []);
});

test('a waiver that matched nothing is unused', () => {
  assert.deepEqual(applyWaivers([finding('overlap', 'a', 'b')], [waiver()], today).unused, [waiver()]);
});

const info: RunInfo = { bugs: [], tests: { a: { title: '[P0] buy', file: 'buy.e2e.ts', status: 'passed', durationMs: 1000 } } };
const report = (findings: ReportedFinding[], bugs: string[] = []): RunReport => ({ bugs, screens: 3, screensOf: { a: 3 }, findings, unchecked: {}, gaps: [] });

test('the report lists waived findings, and expired and unused waivers', () => {
  const discount = finding('cart/amounts-line-up (align)', 'cart-discount');
  const { findings, ...waivers } = applyWaivers([discount], [waiver(), waiver({ rule: 'overlap', until: '2026-01-01' }), waiver({ on: 'cart-total' })], today);
  const page = renderReport(info, { ...report(findings), waivers });
  assert.match(page.split('\n')[0]!, /Layout: no problems/);
  assert.match(page, /Waived: 1 waived finding, 1 expired waiver, 1 unused waiver/);
  assert.match(page, /`cart-discount` are wrong \(cart\/amounts-line-up \(align\)\): redesigned soon, until 2027-01-31/);
  assert.match(page, /The waiver for overlap on cart-discount expired on 2026-01-01/);
  assert.match(page, /The waiver for cart\/amounts-line-up on cart-total matched no finding/);
});

test('detection ignores waivers, and lists what they would waive', () => {
  const alarm = finding('cart/amounts-line-up (align)', 'cart-discount');
  const withBugs = { info, report: report([], []) };
  const withoutBugs = { info, report: report([alarm]) };
  const { page, ok } = renderDetection(withBugs, withoutBugs, {}, [waiver()], today);
  assert.equal(ok, false);
  assert.match(page, /False alarms: 1/);
  assert.match(page, /Waived: 1 waived finding \(in the run without bugs, still counted here\)/);
});

/** Runs the CLI on a run of one sample screen, with these waivers. */
function cli(command: string, waivers: string, sample = 'android-product-all-bugs') {
  const dir = mkdtempSync(join(tmpdir(), 'layout-waivers-'));
  try {
    const { snapshot } = loadSample(sample);
    writeFileSync(join(dir, 'a.jsonl'), JSON.stringify({ version: 2, attemptId: 'a', step: 0, before: 'tap', settled: true, snapshot }));
    writeFileSync(join(dir, 'run.json'), JSON.stringify({ bugs: [], tests: { a: { title: 'shop', file: 'shop.e2e.ts', status: 'passed', durationMs: 1 } } }));
    writeFileSync(join(dir, 'waivers.yaml'), waivers);
    const args = command === 'validate' ? [] : [dir];
    const result = spawnSync('node', ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', `${root}src/cli.ts`, command, ...args, '--waivers', join(dir, 'waivers.yaml')], { encoding: 'utf8' });
    return { code: result.status, out: result.stdout + result.stderr, findings: command === 'validate' ? undefined : (JSON.parse(readFileSync(join(dir, 'findings.json'), 'utf8')) as RunReport).findings };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const until = '2027-01-31';

test('check passes when waivers cover every finding, and lists them as waived', () => {
  const all = cli('check', '[]');
  assert.equal(all.code, 1);
  assert.ok(all.findings!.length > 1);
  // One waiver for each finding, on its first element; JSON keeps the quotes of a text element's name.
  const waivers = [...new Set(all.findings!.map(({ rule, elements }) => JSON.stringify({ rule, on: Object.keys(elements)[0]!, why: 'accepted', until })))];
  const waived = cli('check', waivers.map((w) => `- ${w}`).join('\n'));
  assert.equal(waived.code, 0, waived.out);
  assert.match(waived.out, new RegExp(`0 findings, ${all.findings!.length} waived`));
  assert.match(waived.out, /~ waived: /);
  // The rules still ran: what they found is in findings.json, which detection would read.
  assert.equal(waived.findings!.length, all.findings!.length);
});

test('check fails on a waiver that matched nothing', () => {
  const { code, out } = cli('check', yaml({ rule: 'overlap', on: 'nothing-here', why: 'x', until }), 'cart-full-discount');
  assert.equal(code, 1);
  assert.match(out, /the waiver for overlap on nothing-here \(until 2027-01-31\) matched no finding/);
});

test('validate refuses a waiver for a rule there is not', () => {
  const { code, out } = cli('validate', yaml({ rule: 'cart/no-such-rule', on: 'cart-total', why: 'x', until }));
  assert.equal(code, 1);
  assert.match(out, /names no rule there is/);
  assert.equal(cli('validate', yaml({ rule: 'cart/summary-column', on: 'cart-total', why: 'x', until })).code, 0);
});
