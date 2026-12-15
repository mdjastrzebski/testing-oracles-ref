import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Reporter } from 'e2e';
import { EngineError } from 'e2e/engine';

import { CAPTURE_VERSION, type CaptureRecord, type RawSnapshot, type RunInfo } from './format.ts';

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

/** Reads of a moving screen before giving up. A read takes about 70 ms. */
const MAX_READS = 15;

type Snapshot = (options: { raw: true }) => Promise<RawSnapshot>;

/** The parts of an e2e engine this wraps. e2e does not export the type of `mobile()`'s members. */
interface WrappedEngine {
  startAttempt(context: { attemptId: string }): Promise<void>;
  endAttempt(context: unknown): Promise<void>;
  perform(ref: { id: string }, action: { kind: string }, operation: unknown): Promise<unknown>;
  keyboard: Record<string, (...args: unknown[]) => Promise<unknown>>;
  session: Record<string, (...args: unknown[]) => Promise<unknown>>;
  fixtures: { device(context: unknown): unknown };
}

interface DeviceFixture {
  unstable_raw: { client: { capture: { snapshot: Snapshot } } };
}

/** The root of every observation in `@e2e-dev/mobile`. Its id never goes stale. */
const ROOT_ID = 'root';

export function withLayoutCapture<E extends object>(engine: E, dir: string): E {
  const base = engine as unknown as WrappedEngine;
  mkdirSync(dir, { recursive: true });

  let snapshot: Snapshot | undefined;
  let attempt: { id: string; step: number; acted: boolean; fresh: boolean; last: string } | undefined;

  /** Captures the screen unless it was captured since the last action. */
  async function capture(before: string): Promise<boolean> {
    if (!attempt || attempt.fresh) return false;
    const current = attempt;
    current.fresh = true;
    const common = { version: CAPTURE_VERSION, attemptId: current.id, step: current.step, before };
    let record: CaptureRecord;
    try {
      if (!snapshot) throw new Error('the test does not use the `device` fixture, so there is no client to capture with');
      let result = await snapshot({ raw: true });
      let seen = geometry(result);
      // The screen this test last saw at rest needs no second look.
      let settled = seen === current.last;
      for (let reads = 1; !settled && reads < MAX_READS; reads++) {
        result = await snapshot({ raw: true });
        const now = geometry(result);
        settled = now === seen;
        seen = now;
      }
      if (seen === current.last) return true;
      current.last = seen;
      record = { ...common, settled, snapshot: result };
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
        acted();
      }
    };
  }

  function acted() {
    if (!attempt) return;
    attempt.acted = true;
    attempt.fresh = false;
  }

  const wrapped: WrappedEngine = {
    ...base,
    async startAttempt(context) {
      attempt = { id: context.attemptId, step: 0, acted: false, fresh: false, last: '' };
      return base.startAttempt(context);
    },
    async endAttempt(context) {
      await capture('end');
      attempt = undefined;
      return base.endAttempt(context);
    },
    async perform(ref, action, operation) {
      if ((await capture(action.kind)) && ref.id !== ROOT_ID) {
        // Our capture made agent-device forget the element e2e had found. This
        // is how an engine asks e2e to find it again; it then calls us back.
        throw new EngineError('NODE_STALE', 'the layout oracle captured the screen', { retryable: true });
      }
      const result = await base.perform(ref, action, operation);
      acted();
      return result;
    },
    keyboard: {
      ...base.keyboard,
      type: before('type', base.keyboard.type!),
      press: before('press', base.keyboard.press!),
    },
    session: {
      ...base.session,
      back: before('back', base.session.back!),
      // Until the test acts, the screen still belongs to the test before it.
      restart: (...args) => (attempt?.acted ? before('restart', base.session.restart!)(...args) : base.session.restart!(...args)),
    },
    fixtures: {
      ...base.fixtures,
      device(context) {
        const device = base.fixtures.device(context);
        void Promise.resolve(device).then((value) => {
          const { unstable_raw: raw } = value as DeviceFixture;
          snapshot = (options) => raw.client.capture.snapshot(options);
        });
        // e2e only takes the very object the engine made.
        return device;
      },
    },
  };
  return wrapped as unknown as E;
}

/** What has to hold still: which elements there are, and where. By value, as key order differs between reads. */
function geometry({ nodes }: RawSnapshot): string {
  return JSON.stringify(
    nodes.map(({ identifier, label, rect }) => [identifier, label, rect?.x, rect?.y, rect?.width, rect?.height]),
  );
}

/** Writes `run.json`, which tells which test each capture file belongs to and which seeded bugs were on. */
export function layoutRunReporter(dir: string, bugs: string[]): Reporter {
  return {
    name: 'layout-oracle',
    async onRunFinished({ report }) {
      const tests: RunInfo['tests'] = {};
      for (const result of report.run.results) {
        for (const { id, status, durationMs } of result.attempts) {
          tests[id] = { title: result.titlePath.join(' > '), file: result.file, status, durationMs };
        }
      }
      writeFileSync(join(dir, 'run.json'), JSON.stringify({ bugs, tests } satisfies RunInfo, null, 2));
      return [{ label: 'Layout', text: `captures in ${dir}` }];
    },
  };
}
