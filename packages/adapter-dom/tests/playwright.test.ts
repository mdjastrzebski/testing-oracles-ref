import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, test } from 'node:test';
import { checkRun, loadDesign, readRunInfo } from '@layout-oracle/core';
import type { FullConfig, Suite } from '@playwright/test/reporter';
import { chromium } from 'playwright';

import type { CaptureRecord } from '../src/capture/format.ts';
import { domAdapter } from '../src/index.ts';
import LayoutOracleReporter from '../src/playwright/reporter.ts';
import { ACTIONS } from '../src/playwright/with-layout-oracle.ts';
import { PAGE_DIR } from './helpers.ts';

const CLI = join(dirname(createRequire(import.meta.url).resolve('@playwright/test/package.json')), 'cli.js');

/** Methods that read, wait, find elements or set something up, and those that a capture leaves out on purpose. */
const NO_ACTION = new RegExp(`^(${[
  // Find
  'locator', 'getBy.*', 'frameLocator', 'filter', 'visible', 'first', 'last', 'nth', 'and', 'or', 'all', 'contentFrame', 'frame.*', 'mainFrame', 'parentFrame', 'childFrames', 'elementHandles?', '\\$\\$?', 'normalize',
  // Read
  'is[A-Z].*', 'all(Inner|Text).*', 'inner(HTML|Text)', 'textContent', 'getAttribute', 'inputValue', 'boundingBox', 'count', 'content', 'title', 'url', 'name', 'page', 'context', 'opener', 'video', 'viewportSize', 'screenshot', 'pdf', 'ariaSnapshot(JSON)?', 'describe', 'description', 'toString', 'requests', 'workers', '(clear)?(consoleMessages|pageErrors|ConsoleMessages|PageErrors)',
  // Wait
  'waitFor.*', 'pause',
  // Run code of the test: it can change the page, and the README says that it is not saved
  'evaluate.*', '\\$\\$?eval', 'add(Script|Style)Tag',
  // Set up
  'setDefault.*', 'setExtraHTTPHeaders', 'expose.*', 'addInitScript', '(un)?route.*', '(add|remove)LocatorHandler', 'requestGC', 'bringToFront', '(cancelP|p)ickLocator', '(hideH|h)ighlight',
  // Go on with what `down` started
  'up', 'move',
].join('|')})$`);

const design = await loadDesign(`${PAGE_DIR}design.yaml`);

/** Runs tests of `tests/playwright` with Playwright Test, and hands on its output and the folder with the runs. */
async function play(file: string, use: (result: { out: string; dir: string }) => void | Promise<void>, { layout = true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'layout-playwright-'));
  try {
    const out = await new Promise<string>((done) => {
      // Without what `node --test` says to its own children.
      const { NODE_TEST_CONTEXT: _context, ...own } = process.env;
      execFile(process.execPath, [CLI, 'test', file], { cwd: join(import.meta.dirname, 'playwright'), env: { ...own, ...(layout ? { LAYOUT_DIR: dir } : {}), RESULTS_DIR: join(dir, 'results'), NO_COLOR: '1', FORCE_COLOR: '0' } }, (_error, stdout, stderr) => done(stdout + stderr));
    });
    await use({ out, dir });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** The captures of each attempt of a run, by the title of its test. */
function capturesOf(dir: string): Record<string, CaptureRecord[]> {
  return Object.fromEntries(Object.entries(readRunInfo(dir).tests).map(([id, { title }]) => {
    const file = join(dir, `${id}.jsonl`);
    return [title, existsSync(file) ? readFileSync(file, 'utf8').trim().split('\n').map((line) => JSON.parse(line) as CaptureRecord) : []];
  }));
}

// Most of the time is spent in Playwright, so they wait at the same time.
describe('Playwright Test', { concurrency: 3 }, () => {
  test('all workers of a project share one run, which the checks read', () =>
    play('basket.spec.ts', ({ out, dir }) => {
      assert.match(out, /8 passed/);
      for (const [name, width] of [['phone', 402], ['wide-screen', 1000]] as const) {
        const { source, bugs, tests, run } = readRunInfo(join(dir, name));
        assert.deepEqual([source, bugs, run!.target, run!.status], ['dom', ['small-button'], name.replace('-', ' '), 'passed']);
        assert.deepEqual(Object.values(tests).map(({ title, file, status }) => `${title} ${file} ${status}`).sort(), ['four', 'one', 'three', 'two'].map((one) => `basket ${one} basket.spec.ts passed`));
        const captures = Object.values(capturesOf(join(dir, name)));
        assert.deepEqual(captures.map((records) => records.map(({ before }) => before)), Array(4).fill(['click', 'end']));
        assert.ok(captures.flat().every((record) => 'page' in record && record.page.viewport.width === width));
        const { screens, findings, gaps } = checkRun(join(dir, name), domAdapter, { design });
        assert.deepEqual([screens, gaps], [8, []]);
        assert.ok(findings.some(({ rule, elements }) => rule === 'touch-target' && 'item-tea-remove' in elements));
      }
    }));

  test('each action saves the screen before it, once', () =>
    play('actions.spec.ts', ({ out, dir }) => {
      assert.match(out, /9 passed/);
      const captures = capturesOf(join(dir, 'phone'));
      const before = Object.fromEntries(Object.entries(captures).map(([title, records]) => [title, records.map((record) => record.before)]));
      assert.deepEqual(before, {
        locator: ['fill', 'clear', 'press', 'pressSequentially', 'selectText', 'focus', 'blur', 'check', 'uncheck', 'setChecked', 'selectOption', 'setInputFiles', 'hover', 'click', 'dblclick', 'tap', 'dispatchEvent', 'dragTo', 'drop', 'scrollIntoViewIfNeeded', 'end'],
        page: ['fill', 'press', 'type', 'focus', 'check', 'uncheck', 'setChecked', 'selectOption', 'setInputFiles', 'hover', 'click', 'dblclick', 'tap', 'dispatchEvent', 'dragAndDrop', 'click', 'end'],
        devices: ['press', 'type', 'insertText', 'down', 'click', 'dblclick', 'down', 'wheel', 'tap', 'end'],
        navigation: ['goto', 'goBack', 'goForward', 'reload', 'emulateMedia', 'setViewportSize', 'setContent', 'close'],
        'no page': [],
        'nothing opened': [],
        late: ['click', 'click', 'end'],
        moving: ['end'],
        'other page': ['other page', 'end'],
      });
      // The second screen is the one that the test clicks on, and not the empty one before it.
      assert.ok(JSON.stringify(captures.late![1]).includes('"testId":"late"'));
      const { gaps } = checkRun(join(dir, 'phone'), domAdapter, { design });
      // A test that shows no page is said to have none.
      assert.deepEqual(gaps, ['no page: nothing was captured', 'nothing opened: nothing was captured', 'moving, step 0 (end): the page never came to rest', 'other page, step 0 (other page): the test uses another page too, and only its own page is saved']);
    }));

  test('a test does the same as without the captures, and what they miss is in the report', async () => {
    for (const layout of [true, false]) await play('order.spec.ts', ({ out, dir }) => {
      assert.match(out, /5 passed/);
      if (!layout) return;
      const steps = Object.fromEntries(Object.entries(capturesOf(join(dir, 'phone'))).map(([title, records]) => [title, records.map(({ step, before }) => `${step} ${before}`)]));
      assert.deepEqual(steps['two at once'], ['0 click', '1 click', '2 end']);
      assert.deepEqual(steps['one that waits does not stop the others'], ['0 click', '1 click', '2 end']);
      const { gaps } = checkRun(join(dir, 'phone'), domAdapter, { design });
      assert.deepEqual(gaps.filter((gap) => !gap.includes('never came to rest')), ['closed by its context, step 1 (end): the page was closed before its last screen was saved']);
    }, { layout });
  });

  test('every method of Playwright is known: it saves the screen first, or it is no action', async () => {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage();
      const methods = (one: object) => Object.getOwnPropertyNames(Object.getPrototypeOf(one)).filter((name) => name !== 'constructor' && !name.startsWith('_'));
      const all = { locator: methods(page.locator('html')), frame: methods(page.mainFrame()), page: methods(page), keyboard: methods(page.keyboard), mouse: methods(page.mouse), touchscreen: methods(page.touchscreen) };
      for (const [kind, names] of Object.entries(all)) {
        const saves: readonly string[] = ACTIONS[kind as keyof typeof ACTIONS];
        assert.deepEqual(saves.filter((name) => !names.includes(name)), [], `${kind} has no such method`);
        assert.deepEqual(names.filter((name) => !saves.includes(name) && !NO_ACTION.test(name)), [], `add them to ACTIONS or to NO_ACTION: ${kind}`);
      }
    } finally {
      await browser.close();
    }
  });

  test('the run says how each attempt went', () =>
    play('results.spec.ts', ({ dir }) => {
      const { tests, run } = readRunInfo(join(dir, 'phone'));
      assert.deepEqual(Object.values(tests).map(({ title, status }) => `${title}: ${status}`).sort(), ['group > second try: failed', 'group > second try: passed', 'has to fail: passed', 'no element: failed']);
      assert.match(Object.values(tests).find(({ title }) => title === 'no element')!.error!, /^TimeoutError: locator\.click: Timeout 500ms exceeded/);
      assert.deepEqual([run!.status, run!.notRun], ['failed', []]);
    }));

  test('a test that never started is named', () =>
    play('stops.spec.ts', ({ dir }) => {
      assert.deepEqual(readRunInfo(join(dir, 'phone')).run!.notRun.map(({ title }) => title), ['never starts']);
    }));

  test('a failed action points to the line of the test, as without the captures', async () => {
    for (const layout of [true, false]) await play('results.spec.ts', ({ out, dir }) => {
      assert.equal(existsSync(join(dir, 'phone')), layout);
      assert.match(out, /locator\.click: Timeout 500ms exceeded/);
      assert.match(out, /> \d+ \|\s+await page\.getByTestId\('none'\)\.click\(\);/);
      assert.doesNotMatch(out, /with-layout-oracle/);
    }, { layout });
  });

  test('a run that is cut short does not look like the one before it', () => {
    const dir = mkdtempSync(join(tmpdir(), 'layout-playwright-'));
    try {
      writeFileSync(join(dir, 'run.json'), '{}');
      const project = { name: '', use: { layoutOracle: { dir } } };
      new LayoutOracleReporter().onBegin({} as FullConfig, { suites: [{ project: () => project }] } as unknown as Suite);
      assert.deepEqual(readdirSync(dir), []);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
