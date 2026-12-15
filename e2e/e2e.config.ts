import type { E2EConfig } from 'e2e';
import { mobile } from '@e2e-dev/mobile';

import pool from './devices.json' with { type: 'json' };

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
const devices = process.env.E2E_DEVICE?.split(',') ?? pool.ios.map((device) => device.udid);

export default {
  targets: [
    {
      name: 'ios',
      engine: mobile({
        platform: 'ios',
        device: devices,
        session: process.env.E2E_SESSION,
      }),
      app: {
        bundleId: 'dev.testingoracles.shop',
        // No simulated API latency: tests stay fast and deterministic.
        launchArguments: { latency: 0 },
      },
    },
  ],
  workers: devices.length,
  retries: 0,
} satisfies E2EConfig;
