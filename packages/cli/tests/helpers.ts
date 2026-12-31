import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { RawSnapshot } from '@layout-oracle/adapter-agent-device';
import { loadSample } from '@layout-oracle/adapter-agent-device/samples';

/** The folder with all packages. */
export const PACKAGES = new URL('../../', import.meta.url).pathname;

/** The folder with the shop's own files. */
export const SHOP = new URL('../../../apps/shop/e2e/layout/', import.meta.url).pathname;

/** Runs a command, in the folder with the shop's files if no other is given. */
export function cli(args: string[], cwd = SHOP) {
  const result = spawnSync('node', ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', `${PACKAGES}cli/src/cli.ts`, ...args], { encoding: 'utf8', cwd });
  return { code: result.status, out: result.stdout + result.stderr };
}

/** A capture with a size that is cut at the side of the screen, and a button that is too small. */
export const BROKEN: RawSnapshot = {
  nodes: [
    { index: 0, kind: 'application', label: 'Shop', rect: { x: 0, y: 0, width: 402, height: 874 } },
    { index: 1, parentIndex: 0, kind: 'button', label: '44', identifier: 'size-44', rect: { x: 373, y: 300, width: 52, height: 36 } },
    { index: 2, parentIndex: 0, kind: 'button', label: '−', identifier: 'decrease', rect: { x: 16, y: 400, width: 20, height: 20 } },
  ],
};

/** A capture of a real screen, where nothing is wrong. */
export const CLEAN = loadSample('android-cart').snapshot;

/** Gives a run of one screen to a test. `info` is what run.json says besides the test. */
export function withRun<T>(snapshot: RawSnapshot, use: (dir: string) => T, info: object = {}): T {
  const dir = mkdtempSync(join(tmpdir(), 'layout-cli-'));
  try {
    writeFileSync(join(dir, 'a.jsonl'), JSON.stringify({ version: 2, attemptId: 'a', step: 0, before: 'tap', settled: true, snapshot }));
    writeFileSync(join(dir, 'run.json'), JSON.stringify({ bugs: [], tests: { a: { title: 'shop', file: 'shop.e2e.ts', status: 'passed', durationMs: 1 } }, ...info }));
    return use(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
