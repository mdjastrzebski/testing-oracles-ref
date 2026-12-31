import type { LayoutOracleUse } from '@layout-oracle/adapter-dom/playwright';
import { defineConfig } from '@playwright/test';

import { plantedBugs } from './e2e/fixtures/bugs.ts';

const bugs = plantedBugs();
const port = 4173;

export default defineConfig<LayoutOracleUse>({
  testDir: 'e2e/tests',
  fullyParallel: true,
  timeout: 15_000,
  forbidOnly: Boolean(process.env.CI),
  use: {
    baseURL: `http://localhost:${port}`,
    // Saves every screen for the layout oracle: no test knows of it.
    layoutOracle: { dir: bugs.length ? '.layout/planted' : '.layout/clean', bugs },
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'mobile', use: { viewport: { width: 390, height: 844 } } },
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } } },
  ],
  reporter: [['list'], ['@layout-oracle/adapter-dom/playwright-reporter']],
  webServer: {
    // Without a script in between, so that the server is gone when a run ends and the next one can start.
    command: `bun run build && exec node_modules/.bin/vite preview --port ${port} --strictPort`,
    url: `http://localhost:${port}`,
    // A server that is still there could serve an older build.
    reuseExistingServer: false,
  },
});
