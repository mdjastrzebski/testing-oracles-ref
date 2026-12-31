import type { AdapterOptions, UiAdapter } from './adapter.ts';
import { readRunInfo, validateRecord, writeTrees } from './format.ts';

/** Translates a run through the adapter, and saves the UI trees in the run's directory. Those of an earlier translation go. */
export function translateRun(dir: string, adapter: UiAdapter, options: AdapterOptions = {}): void {
  const info = readRunInfo(dir);
  if (info.source !== undefined && info.source !== adapter.source) throw new Error(`${dir}: the run is from "${info.source}", and the adapter is for "${adapter.source}"`);
  const records = adapter.translateRun({ dir, info }, options);
  // All of them first, so a record that is wrong leaves no half of a run.
  for (const record of records) {
    try {
      validateRecord(record, info);
    } catch (error) {
      throw new Error(`${dir}: the adapter "${adapter.source}" gave a record that is not valid: ${(error as Error).message}`);
    }
  }
  writeTrees(dir, records);
}
