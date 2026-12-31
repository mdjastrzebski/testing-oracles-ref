import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadSample } from '@layout-oracle/adapter-agent-device/samples';

/** The folder with all packages. */
export const PACKAGES = new URL('../../', import.meta.url).pathname;

/** The folder with the shop's own files, where its scripts start the CLI. */
export const SHOP = new URL('../../../e2e/layout/', import.meta.url).pathname;

/** Runs a command as those scripts do. */
export function cli(args: string[], cwd = SHOP) {
  const result = spawnSync('node', ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', `${PACKAGES}cli/src/cli.ts`, ...args], { encoding: 'utf8', cwd });
  return { code: result.status, out: result.stdout + result.stderr };
}

/** Gives a run of one sample screen to a test. `info` is what run.json says besides the test. */
export function withRun<T>(sample: string, use: (dir: string) => T, info: object = {}): T {
  const dir = mkdtempSync(join(tmpdir(), 'layout-cli-'));
  try {
    const { snapshot } = loadSample(sample);
    writeFileSync(join(dir, 'a.jsonl'), JSON.stringify({ version: 2, attemptId: 'a', step: 0, before: 'tap', settled: true, snapshot }));
    writeFileSync(join(dir, 'run.json'), JSON.stringify({ bugs: [], tests: { a: { title: 'shop', file: 'shop.e2e.ts', status: 'passed', durationMs: 1 } }, ...info }));
    return use(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
