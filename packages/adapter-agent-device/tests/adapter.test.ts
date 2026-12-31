import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { validateTree, type AdapterOptions, type UiRecord, type UiTree } from '@layout-oracle/core';

import { layoutOracleReporter } from '../src/capture/with-layout-oracle.ts';
import { agentDeviceAdapter, toTree, type RawSnapshot } from '../src/index.ts';
import { loadSample, sampleNames } from '../src/samples.ts';
import { checkCaptures, drawn, drawnOnAndroid, elementsOf, type Drawn } from './helpers.ts';

/** What the adapter gives for a run of one test with these captures. */
function translate(captures: object[], options: AdapterOptions = {}): readonly UiRecord[] {
  const dir = mkdtempSync(join(tmpdir(), 'layout-adapter-'));
  try {
    writeFileSync(join(dir, 'a.jsonl'), captures.map((capture, step) => JSON.stringify({ version: 2, attemptId: 'a', step, before: 'tap', settled: true, ...capture })).join('\n'));
    const info = { bugs: [], tests: { a: { title: 'form', file: 'form.e2e.ts', status: 'passed', durationMs: 1 } } };
    const records = agentDeviceAdapter.translateRun({ dir, info }, options);
    assert.deepEqual(readdirSync(dir), ['a.jsonl'], 'an adapter writes no files');
    return records;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const screen = (record: UiRecord | undefined) => {
  assert.ok(record && 'tree' in record, 'the record should have a tree');
  return record;
};
const page: Drawn = ['button', 'Pay', [16, 100, 370, 48], 0, 'pay'];

test('a capture becomes a record of its step, with its screenshot', () => {
  const [record] = translate([{ snapshot: drawn(page), scrolled: true, screenshot: 'a-0.png' }]);
  assert.deepEqual(record, {
    version: 1, attemptId: 'a', step: 0, before: 'tap', screenshot: 'a-0.png', scrolledSinceFocus: true,
    tree: {
      platform: 'ios',
      drawOrder: 'approximate',
      root: { role: 'group', rect: { x: 0, y: 0, width: 402, height: 874 }, children: [{ role: 'button', testId: 'pay', text: 'Pay', rect: { x: 16, y: 100, width: 370, height: 48 } }] },
    },
  });
});

test('a capture that shows no screen of the app at rest becomes a gap that says why', () => {
  const app = (label: string): RawSnapshot => ({ nodes: drawn(page).nodes.map((node, i) => (i ? node : { ...node, label })) });
  const android = loadSample('android-cart').snapshot;
  const pushed = drawn(['other', '', [-120, 0, 402, 874]], ['other', '', [0, 0, 402, 874]]);
  const records = translate(
    [{ error: 'Error: no device', settled: undefined }, { settled: false, snapshot: drawn(page) }, { snapshot: pushed }, { snapshot: app('Maps') }, { snapshot: app('Shop') }, { snapshot: { nodes: [{ index: 0, kind: 'application' }] } }, { snapshot: { ...android, appBundleId: 'other.app' } }, { snapshot: { nodes: android.nodes, androidSnapshot: {} } as RawSnapshot }],
    { appName: 'Shop' },
  );
  assert.deepEqual(records.map((record) => ('gap' in record ? record.gap : 'a tree')), [
    'Error: no device',
    'the screen never came to rest',
    'a screen was still being pushed',
    'the screen belongs to Maps, expected Shop',
    'a tree',
    'the capture has no application node with a box',
    'the capture has no window of the app',
    'the Android capture does not say its pixel density',
  ]);
  assert.ok(screen(translate([{ snapshot: app('Maps') }])[0]), 'without a name every app counts');
});

test('old captures miss values, and are read as before', () => {
  const [ios, android] = [drawn(page), loadSample('android-cart').snapshot];
  const { textSize: _, ...unsized } = android;
  const [missing, scaled, untrusted, named, sized] = translate([
    { snapshot: ios }, { snapshot: unsized }, { version: 1, snapshot: { ...ios, textSize: 'large' } }, { snapshot: { ...ios, textSize: 'accessibility-medium' } }, { snapshot: { ...android, textSize: '1.5' } },
  ]).map(screen);
  assert.equal(missing!.scrolledSinceFocus, false);
  assert.ok(!('screenshot' in missing!));
  assert.ok(!('textScale' in missing!.tree));
  assert.equal(scaled!.tree.textScale, 1, 'Android');
  assert.ok(!('textScale' in untrusted!.tree), 'iOS before capture version 2');
  assert.equal(named!.tree.textScale, 1.786);
  assert.equal(sized!.tree.textScale, 1.5);
});

test('a run from before there were several sources gives the same keyboard findings', () => {
  const snapshot = {
    ...drawn(['scroll-area', '', [0, 100, 402, 1200]], ['text-field', 'CVC', [16, 600, 370, 44], 1, 'cvc', { focused: true }]),
    keyboard: { kind: 'visible', frame: { x: 0, y: 563, width: 402, height: 311 } },
  };
  const covered = (capture: object, info?: object) =>
    checkCaptures([{ version: 1, snapshot, ...capture }], {}, info).findings.filter(({ rule }) => rule === 'under-keyboard').map(({ elements }) => Object.keys(elements));
  assert.deepEqual(covered({}), [['cvc', '$keyboard']]);
  assert.deepEqual(covered({ scrolled: false }, { source: 'agent-device' }), [['cvc', '$keyboard']]);
  assert.deepEqual(covered({ scrolled: true }), []);
});

test('coveredBy is only there under a system sheet, on every element, and never empty', () => {
  for (const name of sampleNames()) assert.ok(elementsOf(loadSample(name).snapshot).every((element) => !('coveredBy' in element)), name);
  const alert = (y: number) => drawn(page, ['application', 'Springboard', [0, 0, 402, 874]], ['text', 'Allow notifications?', [60, y, 280, 20], 2]);
  const elements = elementsOf(alert(400));
  assert.deepEqual(elements.map(({ testId, coveredBy }) => [testId, coveredBy]), [[undefined, ['a system sheet']], ['pay', ['a system sheet']]]);
  assert.ok(elementsOf(alert(900)).every((element) => !('coveredBy' in element)), 'the sheet is below the screen');
});

test('the order of iOS is only about the draw order, and stays as it is', () => {
  const corner = drawn(['button', 'X', [40, 200, 20, 20], 0, 'corner'], ['other', '', [40, 200, 100, 60], 0, 'card']);
  assert.equal(toTree(corner).drawOrder, 'approximate');
  assert.deepEqual(elementsOf(corner).slice(1).map(({ testId }) => testId), ['corner', 'card']);
  assert.equal(toTree(loadSample('android-cart').snapshot).drawOrder, undefined);
});

test('a number that JSON cannot hold counts as 0, and does not stop the run', () => {
  const snapshot = drawn(page, ['text', 'Total', [16, 300, 100, 20], 0, 'total']);
  snapshot.nodes.at(-1)!.rect = { x: null, y: null, width: 0, height: 0 } as unknown as { x: number; y: number; width: number; height: number };
  const [record] = translate([{ snapshot }]);
  assert.ok('tree' in record!);
  assert.deepEqual(record.tree.root.children!.at(-1)!.rect, { x: 0, y: 0, width: 0, height: 0 });
});

test('android: what a scroll view or the screen cuts has the edge that is not real', () => {
  const edges = (id: string, ...nodes: Drawn[]) => elementsOf(drawnOnAndroid(...nodes)).find(({ testId }) => testId === id)!.clippedEdges;
  assert.deepEqual(edges('size-44', ['button', '44', [366, 300, 36, 36], 0, 'size-44']), ['right']);
  assert.deepEqual(edges('size-45', ['button', '45', [422, 300, 0, 36], 0, 'size-45']), ['right'], 'completely past the side');
  assert.equal(edges('size-43', ['button', '43', [310, 300, 48, 36], 0, 'size-43']), undefined);
  assert.equal(edges('all', ['button', 'All', [0, 300, 402, 36], 0, 'all']), undefined, 'as wide as the screen');
  const inList = (y: number, more: object) => edges('line', ['scroll-area', '', [0, 100, 402, 500], 0, 'list', more], ['group', '', [16, y, 370, 10], 1, 'line']);
  assert.deepEqual(inList(590, { hiddenContentBelow: true }), ['bottom']);
  assert.equal(inList(590, { hiddenContentBelow: false }), undefined);
  assert.deepEqual(inList(100, { hiddenContentAbove: true }), ['top']);
  assert.equal(inList(100, { hiddenContentAbove: false }), undefined);
  const inRow = (x: number) => edges('chip', ['scroll-area', '', [0, 100, 402, 36], 0, '', { type: 'android.widget.HorizontalScrollView' }], ['button', 'Shoes', [x, 100, 60, 36], 1, 'chip']);
  assert.deepEqual([inRow(0), inRow(100), inRow(342)], [['left'], undefined, ['right']]);
});

test('each kind has a role, and one it does not know is a group', () => {
  const kinds = ['text', 'image', 'button', 'link', 'switch', 'slider', 'radiobutton', 'checkbox', 'text-field', 'search-field', 'text-view', 'securetextfield', 'navigation-bar', 'toolbar', 'constructor'];
  const roles = elementsOf(drawn(...kinds.map((kind, i): Drawn => [kind, '', [0, i * 50, 100, 40]]))).slice(1).map(({ role }) => role);
  assert.deepEqual(roles, ['text', 'image', 'button', 'control', 'control', 'control', 'control', 'control', 'text-field', 'text-field', 'text-field', 'password-field', 'header', 'group', 'group']);
});

test('every kept capture gives a valid tree', () => {
  for (const name of sampleNames()) validateTree(toTree(loadSample(name).snapshot) satisfies UiTree);
});

test('the reporter writes the source of the run in run.json', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'layout-reporter-'));
  try {
    const report = { run: { status: 'passed', durationMs: 1, errors: [], results: [] } };
    const { onRunFinished } = layoutOracleReporter(dir, ['a-bug']) as unknown as { onRunFinished(event: object): Promise<unknown> };
    await onRunFinished({ report });
    const info = JSON.parse(readFileSync(join(dir, 'run.json'), 'utf8'));
    assert.equal(info.source, agentDeviceAdapter.source);
    assert.deepEqual(info.bugs, ['a-bug']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
