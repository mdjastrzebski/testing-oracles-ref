import { toTree } from '@layout-oracle/adapter-agent-device';
import * as raw from '@layout-oracle/adapter-agent-device/samples';
import { saveSample, type Sample } from '@layout-oracle/core/samples';

/** The UI tree of a capture that is kept for the tests. */
export function translateSample(name: string): Sample {
  const { test, bugs, scrolled = false, snapshot } = raw.loadSample(name);
  return { test, bugs, scrolledSinceFocus: scrolled, tree: toTree(snapshot) };
}

/** Keeps one screen of a run for the tests: its capture, and its UI tree. Gives the files. */
export const keepSample = (dir: string, title: string, step: number, name: string) => [raw.saveSample(dir, title, step, name), saveSample(name, translateSample(name))];

/** Translates every kept capture again, and says how many there are. */
export function translateSamples(): number {
  const names = raw.sampleNames();
  for (const name of names) saveSample(name, translateSample(name));
  return names.length;
}
