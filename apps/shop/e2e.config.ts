import type { E2EConfig } from 'e2e';
import { mobile } from '@e2e-dev/mobile';
import { layoutOracleReporter, withLayoutOracle } from '@layout-oracle/adapter-agent-device/capture';

import pool from './e2e/devices.json' with { type: 'json' };
import { launchArguments } from './e2e/launch-arguments.ts';

// GitHub's runners take several times longer than a Mac to launch the
// app, read a screen or finish a transition.
const slow = Boolean(process.env.CI);

/**
 * Runs against the Release build of apps/shop installed on the simulators
 * (`bun run ios:release`, then `bun run ios:install` from the repo root).
 * Tests use exact locators only, so no model or API key is needed.
 *
 * The simulators come from devices.json, one worker each, so test files run
 * on all of them at once. E2E_DEVICE (a name or UDID, or a comma-separated
 * list) overrides the pool. A second, separate run at the same time needs
 * its own agent-device session (E2E_SESSION) and results directory
 * (--output), or the two runs mix taps.
 */
const app = { bundleId: 'dev.testingoracles.shop', launchArguments };
const devices = process.env.E2E_DEVICE?.split(',') ?? pool.ios.map((device) => device.udid);

/**
 * E2E_LAYOUT_DIR=<dir> saves the layout of every screen the tests act on, for
 * the layout oracle to check after the run. See packages/README.md.
 */
const layoutDir = process.env.E2E_LAYOUT_DIR;
const observed = <E extends object>(engine: E) => (layoutDir ? withLayoutOracle(engine, layoutDir) : engine);

export default {
  tests: ['e2e/tests/**/*.e2e.ts'],
  targets: [
    {
      name: 'ios',
      engine: observed(
        mobile({
          platform: 'ios',
          device: devices,
          session: process.env.E2E_SESSION,
          app,
        }),
      ),
    },
    {
      // Uses the booted emulator; `--device <serial>` picks one of several.
      name: 'android',
      engine: observed(mobile({ platform: 'android', session: process.env.E2E_SESSION, app })),
    },
  ],
  workers: devices.length,
  retries: 0,
  // The local values are e2e's defaults.
  timeout: slow ? 300_000 : 120_000,
  launchTimeout: slow ? 180_000 : 60_000,
  assertionTimeout: slow ? 30_000 : 5_000,
  ...(layoutDir
    ? { reporters: ['list', layoutOracleReporter(layoutDir, (process.env.E2E_BUGS ?? '').split(',').filter(Boolean))] }
    : {}),
} satisfies E2EConfig;
