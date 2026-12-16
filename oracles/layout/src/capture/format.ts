import { readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';

/**
 * Bump when the meaning of a capture changes. Captures keep agent-device's
 * answer as it came, so a better screen model can be run on old ones.
 */
export const CAPTURE_VERSION = 1;

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The fields of an agent-device node that the screen model reads. Captures hold all of them. */
export interface RawNode {
  index: number;
  parentIndex?: number;
  kind?: string;
  type?: string;
  identifier?: string;
  label?: string;
  value?: string;
  rect?: Rect;
  enabled?: boolean;
  focused?: boolean;
  /** iOS leaves these out when they are false. */
  selected?: boolean;
  checked?: boolean;
  /** Android only: the app that owns the node, whether it takes taps, and the role React Native gave it. */
  bundleId?: string;
  clickable?: boolean;
  roleDescription?: string;
  /** Android only, on a scroll view: whether there is more to scroll to. */
  hiddenContentAbove?: boolean;
  hiddenContentBelow?: boolean;
}

export interface RawSnapshot {
  nodes: RawNode[];
  viewport?: { width: number; height: number };
  keyboard?: { kind: string; frame?: Rect };
  appBundleId?: string;
  /** Only Android captures have it. Their boxes are in pixels. */
  androidSnapshot?: { pixelDensity?: number };
  /** The phone's text size setting, which the capture adds: a factor on Android, a category on iOS. */
  textSize?: string;
}

export interface Capture {
  version: number;
  attemptId: string;
  /** Order within the attempt, from 0. */
  step: number;
  /** What was about to happen, such as `tap` or `end`. */
  before: string;
  /** False when the screen was still moving when the capture gave up waiting. */
  settled: boolean;
  /**
   * Whether the test scrolled since the focused field got the focus or text,
   * so the field may have been somewhere else while it was typed in. Old
   * captures do not have it.
   */
  scrolled?: boolean;
  snapshot: RawSnapshot;
  /** The picture of the screen, a file next to the capture. Old captures have none, nor screens that were moving or changed while it was taken. */
  screenshot?: string;
}

/** A capture that could not be taken. Kept, so a gap never looks like a pass. */
export interface CaptureFailure {
  version: number;
  attemptId: string;
  step: number;
  before: string;
  error: string;
}

export type CaptureRecord = Capture | CaptureFailure;

export interface RunInfo {
  bugs: string[];
  /** Attempt id to the test that ran in it. */
  tests: Record<string, { title: string; file: string; status: string; durationMs: number; error?: string }>;
  /** The run as a whole. Old runs do not have it. */
  run?: {
    status: string;
    target: string;
    durationMs: number;
    /** What went wrong outside a test. */
    errors: string[];
    /** Selected tests that never started, with the reason. */
    notRun: { title: string; reason: string }[];
  };
}

/** Reads every capture of a run directory, one `<attempt id>.jsonl` per test attempt. */
export function readRun(dir: string): { info: RunInfo; records: CaptureRecord[] } {
  const info = JSON.parse(readFileSync(join(dir, 'run.json'), 'utf8')) as RunInfo;
  const records = readdirSync(dir)
    .filter((file) => file.endsWith('.jsonl') && info.tests[basename(file, '.jsonl')])
    .sort()
    .flatMap((file) => readFileSync(join(dir, file), 'utf8').split('\n').filter(Boolean))
    .map((line) => JSON.parse(line) as CaptureRecord);
  for (const { version } of records) {
    if (version !== CAPTURE_VERSION) throw new Error(`${dir}: capture version ${version}, expected ${CAPTURE_VERSION}`);
  }
  return { info, records };
}
