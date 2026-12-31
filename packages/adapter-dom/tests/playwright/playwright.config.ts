import { defineConfig } from '@playwright/test';
import type { LayoutOracleUse } from '../../src/playwright/with-layout-oracle.ts';

// `playwright.test.ts` runs these. The tests do what a project does, also the wrong things.
const { LAYOUT_DIR: dir, RESULTS_DIR: outputDir } = process.env;

export default defineConfig<LayoutOracleUse>({
  outputDir,
  fullyParallel: true,
  workers: 2,
  use: { actionTimeout: 500, ...(dir ? { layoutOracle: { dir, bugs: ['small-button'], timeout: 500 } } : {}) },
  projects: [
    { name: 'phone', use: { viewport: { width: 402, height: 700 }, hasTouch: true } },
    { name: 'wide screen', use: { viewport: { width: 1000, height: 700 } }, testMatch: 'basket.spec.ts' },
  ],
  reporter: [['line'], ['../../src/playwright/reporter.ts']],
});
