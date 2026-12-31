import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkRun, checkTree, loadDesign, loadSpecs, type RunReport, type Spec, type UiNode } from '@layout-oracle/core';

import type { RawNode } from '../src/capture/format.ts';
import { agentDeviceAdapter, toTree, type RawSnapshot } from '../src/index.ts';

/** The folder with the shop's own files, which these tests read. The packages do not know it. */
export const SHOP = new URL('../../../apps/shop/e2e/layout/', import.meta.url).pathname;
export const design = await loadDesign(`${SHOP}design.yaml`);
const shopSpecs = loadSpecs(`${SHOP}specs`, design);

/** The elements of a capture in its UI tree, each parent before its children. */
export function elementsOf(snapshot: RawSnapshot): UiNode[] {
  const all = (node: UiNode): UiNode[] => [node, ...(node.children ?? []).flatMap(all)];
  return all(toTree(snapshot).root);
}

/** Every finding on a capture, as `rule: elements`. */
export const findings = (snapshot: RawSnapshot, specs: Spec[] = shopSpecs) =>
  checkTree(toTree(snapshot), { design, specs, scrolledSinceFocus: false }).findings.map((f) => `${f.rule}: ${Object.keys(f.elements).join(', ')}`);

/** A node of agent-device. Boxes are x, y, width, height, and 0 as the parent is the application. */
export type Drawn = [kind: string, label: string, box: number[], parent?: number, id?: string, more?: Partial<RawNode>];

/** An iOS capture of its own, for layouts the shop does not have. */
export const drawn = (...nodes: Drawn[]): RawSnapshot => ({
  nodes: ([['application', '', [0, 0, 402, 874]], ...nodes] as Drawn[]).map(([kind, label, [x, y, width, height], parentIndex = 0, identifier, more], index) => ({
    index, kind, label, rect: { x: x!, y: y!, width: width!, height: height! }, ...(index ? { parentIndex } : {}), ...(identifier ? { identifier } : {}), ...more,
  })),
});

/** An Android capture of its own. Boxes are in dp here, and saved in pixels, two for each dp. */
export const drawnOnAndroid = (...nodes: Drawn[]): RawSnapshot => ({
  appBundleId: 'shop',
  androidSnapshot: { pixelDensity: 2 },
  nodes: drawn(...nodes).nodes.map(({ rect, ...node }) => ({
    ...node, ...(node.index ? {} : { kind: 'group' }), bundleId: 'shop', rect: { x: rect!.x * 2, y: rect!.y * 2, width: rect!.width * 2, height: rect!.height * 2 },
  })),
});

/** Checks a run of one test with these captures. `info` is what run.json says besides the test. */
export function checkCaptures(captures: object[], options: { specs?: Spec[]; appName?: string } = {}, info: object = {}): RunReport {
  const dir = mkdtempSync(join(tmpdir(), 'layout-captures-'));
  try {
    writeFileSync(join(dir, 'a.jsonl'), captures.map((capture, step) => JSON.stringify({ version: 2, attemptId: 'a', step, before: 'tap', settled: true, ...capture })).join('\n'));
    writeFileSync(join(dir, 'run.json'), JSON.stringify({ bugs: [], tests: { a: { title: 'form', file: 'form.e2e.ts', status: 'passed', durationMs: 1 } }, ...info }));
    return checkRun(dir, agentDeviceAdapter, { design, ...options });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
