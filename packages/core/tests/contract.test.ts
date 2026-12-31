import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { checkRun, checkTree, type UiNode, type UiTree } from '../src/index.ts';
import { adapterOf, design, treeOf, type Shown } from './helpers.ts';

/**
 * What the core promises to any adapter, for facts that agent-device can't give: cuts at the left and the bottom, and
 * what lies on top. Only the public exports, and trees with one fact each.
 */

/** What the automatic checks say of a screen of 400 × 800 from a source that is no phone. */
const said = (shown: Shown[], more: Partial<UiTree> = {}) => {
  const tree = treeOf(shown, { platform: 'web', ...more });
  return checkTree({ ...tree, root: { ...tree.root, rect: { x: 0, y: 0, width: 400, height: 800 } } }, { design }).findings
    .map(({ rule, message, data }) => ({ rule, message, data }));
};
const rules = (...args: Parameters<typeof said>) => said(...args).map(({ rule }) => rule);

for (const [what, box, clippedEdges, message, data] of [
  ['right', [350, 300, 50, 40], ['right'], 'pay is cut off at the side of the screen, with 50 pt showing', { showing: 50 }],
  ['left', [0, 300, 50, 40], ['left'], 'pay is cut off at the side of the screen, with 50 pt showing', { showing: 50 }],
  ['bottom', [50, 760, 100, 40], ['bottom'], 'pay is cut off at the bottom of the screen, with 40 pt showing', { showingHeight: 40 }],
  ['right and bottom', [350, 760, 50, 40], ['right', 'bottom'], 'pay is cut off at the side and the bottom of the screen, with 50 × 40 pt showing', { showing: 50, showingHeight: 40 }],
] as [string, number[], UiNode['clippedEdges'], string, object][]) {
  test(`a control that is cut at the ${what} is off-screen, also when the source can't say how far it goes on`, () => {
    assert.deepEqual(said([['button', 'Pay', box, 0, 'pay', { clippedEdges: clippedEdges! }]]), [{ rule: 'off-screen', message, data }]);
  });
}

test('what is known of one edge and unknown of the other are both said', () => {
  assert.deepEqual(said([['button', 'Pay', [350, 760, 70, 40], 0, 'pay', { clippedEdges: ['bottom'] }]]), [
    { rule: 'off-screen', message: 'pay runs 20 pt past the side of the screen and is cut off at the bottom, with 40 pt showing', data: { past: 20, showingHeight: 40 } },
  ]);
  assert.deepEqual(said([['button', 'Pay', [350, 780, 50, 40], 0, 'pay', { clippedEdges: ['right'] }]]), [
    { rule: 'off-screen', message: 'pay runs 20 pt past the bottom of the screen and is cut off at the side, with 50 pt showing', data: { below: 20, showing: 50 } },
  ]);
});

test('a cut at the bottom is fine where the element can still come into view, or where the screen is not what cut it', () => {
  const pay = (y: number, parent = 0): Shown => ['button', 'Pay', [50, y, 100, 40], parent, 'pay', { clippedEdges: ['bottom'] }];
  assert.deepEqual(rules([['scroll-area', '', [0, 0, 400, 800]], pay(760, 1)]), [], 'in a list');
  assert.deepEqual(rules([['sheet', '', [0, 500, 400, 300]], pay(760, 1)]), [], 'in a sheet that can be dragged up');
  assert.deepEqual(rules([['group', '', [0, 100, 400, 200]], pay(260, 1)]), [], 'by a view in the middle of the screen');
});

for (const [what, coveredBy, found] of [
  ['missing, so nothing is known', undefined, ['overlap']],
  ['empty, so nothing lies on it', [], []],
  ['a name, so the window covers it', ['ok'], []],
] as [string, string[] | undefined, string[]][]) {
  test(`overlap of a page and a window over it, with a coveredBy that is ${what}`, () => {
    const page: Shown = ['button', 'Pay', [16, 400, 370, 48], 0, 'pay', coveredBy ? { coveredBy } : {}];
    const ok = (parent: number): Shown => ['button', 'OK', [16, 400, 370, 48], parent, 'ok'];
    assert.deepEqual(rules([page, ['window', '', [0, 300, 400, 300]], ok(2)]), found);
    assert.deepEqual(rules([page, ok(0)]), ['overlap'], 'on one page, two controls in one place are always a bug');
  });
}

test('a check of a run gets everything from the adapter, and writes nothing', () => {
  const dir = mkdtempSync(join(tmpdir(), 'layout-contract-'));
  try {
    writeFileSync(join(dir, 'run.json'), JSON.stringify({ source: 'fake', bugs: [], tests: { a: { title: 'pay', file: '', status: 'passed', durationMs: 1 } } }));
    const tree = treeOf([['button', 'Pay', [0, 300, 50, 40], 0, 'pay', { clippedEdges: ['left'] }]], { platform: 'web' });
    const report = checkRun(dir, adapterOf([{ version: 1, attemptId: 'a', step: 0, before: 'tap', tree }]), { design });
    assert.deepEqual(report.findings.map(({ rule }) => rule), ['off-screen']);
    assert.ok(!existsSync(join(dir, 'ui-tree')));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
