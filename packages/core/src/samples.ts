import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

import { validateTree, type UiNode, type UiTree } from './ui-tree/index.ts';

/**
 * One screen kept in the repo to test the rules with. It is not a baseline: no app run is compared with it.
 * The adapters keep the raw captures, and `bun run sample` writes both.
 */
export interface Sample {
  readonly test: string;
  readonly bugs: readonly string[];
  /** As in a run. */
  readonly scrolledSinceFocus: boolean;
  readonly tree: UiTree;
}

const file = (name: string) => new URL(`../samples/${name}.json`, import.meta.url).pathname;

export const sampleNames = () => readdirSync(new URL('../samples', import.meta.url)).map((one) => one.replace('.json', ''));

export function loadSample(name: string): Sample {
  const sample = JSON.parse(readFileSync(file(name), 'utf8')) as Sample;
  validateTree(sample.tree);
  return sample;
}

export function saveSample(name: string, sample: Sample): string {
  writeFileSync(file(name), formatSample(sample));
  return file(name);
}

/** JSON with one node per line, so a diff shows which elements changed. */
export function formatSample({ tree: { root, ...tree }, ...sample }: Sample): string {
  const line = ({ children = [], ...node }: UiNode, indent: string): string => {
    const own = JSON.stringify(node);
    if (!children.length) return indent + own;
    return `${indent}${own.slice(0, -1)},"children":[\n${children.map((child) => line(child, `${indent} `)).join(',\n')}]}`;
  };
  return `${JSON.stringify(sample).slice(0, -1)},\n"tree":${JSON.stringify(tree).slice(0, -1)},"root":\n${line(root, '')}}}\n`;
}
