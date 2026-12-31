import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import type { RunInfo } from '@layout-oracle/core';
import type { Page } from 'playwright';

import { CAPTURE_VERSION, SOURCE, type CaptureRecord, type RawPage } from './format.ts';
import { readPage } from './read-page.ts';

/** Reads what a page shows right now. It does not change the page. */
export const capturePage = (page: Page): Promise<RawPage> => page.evaluate(readPage);

export interface RunOptions {
  /** The planted bugs that are on. */
  bugs?: string[];
  /** Whether to save a picture of each screen too. The checks need it for colours that the page does not say, such as those of text over a photo. */
  screenshots?: boolean;
  /** How long to wait for a page to come to rest, in milliseconds. */
  timeout?: number;
}

export interface TestOf {
  title: string;
  file: string;
}

/** Saves the screen that a test sees. `before` is what the test does next, such as `scroll`. */
export type Capture = (before: string) => Promise<void>;

/** What writes down the screens of one attempt of a test. Neither rejects because of the page. */
export interface Recorder {
  capture: Capture;
  /** Writes down that a screen could not be saved, and why, so that the report says it. */
  miss: (before: string, why: string) => void;
}

/** How much longer than its timeout a capture may take, in milliseconds. It is for a page that does not answer at all. */
export const GRACE = 1000;

/** The time in which nothing may change on a page at rest, in milliseconds. */
const STILL = 100;

/**
 * Starts a run in a directory of its own, for the layout oracle to check. Each test gets the
 * function that saves a screen, and its last screen is saved when it ends:
 *
 *     const run = startRun('.layout/my-run');
 *     await run.test({ title: 'pays', file: 'pay.test.ts' }, page, async (capture) => {
 *       await capture('click');
 *       await page.getByTestId('pay').click();
 *     });
 */
export function startRun(dir: string, { bugs = [], ...options }: RunOptions = {}) {
  // Another worker or an earlier run wrote it, and its results would be lost.
  if (existsSync(join(dir, 'run.json'))) throw new Error(`${dir} already has a run. Delete it first, and give each worker a folder of its own, with testInfo.workerIndex in its name`);
  mkdirSync(dir, { recursive: true });
  const info: RunInfo = { source: SOURCE, bugs, tests: {} };
  const save = () => writeFileSync(join(dir, 'run.json'), JSON.stringify(info, null, 2));
  save();

  return {
    /** Runs a test and keeps its result. An error in it is thrown on. */
    async test({ title, file }: TestOf, page: Page, body: (capture: Capture) => Promise<void>): Promise<void> {
      const attemptId = `t${Object.keys(info.tests).length + 1}`;
      const { capture } = captureTo(dir, attemptId, page, options);
      const start = Date.now();
      const end = (status: string, error?: string) => {
        info.tests[attemptId] = { title, file, status, durationMs: Date.now() - start, ...(error === undefined ? {} : { error }) };
        save();
      };
      // Until it ends, so that a run that is cut short does not look like a pass.
      end('stopped');
      try {
        await body(capture);
        await capture('end');
        end('passed');
      } catch (error) {
        end('failed', (error as Error).message);
        throw error;
      }
    },
  };
}

/** Saves the screens of one attempt of a test in `<attempt id>.jsonl`. An older file of that name goes. */
export function captureTo(dir: string, attemptId: string, page: Page, { screenshots = false, timeout = 3000 }: Omit<RunOptions, 'bugs'> = {}): Recorder {
  const records: CaptureRecord[] = [];
  const next = (before: string) => ({ version: CAPTURE_VERSION, attemptId, step: records.length, before });
  // All of them each time, so that one that failed to be written comes with the next.
  const add = (record: CaptureRecord) => {
    records.push(record);
    writeFileSync(join(dir, `${attemptId}.jsonl`), records.map((one) => `${JSON.stringify(one)}\n`).join(''));
  };
  const read = async (before: string): Promise<CaptureRecord> => {
    const at = next(before);
    const { raw, settled } = await atRest(page, timeout);
    const screenshot = screenshots && settled ? `${attemptId}-${at.step}.png` : undefined;
    // As large as the viewport that was read, so without scroll bars.
    if (screenshot) await page.screenshot({ path: join(dir, screenshot), clip: { x: 0, y: 0, ...raw.viewport } });
    return { ...at, settled, page: raw, ...(screenshot ? { screenshot } : {}) };
  };
  const miss = (before: string, why: string) => add({ ...next(before), error: why });
  return {
    miss,
    capture: async (before) => {
      let record: CaptureRecord;
      try {
        record = await within(timeout + GRACE, read(before));
      } catch (error) {
        return miss(before, `the page could not be read: ${(error as Error).message.split('\n')[0]}`);
      }
      // One that was missed since then has taken the step.
      add({ ...record, step: records.length });
    },
  };
}

/** What a promise gives, if that comes in time. A page that is busy, or has a dialog open, does not answer. */
async function within<T>(ms: number, promise: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(`it did not answer in ${ms} ms`)), ms); });
  try {
    return await Promise.race([promise, late]);
  } finally {
    clearTimeout(timer);
  }
}

/** What a page shows once nothing on it changes any more, or what it shows when the time is up. */
async function atRest(page: Page, timeout: number): Promise<{ raw: RawPage; settled: boolean }> {
  const until = Date.now() + timeout;
  let last = await capturePage(page);
  for (;;) {
    await sleep(STILL);
    const raw = await capturePage(page);
    if (JSON.stringify(raw) === JSON.stringify(last)) return { raw, settled: true };
    if (Date.now() > until) return { raw, settled: false };
    last = raw;
  }
}
