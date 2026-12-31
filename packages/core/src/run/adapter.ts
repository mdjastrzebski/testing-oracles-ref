import type { RunInfo, UiRecord } from './format.ts';

/** Turns what one source saved during a run into UI trees. Each adapter package exports one, and the caller picks it. */
export interface UiAdapter {
  /** The value of `source` in run.json. */
  readonly source: string;
  /** Reads the raw files of a run. It returns a record for each screen, in order, and writes nothing: the core checks and saves them. */
  translateRun(run: RawRun, options: AdapterOptions): readonly UiRecord[];
}

/** The directory of a run, with what its run.json says. */
export interface RawRun {
  readonly dir: string;
  readonly info: RunInfo;
}

export interface AdapterOptions {
  /** What the app calls itself. A screen of another app becomes a gap. Without it, every screen counts. */
  readonly appName?: string;
}
