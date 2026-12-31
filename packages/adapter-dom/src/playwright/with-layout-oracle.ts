import { AsyncLocalStorage } from 'node:async_hooks';
import { mkdirSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
// Types only: the project brings its own Playwright, and this package must not load another.
import type { Frame, Locator, Page, PlaywrightTestArgs, TestType } from '@playwright/test';

import { captureTo, GRACE, type Recorder } from '../capture/capture.ts';
import { attemptIdOf, runDir, type LayoutOracleUse } from './options.ts';

export type { LayoutOracleOptions, LayoutOracleUse } from './options.ts';

/** Actions on an element, which start with a selector on a page and a frame. */
const ON_ELEMENT = ['check', 'click', 'dblclick', 'dispatchEvent', 'fill', 'focus', 'hover', 'press', 'selectOption', 'setChecked', 'setInputFiles', 'tap', 'type', 'uncheck'] as const;
const LOCATOR = [...ON_ELEMENT, 'blur', 'clear', 'dragTo', 'drop', 'pressSequentially', 'scrollIntoViewIfNeeded', 'selectText'] as const satisfies (keyof Locator)[];
const FRAME = [...ON_ELEMENT, 'dragAndDrop', 'goto', 'setContent'] as const satisfies (keyof Frame)[];
const PAGE = [...FRAME, 'close', 'emulateMedia', 'goBack', 'goForward', 'reload', 'setViewportSize'] as const satisfies (keyof Page)[];
/** Not `mouse.move`, `mouse.up` and `keyboard.up`: they only go on with what another one started. */
const DEVICES = { keyboard: ['down', 'insertText', 'press', 'type'], mouse: ['click', 'dblclick', 'down', 'wheel'], touchscreen: ['tap'] } as const satisfies { [K in 'keyboard' | 'mouse' | 'touchscreen']: (keyof Page[K])[] };

type Method = (this: unknown, ...args: unknown[]) => Promise<unknown>;

/** Every method that saves the screen first. A test compares them with all that the version of Playwright here has. */
export const ACTIONS = { locator: LOCATOR, frame: FRAME, page: PAGE, ...DEVICES } as const;

/** What is saved of each page under test. */
interface Watched extends Recorder {
  /** Groups what a capture does in the reports of Playwright. */
  step: (title: string, body: () => Promise<void>) => Promise<void>;
  timeout: number;
  /** Gives the test more time, or the time that it had. */
  addTime: (ms: number) => void;
  /** Ends with the last capture that was asked for. They take turns, so that actions start in the order of the test. */
  last: Promise<void>;
  /** Whether the page showed something yet. */
  opened: boolean;
  /** Whether the test closed the page itself, so that its last screen was saved before that. */
  closed: boolean;
}

const watched = new WeakMap<Page, Watched>();
/** Classes of Playwright whose actions save the screen already. Playwright makes a new locator for each use, so there is no object to wrap. */
const wrapped = new WeakSet<object>();
/** The page whose action runs. Playwright does some actions through others, and those show no new screen. */
const acting = new AsyncLocalStorage<Page>();
/** The page of the test that runs now, as a worker runs one at a time. */
let current: Watched | undefined;
/** Other pages that the report was told of. */
let others = new WeakSet<Page>();
/** Methods that this version of Playwright does not have. */
const missing = new Set<string>();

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
      const on: Watched = {
        ...captureTo(dir, attemptIdOf(info.testId, info.retry), page, layoutOracle),
        step: (title, body) => base.step(title, body),
        timeout: layoutOracle.timeout ?? 3000,
        // 0 is no limit.
        addTime: (ms) => { if (info.timeout) info.setTimeout(info.timeout + ms); },
        last: Promise.resolve(),
        opened: false,
        closed: false,
      };
      watched.set(page, on);
      wrapActions(page);
      for (const name of missing) tell(on, 'start', `this version of Playwright has no ${name}, so the screens before it may be missing`);
      const showFrames = hideFrames();
      const context = page.context();
      const onPage = (other: Page) => tellOf(other, on);
      context.on('page', onPage);
      current = on;
      others = new WeakSet();
      try {
        await use(page);
      } finally {
        current = undefined;
        context.off('page', onPage);
        watched.delete(page);
        if (!page.isClosed()) await save(page, on, 'end');
        else if (on.opened && !on.closed) tell(on, 'end', 'the page was closed before its last screen was saved');
        showFrames();
      }
    },
  });
}

function wrapActions(page: Page) {
  const root = page.locator('html');
  wrap('locator', Object.getPrototypeOf(root), LOCATOR, (locator: Locator) => locator.page(), (locator) => locator);
  wrap('frame', Object.getPrototypeOf(page.mainFrame()), FRAME, (frame: Frame) => frame.page(), (frame, name, selector) => target(frame, name, selector));
  wrap('page', Object.getPrototypeOf(page), PAGE, (one: Page) => one, (one, name, selector) => target(one, name, selector));
  // These know no page, and each page has its own.
  for (const [device, names] of Object.entries(DEVICES)) wrap(device, page[device as keyof typeof DEVICES], names, () => page, () => undefined);
}

const target = (on: Page | Frame, name: string, selector: unknown): Locator | undefined =>
  (name === 'dragAndDrop' || (ON_ELEMENT as readonly string[]).includes(name)) && typeof selector === 'string' ? on.locator(selector).first() : undefined;

/** Makes these methods save the screen first, when they are called on a page under test. */
function wrap<O extends object>(kind: string, owner: O, names: readonly string[], pageOf: (on: O) => Page, elementOf: (on: O, name: string, first: unknown) => Locator | undefined) {
  if (wrapped.has(owner)) return;
  wrapped.add(owner);
  const methods = owner as Record<string, Method>;
  for (const name of names) {
    const act = methods[name];
    if (!act) {
      missing.add(`${kind}.${name}`);
      continue;
    }
    methods[name] = function (this: unknown, ...args) {
      const page = pageOf(this as O);
      const on = watched.get(page);
      if (!on && current && !acting.getStore()) tellOf(page, current);
      return !on || acting.getStore() === page ? act.apply(this, args) : saveAndAct(page, on, name, elementOf(this as O, name, args[0]), () => act.apply(this, args), limitOf(args));
    };
  }
}

async function saveAndAct(page: Page, on: Watched, name: string, element: Locator | undefined, act: () => Promise<unknown>, limit: number) {
  await save(page, on, name, element, limit);
  if (name === 'close') on.closed = true;
  return await acting.run(page, act);
}

/** The time that an action has by its own options. A test can use a short one for what may not be there. */
function limitOf(args: unknown[]): number {
  const { timeout } = (args.at(-1) ?? {}) as { timeout?: unknown };
  return typeof timeout === 'number' && timeout > 0 ? timeout : Infinity;
}

/** Saves the screen when it is its turn. It never rejects, and gives the test back the time that it took. */
function save(page: Page, on: Watched, before: string, element?: Locator, limit = Infinity): Promise<void> {
  return (on.last = on.last.then(async () => {
    if (page.isClosed()) return;
    const wait = Math.min(on.timeout, limit);
    const start = performance.now();
    // Before it starts, as the time of the test could end during it.
    const extra = Math.ceil(wait + on.timeout + 2 * GRACE);
    on.addTime(extra);
    try {
      on.opened ||= !(await isBlank(page));
      if (!on.opened) return;
      await on.step('Save the layout', async () => {
        // The action waits for its element, and the screen before that is not yet the one that the test acts on. If it
        // does not come, the action says so.
        await element?.waitFor({ state: 'attached', timeout: wait }).catch(() => {});
        await on.capture(before);
      });
    } catch (error) {
      warn(before, error);
    } finally {
      on.addTime(Math.ceil(performance.now() - start) - extra);
    }
  }));
}

/** Writes down what is missing in the run. */
function tell(on: Watched, before: string, why: string) {
  try {
    on.miss(before, why);
  } catch (error) {
    warn(before, error);
  }
}

/** Says once that a page other than that of the test is not saved. */
function tellOf(page: Page, on: Watched) {
  if (others.has(page)) return;
  others.add(page);
  tell(on, 'other page', 'the test uses another page too, and only its own page is saved');
}

/** For when not even the run can be written. The test goes on. */
const warn = (before: string, error: unknown) => process.emitWarning(`the screen before "${before}" could not be saved: ${(error as Error).message}`, 'LayoutOracleWarning');

const OWN = [import.meta.url, fileURLToPath(import.meta.url)];

/**
 * Leaves this file out of stack traces, until the function that it returns is called. Playwright takes the place of an
 * action in a test, and its name, from the stack, so each error would point here and not at the line of the test.
 */
function hideFrames(): () => void {
  const before = Error.prepareStackTrace;
  // That of Playwright, which finds the lines of the TypeScript.
  const prepare = before ?? ((error, frames) => [String(error), ...frames.map((frame) => `    at ${frame}`)].join('\n'));
  const own: typeof Error.prepareStackTrace = (error, frames) => prepare(error, frames.filter((frame) => !OWN.includes(frame.getFileName() ?? '')));
  Error.prepareStackTrace = own;
  return () => {
    // Another tool can have put its own over it.
    if (Error.prepareStackTrace === own) Error.prepareStackTrace = before;
  };
}

/** Whether nothing was opened yet. A page that `setContent` filled has this address too. */
const isBlank = async (page: Page) => page.url() === 'about:blank' && (await Promise.race([page.evaluate(() => !document.body?.childNodes.length).catch(() => false), sleep(GRACE, false, { ref: false })]));
