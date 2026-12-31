import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';

import { fields, validateTree, type UiTree } from '../ui-tree/index.ts';

/** Bump when the meaning of a record or a tree changes. */
export const UI_TREE_VERSION = 1;

/** Where a run keeps its UI trees: one `<attempt id>.jsonl` for each test attempt. */
export const TREES_DIR = 'ui-tree';

/** `run.json`: what ran. Whoever captures a run writes it, whatever the source. */
export interface RunInfo {
  /** The adapter that reads the raw captures, by its `source`. Runs from before there were several do not have it. */
  source?: string;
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

/** One step of a test: the screen right before an action. One line of `ui-tree/<attempt id>.jsonl`. */
interface Step {
  readonly version: typeof UI_TREE_VERSION;
  readonly attemptId: string;
  /** Order within the attempt, from 0. */
  readonly step: number;
  /** What was about to happen, such as `tap` or `end`. */
  readonly before: string;
}

export interface UiScreen extends Step {
  readonly tree: UiTree;
  /** The picture of the screen, a file in the run's directory. */
  readonly screenshot?: string;
  /**
   * Whether the test scrolled since the focused field got the focus or text,
   * so the field may have been somewhere else while it was typed in. Missing
   * is that the source does not know.
   */
  readonly scrolledSinceFocus?: boolean;
}

/** A step without a tree, and why. Kept, so a gap never looks like a pass. */
export interface UiGap extends Step {
  readonly gap: string;
}

export type UiRecord = UiScreen | UiGap;

export function readRunInfo(dir: string): RunInfo {
  const file = join(dir, 'run.json');
  const info = JSON.parse(readFileSync(file, 'utf8')) as RunInfo | null;
  if (typeof info?.tests !== 'object' || info.tests === null) throw new Error(`${file}: needs "tests", with the test of each attempt`);
  return info;
}

/** Throws when a value is no record of a screen in this run, with what is wrong and where. */
export function validateRecord(value: unknown, { tests }: RunInfo): asserts value is UiRecord {
  const { version, attemptId, step, before, tree, gap, screenshot, scrolledSinceFocus } = fields(value, 'the record', ['version', 'attemptId', 'step', 'before', 'tree', 'gap', 'screenshot', 'scrolledSinceFocus']);
  const at = `attempt ${JSON.stringify(attemptId)}, step ${JSON.stringify(step)}`;
  const fail = (message: string): never => {
    throw new Error(`${at}: ${message}`);
  };
  if (version !== UI_TREE_VERSION) fail(`UI tree version ${JSON.stringify(version)}, expected ${UI_TREE_VERSION}`);
  if (typeof attemptId !== 'string' || !Object.hasOwn(tests, attemptId)) fail('attemptId is no attempt in run.json');
  if (/[/\\]|^\.\.?$/.test(attemptId as string)) fail('attemptId must do as the name of a file');
  if (!Number.isInteger(step) || (step as number) < 0) fail('step must be a whole number from 0');
  if (typeof before !== 'string') fail('before must be a string');
  if ((tree === undefined) === (gap === undefined)) fail('needs either a tree or a gap');
  if (gap !== undefined) {
    if (typeof gap !== 'string' || !gap) fail('gap must say why there is no tree');
    if (screenshot !== undefined || scrolledSinceFocus !== undefined) fail('a gap has no screenshot and no scrolledSinceFocus');
    return;
  }
  if (screenshot !== undefined && (typeof screenshot !== 'string' || !screenshot)) fail('screenshot must be the name of a file');
  if (scrolledSinceFocus !== undefined && typeof scrolledSinceFocus !== 'boolean') fail('scrolledSinceFocus must be true or false');
  try {
    validateTree(tree);
  } catch (error) {
    fail((error as Error).message);
  }
}

/** Saves the UI trees of a run in its directory, to look at. Those of an earlier translation go. No check reads them. */
export function writeTrees(dir: string, records: readonly UiRecord[]) {
  const trees = join(dir, TREES_DIR);
  rmSync(trees, { recursive: true, force: true });
  mkdirSync(trees);
  const lines = new Map<string, string[]>();
  for (const record of records) {
    const own = lines.get(record.attemptId) ?? [];
    lines.set(record.attemptId, own);
    own.push(`${JSON.stringify(record)}\n`);
  }
  for (const [id, own] of lines) writeFileSync(join(trees, `${id}.jsonl`), own.join(''));
}

/** Reads the UI trees of a run that was translated, checked against the format. */
export function readTrees(dir: string): { info: RunInfo; records: UiRecord[] } {
  const info = readRunInfo(dir);
  const trees = join(dir, TREES_DIR);
  if (!existsSync(trees)) throw new Error(`${dir} has no ${TREES_DIR} directory: translate the run first`);
  const records = readdirSync(trees)
    .filter((file) => file.endsWith('.jsonl') && info.tests[basename(file, '.jsonl')])
    .sort()
    .flatMap((file) =>
      readFileSync(join(trees, file), 'utf8').split('\n').filter(Boolean).map((line, i) => {
        const record: unknown = JSON.parse(line);
        try {
          validateRecord(record, info);
        } catch (error) {
          throw new Error(`${join(trees, file)}:${i + 1}: ${(error as Error).message}`);
        }
        return record;
      }),
    );
  return { info, records };
}
