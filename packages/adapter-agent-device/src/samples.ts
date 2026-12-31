import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { readRunInfo } from '@layout-oracle/core';

import { readCaptures, trustedTextSize, type RawSnapshot } from './capture/format.ts';

/** One capture kept in the repo to test the translation with, and through its UI tree in the core package, the rules. It is not a baseline: no app run is compared with it. */
export interface Sample {
  /** The capture version it was saved from. Old samples do not have it, and are version 1. */
  version?: number;
  test: string;
  bugs: string[];
  /** As in the capture. */
  scrolled?: boolean;
  snapshot: RawSnapshot;
}

const path = (name: string) => new URL(`../samples/${name}.json`, import.meta.url).pathname;

export const sampleNames = () => readdirSync(new URL('../samples', import.meta.url)).map((file) => file.replace('.json', ''));

export function loadSample(name: string): Sample {
  const sample = JSON.parse(readFileSync(path(name), 'utf8')) as Sample;
  return { ...sample, snapshot: trustedTextSize(sample.snapshot, sample.version) };
}

/** Copies a screen from a run, without the parts that change on every run. Nodes keep their layout fields. */
export function saveSample(dir: string, title: string, step: number, name: string): string {
  const info = readRunInfo(dir);
  const records = readCaptures({ dir, info });
  const record = records.find((r) => r.step === step && info.tests[r.attemptId]!.title.includes(title));
  if (!record || !('snapshot' in record)) throw new Error(`${dir} has no screen at step ${step} of "${title}"`);
  const { nodes, viewport, keyboard, appBundleId, androidSnapshot, coordinates, textSize } = record.snapshot;
  const fields = nodes.map((node) => {
    const { ref: _ref, pid: _pid, ...rest } = node as typeof node & { ref?: string; pid?: number };
    return JSON.stringify(rest);
  });
  const head = JSON.stringify({ version: record.version, test: info.tests[record.attemptId]!.title, bugs: info.bugs, ...(record.scrolled ? { scrolled: true } : {}) }).slice(1, -1);
  const around = JSON.stringify({
    viewport,
    keyboard,
    ...(textSize ? { textSize } : {}),
    ...(androidSnapshot ? { appBundleId, androidSnapshot: { pixelDensity: androidSnapshot.pixelDensity } } : {}),
    ...(coordinates?.unit ? { coordinates: { unit: coordinates.unit } } : {}),
  }).slice(1, -1);
  // One node per line, so a diff shows which elements changed.
  writeFileSync(path(name), `{${head},\n"snapshot":{${around ? `${around},` : ''}"nodes":[\n${fields.join(',\n')}\n]}}\n`);
  return path(name);
}
