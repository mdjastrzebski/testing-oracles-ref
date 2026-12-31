import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { checkRun, loadDesign, loadSpecs, readRunInfo, translateRun, type UiScreen } from '@layout-oracle/core';
import { chromium, devices } from 'playwright';

import { capturePage, startRun } from '../src/capture/capture.ts';
import { domAdapter } from '../src/index.ts';
import { found, openBasket, page, PAGE_DIR, scrollList } from './helpers.ts';

const design = await loadDesign(`${PAGE_DIR}design.yaml`);
const specs = loadSpecs(PAGE_DIR, design);
const shop = { title: 'shop', file: 'shop.test.ts' };

async function withDir(use: (dir: string) => Promise<void>) {
  const dir = mkdtempSync(join(tmpdir(), 'layout-dom-'));
  try {
    await use(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('a run is saved as one line for each screen, and checked through the adapter', () =>
  withDir(async (dir) => {
    const run = startRun(dir, { bugs: ['row-under-bar'] });
    await openBasket('row-under-bar');
    await run.test({ title: 'scrolls', file: 'basket.test.ts' }, page, async (capture) => {
      await capture('scroll');
      await scrollList(1);
    });
    await run.test({ title: 'looks', file: 'basket.test.ts' }, page, async () => {});

    assert.deepEqual(readdirSync(dir).sort(), ['run.json', 't1.jsonl', 't2.jsonl']);
    const { source, bugs, tests } = readRunInfo(dir);
    assert.deepEqual([source, bugs, Object.values(tests).map(({ title, status }) => `${title} ${status}`)], ['dom', ['row-under-bar'], ['scrolls passed', 'looks passed']]);
    assert.equal(readFileSync(join(dir, 't1.jsonl'), 'utf8').trim().split('\n').length, 2);

    const report = checkRun(dir, domAdapter, { design, specs, appName: 'An app' });
    assert.deepEqual([report.screens, report.gaps], [3, []]);
    const stuck = report.findings.find(({ elements }) => 'item-rice-name' in elements)!;
    assert.deepEqual([stuck.rule, stuck.step, stuck.before, stuck.seenOn.length], ['stuck-under-bar', 1, 'end', 2]);
    // What the browser said is still there in the trees that the checks read.
    const saved = translateRun(dir, domAdapter).records.map((record) => JSON.stringify(record)).join('');
    assert.ok(saved.includes('"coveredBy":[]') && saved.includes('"coveredBy":["basket-summary"]'));
  }));

test('a screenshot gives the colours that the page does not say', () =>
  withDir(async (dir) => {
    await page.goto('about:blank');
    await page.setContent('<!doctype html><body style="margin: 0; background: #ffffff"><p data-testid="note" style="color: #00000040; font: 40px/50px Arial">Some words</p>');
    for (const screenshots of [false, true]) {
      const own = join(dir, `${screenshots}`);
      await startRun(own, { screenshots }).test(shop, page, async () => {});
      assert.equal(existsSync(join(own, 't1-0.png')), screenshots);
      const report = checkRun(own, domAdapter, { design });
      assert.deepEqual(found(report), screenshots ? ['contrast: note'] : []);
      assert.deepEqual(report.unchecked.contrast, screenshots ? undefined : ['the capture has no screenshot']);
    }
  }));

test('a run does not write over another one, such as that of a worker before it', () =>
  withDir(async (dir) => {
    const run = startRun(dir);
    await assert.rejects(run.test(shop, page, () => Promise.reject(new Error('no such button'))));
    assert.throws(() => startRun(dir), /already has a run.*testInfo\.workerIndex/);
    assert.equal(readRunInfo(dir).tests.t1!.status, 'failed');
  }));

test('the screen is as large as its picture, also on a phone with a page that is too wide and next to a scroll bar', () =>
  withDir(async (dir) => {
    const withBars = await chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'] });
    try {
      for (const [name, on, scale] of [
        ['phone', await page.context().browser()!.newPage({ ...devices['Pixel 5'] }), 2.75],
        ['bars', await withBars.newPage({ viewport: { width: 402, height: 700 } }), 1],
      ] as const) {
        await on.setContent('<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><body style="margin: 0"><div style="height: 2000px"></div><p data-testid="note" style="position: absolute; top: 0; left: 380px; width: 120px">Some words</p>');
        await startRun(join(dir, name), { screenshots: true }).test(shop, on, async () => {});
        assert.deepEqual(found(checkRun(join(dir, name), domAdapter, { design })).filter((one) => one.startsWith('off-screen')), ['off-screen: note'], name);
        const [record] = translateRun(join(dir, name), domAdapter).records;
        const { width, height } = (record as UiScreen).tree.root.rect;
        const png = readFileSync(join(dir, name, 't1-0.png'));
        assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [Math.round(width * scale), Math.round(height * scale)], name);
        assert.ok(name === 'phone' ? width === 393 : width < 402, `${name}: ${width}`);
      }
    } finally {
      await withBars.close();
    }
    await page.goto('about:blank');
    await page.setContent('<div style="height: 2000px">A page without a doctype</div>');
    assert.deepEqual((await capturePage(page)).viewport, { width: 402, height: 700 });
  }));

test('capturing changes nothing on the page', async () => {
  await openBasket(undefined, 0.5);
  const state = () => page.evaluate(() => [document.documentElement.outerHTML, document.querySelector('ul')!.scrollTop, document.activeElement!.tagName]);
  const before = await state();
  await withDir((dir) => startRun(dir).test(shop, page, async () => {}));
  assert.deepEqual(await state(), before);
});

test('a page that keeps moving, one that can not be read and a test that fails are gaps', () =>
  withDir(async (dir) => {
    const run = startRun(dir, { timeout: 250 });
    await page.setContent('<style>@keyframes slide { to { margin-left: 200px } } p { animation: slide 1s linear infinite alternate }</style><p>Moving</p>');
    await run.test(shop, page, async () => {});
    const closed = await page.context().browser()!.newPage();
    await closed.close();
    await run.test({ ...shop, title: 'closed' }, closed, async () => {});
    await openBasket();
    await assert.rejects(run.test({ ...shop, title: 'fails' }, page, async (capture) => {
      await capture('click');
      throw new Error('no such button');
    }), /no such button/);

    assert.equal(readRunInfo(dir).tests.t3!.error, 'no such button');
    const { screens, gaps } = checkRun(dir, domAdapter, { design });
    assert.equal(screens, 1);
    assert.equal(gaps.length, 3, gaps.join('\n'));
    assert.match(gaps[0]!, /^fails: the test failed/);
    assert.equal(gaps[1], 'shop, step 0 (end): the page never came to rest');
    assert.match(gaps[2]!, /^closed, step 0 \(end\): the page could not be read: .*closed/);
  }));

test('a page in the middle of a fade or a blur is not at rest', () =>
  withDir(async (dir) => {
    const run = startRun(dir, { timeout: 250 });
    for (const to of ['opacity: 0.9', 'filter: blur(9px)']) {
      await page.setContent(`<style>@keyframes change { to { ${to} } } p { opacity: 0.1; animation: change 1s linear infinite alternate }</style><p>Changing</p>`);
      await run.test({ ...shop, title: to }, page, async () => {});
    }
    assert.deepEqual(checkRun(dir, domAdapter, { design }).gaps.map((gap) => gap.split(': ').at(-1)), Array(2).fill('the page never came to rest'));
  }));

test('a capture of another version is refused', () =>
  withDir(async (dir) => {
    writeFileSync(join(dir, 'run.json'), JSON.stringify({ source: 'dom', bugs: [], tests: { t1: { ...shop, status: 'passed', durationMs: 1 } } }));
    writeFileSync(join(dir, 't1.jsonl'), JSON.stringify({ version: 2, attemptId: 't1', step: 0, before: 'end', settled: true, page: {} }));
    assert.throws(() => checkRun(dir, domAdapter, { design }), /capture version 2, expected 1/);
  }));
