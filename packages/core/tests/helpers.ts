import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { UiAdapter, UiNode, UiRecord, UiRole, UiTree } from '../src/index.ts';
import { checkRun, type CheckOptions, type RunReport } from '../src/layout/check.ts';
import { loadDesign } from '../src/layout/design.ts';
import { loadSample } from '../src/samples.ts';
import { toScreen } from '../src/layout/screen.ts';

/** The folder with the shop's own files, which these tests read. The packages do not know it. */
export const SHOP = new URL('../../../e2e/layout/', import.meta.url).pathname;
export const design = await loadDesign(`${SHOP}design.yaml`);

/** A sample as the rules see it. */
export const screenOf = (sample: string) => toScreen(loadSample(sample).tree, false);

/** What an element is, or `scroll-area` for a view that scrolls. */
export type Shown = [role: UiRole | 'scroll-area', text: string, box: number[], parent?: number, testId?: string];

/** A tree of its own, for layouts the shop does not have. Boxes are x, y, width, height, and 0 as the parent is the screen. */
export function treeOf(shown: Shown[], more: Partial<UiTree> = {}): UiTree {
  const all: Shown[] = [['group', '', [0, 0, 402, 874]], ...shown];
  const node = (at: number): UiNode => {
    const [role, text, [x, y, width, height], , testId] = all[at]!;
    const children = all.flatMap(([, , , parent = 0], i) => (i && parent === at ? [node(i)] : []));
    return {
      ...(role === 'scroll-area' ? { role: 'group', scroll: { axis: 'vertical' } } : { role }),
      ...(testId ? { testId } : {}),
      ...(text ? { text } : {}),
      rect: { x: x!, y: y!, width: width!, height: height! },
      ...(children.length ? { children } : {}),
    };
  };
  return { platform: 'ios', root: node(0), ...more };
}

/** An adapter that has these records, whatever the run. */
export const adapterOf = (records: readonly UiRecord[]): UiAdapter => ({ source: 'fake', translateRun: () => records });

export type Captured = Pick<Extract<UiRecord, { tree: UiTree }>, 'tree' | 'screenshot' | 'scrolledSinceFocus'>;

/** Checks a run of one test that showed these screens. */
export function checkScreens(screens: Captured[], options: Partial<CheckOptions> = {}, title = 'shop'): RunReport {
  const dir = mkdtempSync(join(tmpdir(), 'layout-core-'));
  try {
    writeFileSync(join(dir, 'run.json'), JSON.stringify({ source: 'fake', bugs: [], tests: { a: { title, file: 'shop.e2e.ts', status: 'passed', durationMs: 1 } } }));
    return checkRun(dir, adapterOf(screens.map((screen, step) => ({ version: 1, attemptId: 'a', step, before: 'tap', ...screen }))), { design, ...options });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
