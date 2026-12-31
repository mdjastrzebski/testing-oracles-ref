import { appendFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import type { RunInfo } from '@layout-oracle/core';
import type { Reporter } from 'e2e';
import { EngineError } from 'e2e/engine';

import { normalize, transition } from '../translate.ts';
import { CAPTURE_VERSION, SOURCE, type CaptureRecord, type RawSnapshot } from './format.ts';

/**
 * Saves the layout of every screen a test acts on, without changing the test.
 *
 * It wraps the e2e engine and captures the screen right before each action and
 * at the end of the test: the moments when a screen is complete. e2e's own
 * captures can't be reused, as they trim every box to its visible part, which
 * hides content that runs off-screen.
 *
 * A capture never fails a test. What goes wrong is written down instead.
 */

/**
 * How long a screen must hold still to count as at rest. iOS reports the final
 * boxes when an animation starts and cleans up the old ones when it ends, so
 * reads in between agree with each other and are still wrong.
 */
const QUIET_MS = 500;

/** How long to wait for a screen to come to rest. A read takes about 70 ms. */
const MAX_WAIT_MS = 3000;
const POLL_MS = 100;

/**
 * Scrolling shows no new screen: captures hold what is scrolled away too, and
 * the next action captures the screen anyway. Tests also scroll again while
 * the content still glides, so there would be nothing at rest to capture.
 */
const SCROLLS = new Set(['swipe', 'scrollTo', 'swipeTo', 'scrollIntoView']);

/** Actions that put the focus or text in a field, so where the field is right after them is where the user types. */
const TYPES = new Set(['fill', 'clear', 'focus', 'type']);

type Screenshot = (options: { path: string; stabilize: false; pixelDensity?: number }) => Promise<unknown>;
type Snapshot = (options: { raw: true }) => Promise<RawSnapshot>;

/** The parts of an e2e engine this wraps. e2e does not export the type of `mobile()`'s members. */
interface WrappedEngine {
  start(options: unknown): Promise<{
    launch(options: { id: string }): Promise<MobileHandle>;
  }>;
}

interface MobileHandle {
  dispose(options: unknown): Promise<void>;
  perform(ref: { id: string }, action: { kind: string }, operation: unknown): Promise<unknown>;
  /** Acts on a point instead of an element, such as `screen.swipe({ from, to })`. */
  performAt(point: unknown, action: { kind: string }, operation: unknown): Promise<unknown>;
  keyboard: Record<string, (...args: unknown[]) => Promise<unknown>>;
  back(...args: unknown[]): Promise<unknown>;
  openApp(...args: unknown[]): Promise<unknown>;
  extend(step: unknown): { context: DeviceFixture };
}

interface DeviceFixture {
  unstable_raw: {
    client: {
      capture: { snapshot: Snapshot; screenshot: Screenshot };
      /** Reads the setting when it gets no `state`. */
      settings: { update(options: { setting: 'text-size' }): Promise<{ platformValue?: string }> };
    };
    selection: { platform?: string };
  };
}

/** What the capture knows about the test that runs now. */
interface Attempt {
  id: string;
  step: number;
  acted: boolean;
  /** Whether the screen was captured since the last action. */
  fresh: boolean;
  /** The last screen that was saved at rest, and its `scrolled`. */
  last: string;
  lastScrolled: boolean;
  /** The field that had the focus when the screen was last read. */
  focus: string;
  /** Whether the test scrolled since that field got the focus or text. */
  scrolled: boolean;
  /** Whether the test scrolled since its last other action. */
  scrolledSinceAction: boolean;
}

/** The root of every observation in `@e2e-dev/mobile`. Its id never goes stale. */
const ROOT_ID = 'root';

export function withLayoutOracle<E extends object>(engine: E, dir: string): E {
  const base = engine as unknown as WrappedEngine;
  mkdirSync(dir, { recursive: true });

  return {
    ...base,
    async start(options: unknown) {
      const worker = await base.start(options);
      const launch = worker.launch.bind(worker);
      // Keep the worker instance and its prototype methods intact.
      worker.launch = async (options) => captureHandle(await launch(options), options.id, dir);
      return worker;
    },
  } as unknown as E;
}

function captureHandle(base: MobileHandle, id: string, dir: string): MobileHandle {
  const attempt: Attempt = { id, step: 0, acted: false, fresh: false, last: '', lastScrolled: false, focus: '', scrolled: false, scrolledSinceAction: false };
  let snapshot: Snapshot | undefined;
  let screenshot: ((file: string) => Promise<unknown>) | undefined;
  let textSize: (() => Promise<string | undefined>) | undefined;

  /** Captures the screen unless it was captured since the last action. */
  async function capture(before: string): Promise<boolean> {
    if (attempt.fresh) return false;
    const current = attempt;
    current.fresh = true;
    const common = { version: CAPTURE_VERSION, attemptId: current.id, step: current.step, before };
    let record: CaptureRecord;
    try {
      if (!snapshot) throw new Error('mobile context was not initialized');
      let result = await snapshot({ raw: true });
      let seen = geometry(result);
      // The screen this test last saw at rest needs no second look.
      let settled = seen === current.last;
      const giveUpAt = Date.now() + MAX_WAIT_MS;
      for (let stillSince = Date.now(); !settled && Date.now() < giveUpAt; ) {
        await sleep(POLL_MS);
        result = await snapshot({ raw: true });
        const now = geometry(result);
        if (now !== seen || transition(result)) stillSince = Date.now();
        seen = now;
        settled = Date.now() - stillSince >= QUIET_MS;
      }
      const focus = focused(result);
      if (focus !== current.focus) {
        // The last action moved the focus, as when it tapped a field. Only what came after it counts.
        current.focus = focus;
        current.scrolled = current.scrolledSinceAction;
      }
      // After a scroll the focused field is not checked, so the same screen is worth saving again once it can be.
      if (seen === current.last && (current.scrolled || !current.lastScrolled)) return true;
      if (settled) {
        current.last = seen;
        current.lastScrolled = current.scrolled;
      }
      const file = `${current.id}-${current.step}.png`;
      let pictured = false;
      if (settled && screenshot) {
        await screenshot(join(dir, file));
        // Without this, a message that goes away at this moment is in the boxes and not in the picture.
        pictured = geometry(await snapshot({ raw: true })) === seen;
        if (!pictured) rmSync(join(dir, file), { force: true });
      }
      const size = await textSize?.();
      record = { ...common, settled, scrolled: current.scrolled, snapshot: size ? { ...result, textSize: size } : result, ...(pictured ? { screenshot: file } : {}) };
    } catch (error) {
      record = { ...common, error: String(error) };
    }
    current.step++;
    appendFileSync(join(dir, `${current.id}.jsonl`), JSON.stringify(record) + '\n');
    return true;
  }

  /** Captures before an action that names no element, then runs it. */
  function before(name: string, run: (...args: unknown[]) => Promise<unknown>) {
    return async (...args: unknown[]) => {
      await capture(name);
      try {
        return await run(...args);
      } finally {
        acted(name);
      }
    };
  }

  function acted(kind: string) {
    attempt.acted = true;
    attempt.fresh = false;
    if (SCROLLS.has(kind)) return;
    attempt.scrolledSinceAction = false;
    if (TYPES.has(kind)) attempt.scrolled = false;
  }

  /** Call it before the scroll, as one that fails may have moved the content too. */
  function scrolling(kind: string) {
    if (SCROLLS.has(kind)) attempt.scrolled = attempt.scrolledSinceAction = true;
  }

  return {
    ...base,
    extend(step) {
      const extension = base.extend(step);
      const raw = extension.context.unstable_raw;
      snapshot = (options) => raw.client.capture.snapshot(options);
      // Match iOS display density so thin letters stay legible.
      const size = raw.selection.platform === 'ios' ? { pixelDensity: 3 } : {};
      screenshot = (file) => raw.client.capture.screenshot({ ...raw.selection, ...size, path: resolve(file), stabilize: false });
      textSize = async () => (await raw.client.settings.update({ ...raw.selection, setting: 'text-size' })).platformValue;
      return extension;
    },
    async dispose(options) {
      try {
        await capture('end');
      } finally {
        await base.dispose(options);
      }
    },
    async perform(ref, action, operation) {
      // e2e ends every `scrollUntilVisible` with a `scrollIntoView`, also when nothing has to move. The screen
      // is still at rest then, unless a swipe came first, and it is the last look at the field before it may move.
      const atRest = !SCROLLS.has(action.kind) || (action.kind === 'scrollIntoView' && !attempt.scrolledSinceAction);
      if (atRest && (await capture(action.kind)) && ref.id !== ROOT_ID) {
        // Our capture made agent-device forget the element e2e had found. This
        // is how an engine asks e2e to find it again; it then calls us back.
        throw new EngineError('NODE_STALE', 'the layout oracle captured the screen', { retryable: true });
      }
      scrolling(action.kind);
      const result = await base.perform(ref, action, operation);
      acted(action.kind);
      return result;
    },
    async performAt(point, action, operation) {
      scrolling(action.kind);
      return base.performAt(point, action, operation);
    },
    keyboard: {
      ...base.keyboard,
      type: before('type', base.keyboard.type!),
      press: before('press', base.keyboard.press!),
    },
    back: before('back', base.back),
    // Skip the initial launch, when the previous test may still be visible.
    openApp: (...args) => attempt.acted ? before('restart', base.openApp)(...args) : base.openApp(...args),
  };
}

/**
 * What has to hold still: which elements of the app there are, and where. By
 * value, as key order differs between reads. Android's status bar is left out,
 * as its clock and icons change at any time.
 */
function geometry(snapshot: RawSnapshot): string {
  const { nodes } = normalize(snapshot);
  return JSON.stringify(
    nodes.map(({ identifier, label, rect }) => [identifier, label, rect?.x, rect?.y, rect?.width, rect?.height]),
  );
}

/** Names what has the focus, to see when it moves. */
const focused = (snapshot: RawSnapshot) =>
  normalize(snapshot).nodes.filter((node) => node.focused).map(({ identifier, label }) => identifier ?? label).join('|');

/** Writes `run.json`: which test each capture file belongs to, how the tests went and which seeded bugs were on. */
export function layoutOracleReporter(dir: string, bugs: string[]): Reporter {
  return {
    name: 'layout-oracle',
    async onRunFinished({ report }) {
      const tests: RunInfo['tests'] = {};
      const notRun: NonNullable<RunInfo['run']>['notRun'] = [];
      for (const result of report.run.results) {
        const title = result.titlePath.join(' > ');
        for (const { id, status, durationMs, error } of result.attempts) {
          tests[id] = { title, file: result.file, status, durationMs, ...(error ? { error: `${error.code}: ${error.message}` } : {}) };
        }
        // Tests that --grep or --tag left out were not meant to run.
        if (!result.attempts.length && result.skip?.cause !== 'filtered') {
          notRun.push({ title, reason: result.skip?.reason ?? result.skip?.cause ?? result.status });
        }
      }
      const { status, durationMs = 0, errors } = report.run;
      const run = {
        status,
        // The report lists every target of the config, also those this run left out.
        target: [...new Set(report.run.results.filter(({ attempts }) => attempts.length).map(({ targetId }) => targetId))].join(', '),
        durationMs,
        errors: errors.map(({ code, message }) => `${code}: ${message}`),
        notRun,
      };
      writeFileSync(join(dir, 'run.json'), JSON.stringify({ source: SOURCE, bugs, tests, run } satisfies RunInfo, null, 2));
      return [{ label: 'Layout', text: `captures in ${dir}` }];
    },
  };
}
