import type { AdapterOptions, UiAdapter } from './adapter.ts';
import { readRunInfo, validateRecord, type RunInfo, type UiRecord } from './format.ts';

/** Translates a run through the adapter, and checks what it gives. It writes nothing: `writeTrees` saves the records. */
export function translateRun(dir: string, adapter: UiAdapter, options: AdapterOptions = {}): { info: RunInfo; records: readonly UiRecord[] } {
  const info = readRunInfo(dir);
  if (info.source !== undefined && info.source !== adapter.source) throw new Error(`${dir}: the run is from "${info.source}", and the adapter is for "${adapter.source}"`);
  const records = adapter.translateRun({ dir, info }, options);
  for (const record of records) {
    try {
      validateRecord(record, info);
    } catch (error) {
      throw new Error(`${dir}: the adapter "${adapter.source}" gave a record that is not valid: ${(error as Error).message}`);
    }
  }
  return { info, records };
}
