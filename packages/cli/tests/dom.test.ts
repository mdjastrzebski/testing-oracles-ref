import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { startRun } from '@layout-oracle/adapter-dom/capture';
import type { RunReport } from '@layout-oracle/core';
import { chromium } from 'playwright';

import { cli, PACKAGES } from './helpers.ts';

/** The test page of the adapter, with its own spec and design. */
const PAGE = `${PACKAGES}adapter-dom/tests/page/`;
const FILES = ['--design', `${PAGE}design.yaml`, '--specs', PAGE, '--waivers', `${PAGE}waivers.yaml`];

test('a run of web pages goes from the browser to findings', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'layout-cli-dom-'));
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 402, height: 700 } });
    for (const bug of ['none', 'small-button']) {
      const run = startRun(join(dir, bug), { bugs: bug === 'none' ? [] : [bug] });
      await run.test({ title: 'basket', file: 'basket.test.ts' }, page, async () => {
        await page.goto(`file://${PAGE}basket.html?bug=${bug}`);
      });
    }
    const clean = cli(['check', join(dir, 'none'), ...FILES]);
    assert.equal(clean.code, 0, clean.out);
    assert.match(clean.out, /none: 1 screens, 0 findings/);

    const broken = cli(['check', join(dir, 'small-button'), ...FILES]);
    assert.equal(broken.code, 1, broken.out);
    assert.match(broken.out, /item-tea-remove is 16 pt × 16 pt, under 24 pt/);
    const { findings } = JSON.parse(readFileSync(join(dir, 'small-button', 'findings.json'), 'utf8')) as RunReport;
    assert.deepEqual(findings.map(({ rule }) => rule), ['touch-target']);

    assert.match(cli(['translate', join(dir, 'none'), ...FILES]).out, /ui-tree: 1 screen/);
    assert.match(cli(['report', join(dir, 'none'), ...FILES]).out, /basket/);
    assert.equal(cli(['validate', ...FILES]).code, 0);
  } finally {
    await browser.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
