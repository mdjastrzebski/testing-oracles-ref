import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { checkRun, readRunInfo } from '@layout-oracle/core';
import { PNG } from 'pngjs';

import { readCaptures, type RawSnapshot } from '../src/capture/format.ts';
import { withLayoutCapture } from '../src/capture/with-layout-capture.ts';
import { agentDeviceAdapter } from '../src/index.ts';
import { design } from './helpers.ts';

const picture = PNG.sync.write(new PNG({ width: 390, height: 844 }));

/** Where a field is: the keyboard starts at 560. */
const CLEAR = 300;
const COVERED = 700;

/** A form with two fields and the keyboard up. Actions change it the way a test says. */
interface Form {
  focus: string;
  card: number;
  expiry: number;
}
type Change = Partial<Form>;

const snapshotOf = (form: Form): RawSnapshot => ({
  nodes: [
    { index: 0, kind: 'application', label: 'Shop', rect: { x: 0, y: 0, width: 390, height: 844 } },
    ...(['card', 'expiry'] as const).map((id, i) => ({
      index: i + 1, parentIndex: 0, kind: 'text-field', identifier: id, label: id, focused: form.focus === id, rect: { x: 16, y: form[id], width: 358, height: 42 },
    })),
  ],
  keyboard: { kind: 'visible', frame: { x: 0, y: 560, width: 390, height: 284 } },
});

interface Actions {
  /** An action on an element or the screen, such as `fill` or `swipe`. */
  perform(kind: string, change?: Change): Promise<unknown>;
  /** `screen.swipe({ from, to })`, which e2e sends another way. */
  drag(change?: Change): Promise<unknown>;
  type(): Promise<unknown>;
  openApp(): Promise<unknown>;
}

/** Runs a test on the form with the capture around a fake engine. Gives what each capture says, and the report. */
async function run(steps: (actions: Actions) => Promise<void>) {
  const dir = mkdtempSync(join(tmpdir(), 'layout-capture-'));
  const form: Form = { focus: '', card: 200, expiry: CLEAR };
  const apply = async (_target: unknown, _action: unknown, change?: Change) => void Object.assign(form, change);
  const client = {
    capture: {
      snapshot: async () => snapshotOf(form),
      screenshot: async ({ path }: { path: string }) => writeFileSync(path, picture),
    },
    settings: { update: async () => ({}) },
  };
  const nothing = async (..._args: unknown[]) => {};
  const mobile = withLayoutCapture(
    {
      start: async () => ({
        launch: async (_options: { id: string }) => ({
          dispose: nothing,
          perform: apply,
          performAt: apply,
          keyboard: { type: nothing, press: nothing },
          back: nothing,
          openApp: nothing,
          extend: () => ({ context: { unstable_raw: { client, selection: {} } } }),
        }),
      }),
    },
    dir,
  );
  try {
    const engine = await (await mobile.start()).launch({ id: 'a' });
    engine.extend();
    await steps({
      async perform(kind, change) {
        const send = () => engine.perform({ id: 'n1' }, { kind }, change);
        // Like e2e, finds the element again when the capture made it stale.
        await send().catch((error: { code?: string }) => (error.code === 'NODE_STALE' ? send() : Promise.reject(error)));
      },
      drag: (change) => engine.performAt({ x: 0, y: 0 }, { kind: 'swipeTo' }, change),
      type: () => engine.keyboard.type('1'),
      openApp: () => engine.openApp(),
    });
    await engine.dispose({});
    const info = { bugs: [], tests: { a: { title: 'form', file: 'form.e2e.ts', status: 'passed', durationMs: 1 } } };
    writeFileSync(join(dir, 'run.json'), JSON.stringify(info));
    const scrolled = readCaptures({ dir, info: readRunInfo(dir) }).map((record) => `${record.before}: ${'snapshot' in record ? record.scrolled : record.error}`);
    const { findings, unchecked } = checkRun(dir, agentDeviceAdapter, { design });
    return { scrolled, covered: findings.filter(({ rule }) => rule === 'under-keyboard').map(({ message, before }) => `${before}: ${message}`), unchecked };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('a different iOS app at the root leaves a gap even with the target bundle id', () => {
  const dir = mkdtempSync(join(tmpdir(), 'layout-foreign-'));
  try {
    const lines = ['Other', 'Shop', undefined].map((label, step) => {
      const snapshot = snapshotOf({ focus: 'expiry', card: CLEAR, expiry: COVERED });
      snapshot.appBundleId = 'dev.testingoracles.shop';
      snapshot.nodes[0]!.label = label;
      return JSON.stringify({ version: 1, attemptId: 'a', step, before: 'tap', settled: true, snapshot });
    });
    writeFileSync(join(dir, 'a.jsonl'), lines.join('\n'));
    writeFileSync(join(dir, 'run.json'), JSON.stringify({ bugs: [], tests: { a: { title: 'form', status: 'passed' } } }));
    const report = checkRun(dir, agentDeviceAdapter, { design });
    assert.deepEqual(report.gaps, ['form, step 0 (tap): the screen belongs to Other, expected Shop']);
    assert.equal(report.screens, 2);
    assert.deepEqual(report.findings.find(({ rule }) => rule === 'under-keyboard')?.seenOn, [
      { attemptId: 'a', step: 1 },
      { attemptId: 'a', step: 2 },
    ]);
    assert.equal(checkRun(dir, agentDeviceAdapter, { design: { ...design, iosAppLabel: undefined } }).screens, 3);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('one finding on several screens keeps what each screen said', () => {
  const dir = mkdtempSync(join(tmpdir(), 'layout-messages-'));
  try {
    const lines = [COVERED, COVERED, 540].map((expiry, step) =>
      JSON.stringify({ version: 1, attemptId: 'a', step, before: 'tap', settled: true, snapshot: snapshotOf({ focus: 'expiry', card: CLEAR, expiry }) }),
    );
    writeFileSync(join(dir, 'a.jsonl'), lines.join('\n'));
    writeFileSync(join(dir, 'run.json'), JSON.stringify({ bugs: [], tests: { a: { title: 'form', status: 'passed' } } }));
    const covered = checkRun(dir, agentDeviceAdapter, { design }).findings.filter(({ rule }) => rule === 'under-keyboard');
    assert.equal(covered.length, 1);
    assert.equal(covered[0]!.seenOn.length, 3);
    assert.deepEqual(covered[0]!.variants.map(({ message }) => message), [
      'the keyboard covers 42 pt of expiry while it is being typed in',
      'the keyboard covers 39 pt of expiry while it is being typed in',
    ]);
    assert.deepEqual(covered[0]!.variants.map(({ data }) => data.covered), [42, 39]);
    assert.equal(covered[0]!.message, covered[0]!.variants[0]!.message);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('only a relaunch captures the screen the app is leaving', async () => {
  const { scrolled } = await run(async ({ openApp, perform }) => {
    await openApp();
    await perform('fill', { focus: 'card', card: 210 });
    await openApp();
  });
  assert.deepEqual(scrolled, ['fill: false', 'restart: false']);
});

describe('the keyboard over a field, after', { concurrency: true }, () => {
  test('typing: found', async () => {
    const { covered } = await run(async ({ perform }) => {
      await perform('fill', { focus: 'expiry', expiry: COVERED });
    });
    assert.deepEqual(covered, ['end: the keyboard covers 42 pt of expiry while it is being typed in']);
  });

  test('scrolling to the field and typing: found', async () => {
    const { covered, scrolled } = await run(async ({ perform, drag }) => {
      await perform('fill', { focus: 'card' });
      await perform('swipe', { card: 100 });
      await drag({ card: 90 });
      await perform('fill', { focus: 'expiry', expiry: COVERED });
      await perform('tap');
    });
    assert.deepEqual(scrolled, ['fill: false', 'fill: true', 'tap: false']);
    assert.equal(covered.length, 1);
  });

  for (const how of ['swipe', 'scrollTo', 'drag'] as const) {
    test(`typing and a ${how}: not checked, also after a tap that moves things`, async () => {
      const { covered, scrolled, unchecked } = await run(async ({ perform, drag }) => {
        await perform('fill', { focus: 'expiry' });
        await (how === 'drag' ? drag({ expiry: 500 }) : perform(how, { expiry: 500 }));
        await perform('tap', { expiry: COVERED });
      });
      assert.deepEqual(scrolled, ['fill: false', 'tap: true', 'end: true']);
      assert.deepEqual(covered, []);
      assert.deepEqual(unchecked['under-keyboard (expiry)'], ['the test scrolled after typing in expiry']);
    });
  }

  test('a scroll, then a tap that moves the focus to the field: found', async () => {
    const { covered } = await run(async ({ perform }) => {
      await perform('fill', { focus: 'card' });
      await perform('swipe', { card: 100 });
      await perform('tap', { focus: 'expiry', expiry: COVERED });
    });
    assert.equal(covered.length, 1);
  });

  test('a tap that moves the focus to the field, then a scroll: not checked', async () => {
    const { covered, unchecked } = await run(async ({ perform }) => {
      await perform('fill', { focus: 'card', card: 210 });
      await perform('tap', { focus: 'expiry' });
      await perform('swipe', { expiry: COVERED });
    });
    assert.deepEqual(covered, []);
    assert.ok(unchecked['under-keyboard (expiry)']);
    assert.ok(!unchecked['under-keyboard (card)'] && !unchecked['under-keyboard'], 'card was checked before the scroll');
  });

  // e2e ends every `scrollUntilVisible` with a `scrollIntoView`, also when nothing has to move.
  test('typing, then a scrollIntoView that moves the field: not a finding', async () => {
    const { covered, scrolled } = await run(async ({ perform }) => {
      await perform('fill', { focus: 'expiry', expiry: 310 });
      await perform('scrollIntoView', { expiry: COVERED });
      await perform('tap');
    });
    assert.deepEqual(scrolled, ['fill: false', 'scrollIntoView: false', 'tap: true']);
    assert.deepEqual(covered, []);
  });

  test('typing, then a scrollIntoView: found on the screen before it', async () => {
    const { covered } = await run(async ({ perform }) => {
      await perform('fill', { focus: 'expiry', expiry: COVERED });
      await perform('scrollIntoView', { expiry: 500 });
      await perform('tap');
    });
    assert.deepEqual(covered, ['scrollIntoView: the keyboard covers 42 pt of expiry while it is being typed in']);
  });

  test('a scrollIntoView that ends a swipe: part of the same scroll', async () => {
    const { covered, scrolled } = await run(async ({ perform }) => {
      await perform('fill', { focus: 'expiry' });
      await perform('swipe', { expiry: 500 });
      await perform('scrollIntoView', { expiry: COVERED });
      await perform('tap');
    });
    assert.deepEqual(scrolled, ['fill: false', 'tap: true']);
    assert.deepEqual(covered, []);
  });

  test('a scroll, then typing again on the very same screen: found', async () => {
    const { covered, scrolled } = await run(async ({ perform, type }) => {
      await perform('fill', { focus: 'expiry' });
      await perform('swipe', { expiry: COVERED });
      await type();
    });
    assert.deepEqual(scrolled, ['fill: false', 'type: true', 'end: false']);
    assert.equal(covered.length, 1);
  });
});
