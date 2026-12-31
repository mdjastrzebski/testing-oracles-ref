import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
// Types only: the project brings its own Playwright, and this package must not load another.
import type { Frame, Locator, Page, PlaywrightTestArgs, TestType } from '@playwright/test';

import { captureTo, type Capture } from '../capture/capture.ts';
import { attemptIdOf, runDir, type LayoutOracleUse } from './options.ts';

export type { LayoutOracleOptions, LayoutOracleUse } from './options.ts';

/** Actions on an element, which start with a selector on a page and a frame. */
const ON_ELEMENT = ['check', 'click', 'dblclick', 'dispatchEvent', 'fill', 'focus', 'hover', 'press', 'selectOption', 'setChecked', 'setInputFiles', 'tap', 'type', 'uncheck'] as const;
const LOCATOR = [...ON_ELEMENT, 'blur', 'clear', 'dragTo', 'pressSequentially', 'scrollIntoViewIfNeeded', 'selectText'] as const satisfies (keyof Locator)[];
const FRAME = [...ON_ELEMENT, 'dragAndDrop', 'goto', 'setContent'] as const satisfies (keyof Frame)[];
const PAGE = [...FRAME, 'close', 'goBack', 'goForward', 'reload', 'setViewportSize'] as const satisfies (keyof Page)[];
/** Not `mouse.move`, `mouse.up` and `keyboard.up`: they only go on with what another one started. */
const DEVICES = { keyboard: ['down', 'insertText', 'press', 'type'], mouse: ['click', 'dblclick', 'down', 'wheel'], touchscreen: ['tap'] } as const satisfies { [K in 'keyboard' | 'mouse' | 'touchscreen']: (keyof Page[K])[] };

type Method = (this: unknown, ...args: unknown[]) => Promise<unknown>;

/** What is saved of each page under test. */
interface Watched {
  capture: Capture;
  /** Groups what a capture does in the reports of Playwright. */
  step: (title: string, body: () => Promise<void>) => Promise<void>;
  timeout: number;
  /** Actions that run now. Playwright does some of them through others, and those show no new screen. */
  running: number;
  /** Whether the page showed something yet. */
  opened: boolean;
}

const watched = new WeakMap<Page, Watched>();
/** Classes of Playwright whose actions save the screen already. Playwright makes a new locator for each use, so there is no object to wrap. */
const wrapped = new WeakSet<object>();

/**
 * Saves the screen of `page` right before each action and at the end of each test, without changing the tests:
 *
 *     export const test = withLayoutOracle(base);
 *
 * It does nothing until `use` in the config has `layoutOracle: { dir }`. The reporter in `playwright-reporter` has to be
 * in the config too, as it writes down which tests ran. A capture never fails a test: what goes wrong is written down.
 */
export function withLayoutOracle<T extends PlaywrightTestArgs, W extends object>(base: TestType<T, W>): TestType<T & LayoutOracleUse, W> {
  // What `extend` asks for can't be worked out while T is open.
  const extend = base.extend.bind(base) as unknown as (fixtures: object) => TestType<T & LayoutOracleUse, W>;
  return extend({
    layoutOracle: [undefined, { option: true }],
    page: async ({ page, layoutOracle }: { page: Page } & LayoutOracleUse, use: (page: Page) => Promise<void>, info: ReturnType<TestType<T, W>['info']>) => {
      if (!layoutOracle) return use(page);
      const dir = runDir(layoutOracle, info.project.name, info.config.configFile);
      mkdirSync(dir, { recursive: true });
      const on: Watched = { step: (title, body) => base.step(title, body), capture: captureTo(dir, attemptIdOf(info.testId, info.retry), page, layoutOracle), timeout: layoutOracle.timeout ?? 3000, running: 0, opened: false };
      watched.set(page, on);
      wrapActions(page);
      hideFrames();
      await use(page);
      watched.delete(page);
      // One that the test closed was saved before that.
      await save(page, on, 'end');
    },
  });
}

function wrapActions(page: Page) {
  const root = page.locator('html');
  wrap(Object.getPrototypeOf(root), LOCATOR, (locator: Locator) => locator.page(), (locator) => locator);
  wrap(Object.getPrototypeOf(page.mainFrame()), FRAME, (frame: Frame) => frame.page(), (frame, name, selector) => target(frame, name, selector));
  wrap(Object.getPrototypeOf(page), PAGE, (one: Page) => one, (one, name, selector) => target(one, name, selector));
  // These know no page, and each page has its own.
  for (const [device, names] of Object.entries(DEVICES)) wrap(page[device as keyof typeof DEVICES], names, () => page, () => undefined);
}

const target = (on: Page | Frame, name: string, selector: unknown): Locator | undefined =>
  (name === 'dragAndDrop' || (ON_ELEMENT as readonly string[]).includes(name)) && typeof selector === 'string' ? on.locator(selector).first() : undefined;

/** Makes these methods save the screen first, when they are called on a page under test. */
function wrap<O extends object>(owner: O, names: readonly string[], pageOf: (on: O) => Page, elementOf: (on: O, name: string, first: unknown) => Locator | undefined) {
  if (wrapped.has(owner)) return;
  wrapped.add(owner);
  const methods = owner as Record<string, Method>;
  for (const name of names) {
    const act = methods[name];
    if (!act) throw new Error(`the layout oracle does not know this version of Playwright: it has no ${name}`);
    methods[name] = async function (this: unknown, ...args) {
      const page = pageOf(this as O);
      const on = watched.get(page);
      if (!on || on.running) return act.apply(this, args);
      on.running++;
      try {
        await save(page, on, name, elementOf(this as O, name, args[0]));
        return await act.apply(this, args);
      } finally {
        on.running--;
      }
    };
  }
}

async function save(page: Page, on: Watched, before: string, element?: Locator) {
  if (page.isClosed()) return;
  on.opened ||= !(await isBlank(page));
  if (!on.opened) return;
  const { capture, step, timeout } = on;
  await step('Save the layout', async () => {
    // The action waits for its element, and the screen before that is not yet the one that the test acts on. If it
    // does not come, the action says so.
    await element?.waitFor({ state: 'attached', timeout }).catch(() => {});
    await capture(before);
  });
}

let hidden = false;

/**
 * Leaves this file out of stack traces. Playwright takes the place of an action in a test, and its name, from the
 * stack, so each error would point here and not at the line of the test.
 */
function hideFrames() {
  if (hidden) return;
  hidden = true;
  const own = [import.meta.url, fileURLToPath(import.meta.url)];
  // That of Playwright, which finds the lines of the TypeScript.
  const prepare = Error.prepareStackTrace ?? ((error, frames) => [String(error), ...frames.map((frame) => `    at ${frame}`)].join('\n'));
  Error.prepareStackTrace = (error, frames) => prepare(error, frames.filter((frame) => !own.includes(frame.getFileName() ?? '')));
}

/** Whether nothing was opened yet. A page that `setContent` filled has this address too. */
const isBlank = async (page: Page) => page.url() === 'about:blank' && (await page.evaluate(() => !document.body?.childNodes.length).catch(() => false));
