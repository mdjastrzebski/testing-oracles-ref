import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { checkRun, readTrees, translateRun, type AdapterOptions, type RawRun, type UiAdapter, type UiRecord } from '../src/index.ts';
import { writeTrees } from '../src/run/index.ts';
import { adapterOf, design, treeOf } from './helpers.ts';

/** Gives an empty run with the attempts `a` and `b` to a test. */
function withRun(use: (dir: string) => void, info: object = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'layout-run-'));
  const attempt = (title: string) => ({ title, file: 'shop.e2e.ts', status: 'passed', durationMs: 1 });
  try {
    writeFileSync(join(dir, 'run.json'), JSON.stringify({ source: 'fake', bugs: [], tests: { a: attempt('one'), b: attempt('two') }, ...info }));
    use(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const at = (attemptId: string, step: number) => ({ version: 1, attemptId, step, before: 'tap' }) as const;
const tree = treeOf([['button', 'Pay', [16, 100, 10, 10], 0, 'pay']]);

test('records are the same after they are saved and read, one file for each attempt', () => {
  const clear = { ...tree, root: { ...tree.root, coveredBy: [], children: [{ ...tree.root.children![0]!, coveredBy: ['a', 'b'], clippedEdges: ['left'] as const }] } };
  const records: UiRecord[] = [
    { ...at('a', 0), tree: clear, screenshot: 'a-0.png', scrolledSinceFocus: false },
    { ...at('a', 1), gap: 'the screen never came to rest' },
    { ...at('b', 0), tree },
  ];
  withRun((dir) => {
    writeTrees(dir, records);
    const read = readTrees(dir).records;
    assert.deepStrictEqual(read, records);
    assert.ok('tree' in read[0]! && Array.isArray(read[0].tree.root.coveredBy), 'an empty coveredBy stays an empty list');
    assert.ok('tree' in read[2]! && !('coveredBy' in read[2].tree.root), 'and a missing one stays missing');
    assert.equal(readFileSync(join(dir, 'ui-tree', 'a.jsonl'), 'utf8').trim().split('\n').length, 2);
    // A new translation replaces all of it.
    writeTrees(dir, records.slice(2));
    assert.ok(!existsSync(join(dir, 'ui-tree', 'a.jsonl')));
  });
});

test('checkRun gives the run and the options to the adapter, and checks what it returns', () => {
  const asked: { run: RawRun; options: AdapterOptions }[] = [];
  const adapter: UiAdapter = {
    source: 'fake',
    translateRun(run, options) {
      asked.push({ run, options });
      return [{ ...at('a', 0), tree }, { ...at('b', 0), gap: 'the screen belongs to Maps' }];
    },
  };
  withRun((dir) => {
    const report = checkRun(dir, adapter, { design, appName: 'Shop' });
    assert.equal(asked[0]!.run.dir, dir);
    assert.deepEqual(Object.keys(asked[0]!.run.info.tests), ['a', 'b']);
    assert.deepEqual(asked[0]!.options, { appName: 'Shop' });
    assert.deepEqual(report.findings.map(({ rule, elements }) => [rule, Object.keys(elements)]), [['touch-target', ['pay']]]);
    assert.deepEqual(report.gaps, ['two, step 0 (tap): the screen belongs to Maps']);
    assert.equal(report.screens, 1);
  });
});

test('an adapter for another source is an error, and a run without a source is for the caller to decide', () => {
  const records: UiRecord[] = [{ ...at('a', 0), tree }];
  withRun((dir) => {
    const message = /the run is from "browser", and the adapter is for "fake"/;
    assert.throws(() => translateRun(dir, adapterOf(records)), message);
    assert.throws(() => checkRun(dir, adapterOf(records), { design }), message);
    assert.ok(!existsSync(join(dir, 'ui-tree')));
  }, { source: 'browser' });
  withRun((dir) => {
    translateRun(dir, adapterOf(records));
    assert.equal(readTrees(dir).records.length, 1);
  }, { source: undefined });
});

for (const [what, record, message] of [
  ['another version', { ...at('a', 0), version: 2, tree }, /attempt "a", step 0: UI tree version 2, expected 1/],
  ['a tree that is wrong', { ...at('a', 3), tree: { ...tree, root: { ...tree.root, children: [{ role: 'link' }] } } }, /attempt "a", step 3: root\.children\[0\]\.role must be one of/],
  ['an attempt that did not run', { ...at('c', 0), tree }, /attempt "c", step 0: attemptId is no attempt in run\.json/],
  ['neither a tree nor a gap', at('a', 0), /needs either a tree or a gap/],
  ['a tree and a gap', { ...at('a', 0), tree, gap: 'moving' }, /needs either a tree or a gap/],
  ['a gap without a reason', { ...at('a', 0), gap: '' }, /gap must say why/],
  ['a step that is no number', { ...at('a', 0), step: 'one', tree }, /step must be a whole number/],
  ['a scrolledSinceFocus that is no boolean', { ...at('a', 0), tree, scrolledSinceFocus: 1 }, /scrolledSinceFocus must be true or false/],
  ['a field it does not know', { ...at('a', 0), tree, scrolled: true }, /does not know "scrolled"/],
] as const) {
  test(`a record with ${what} is an error that names the adapter, and nothing is saved`, () => {
    const records = [{ ...at('b', 0), tree }, record] as UiRecord[];
    withRun((dir) => {
      assert.throws(() => checkRun(dir, adapterOf(records), { design }), (error: Error) => {
        assert.match(error.message, /the adapter "fake" gave a record that is not valid/);
        assert.match(error.message, message);
        return true;
      });
      assert.ok(!existsSync(join(dir, 'ui-tree')));
    });
  });
}

test('a file of trees that was changed by hand is checked too', () => {
  withRun((dir) => {
    translateRun(dir, adapterOf([{ ...at('a', 0), tree }]));
    writeFileSync(join(dir, 'ui-tree', 'a.jsonl'), JSON.stringify({ ...at('a', 0), version: 9, tree }));
    assert.throws(() => readTrees(dir), /a\.jsonl:1: attempt "a", step 0: UI tree version 9, expected 1/);
  });
});
