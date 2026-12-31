import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { test } from 'node:test';

import { PACKAGES, SHOP } from './helpers.ts';

/** A file of a package, by its path from `packages`, with what is in it. */
interface Source {
  path: string;
  code: string;
}

const SCOPE = '@layout-oracle/';
const NAMES = readdirSync(PACKAGES, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && readdirSync(join(PACKAGES, entry.name)).includes('package.json'))
  .map(({ name }) => name);

/** The packages of this scope that each one may import. An adapter that is not listed may import the core. */
const mayImport = (name: string) => (name === 'core' ? [] : name === 'cli' ? NAMES.filter((other) => other !== 'cli') : ['core']);

/** The folders in core/src that each one may import. The files next to them may import all. */
const IN_CORE: Record<string, string[]> = { 'ui-tree': [], run: ['ui-tree'], layout: ['ui-tree', 'run'] };

/** The packages that each one lists. The code in src can't count on those for development. */
const DEPENDENCIES = Object.fromEntries(NAMES.map((name) => {
  const { dependencies = {}, peerDependencies = {}, devDependencies = {} } = JSON.parse(readFileSync(join(PACKAGES, name, 'package.json'), 'utf8')) as Record<string, Record<string, string>>;
  return [name, { src: Object.keys({ ...dependencies, ...peerDependencies }), all: Object.keys({ ...dependencies, ...peerDependencies, ...devDependencies }) }];
}));

/** What drives a browser. A project brings its own, so the DOM adapter lists it as an optional peer, and uses only its types. */
const BROWSER_TOOLS = ['playwright', '@playwright/test', 'e2e', '@e2e-dev/web'];

/** Every module that a file names, also for types only, in `import()` and in `/// <reference>`. */
const importsOf = (code: string) =>
  [...code.replace(/\/\*[\s\S]*?\*\//g, ' ').matchAll(/^\s*(?:import|export)\b[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]|\bimport\s*\(?\s*['"]([^'"]+)['"]|<reference\s+path=["']([^"']+)["']/gm)].map(([, from, module, path]) => (from ?? module ?? path)!);

/** What is wrong with the imports of a file. */
function broken({ path, code }: Source): string[] {
  const [name, folder, area] = path.split('/') as [string, string, string];
  const hidden = /\brequire\s*\(|\bimport\s*\(\s*[^'"\s]/.test(code) ? [`${path} loads a module that this test can't read: use import with a plain name`] : [];
  return hidden.concat(importsOf(code).flatMap((module) => {
    const at = `${path} imports ${module}`;
    if (module.startsWith('@oracles/')) return [`${at}: the packages do not know the rest of the repo`];
    if (module.startsWith(SCOPE)) {
      const to = module.slice(SCOPE.length).split('/')[0]!;
      return mayImport(name).includes(to) ? [] : [`${at}: ${name} may not import ${to}`];
    }
    if (module.startsWith('node:')) return [];
    if (!module.startsWith('.')) {
      const tool = BROWSER_TOOLS.some((one) => module === one || module.startsWith(`${one}/`));
      if (name === 'adapter-dom' && folder === 'src' && tool && !new RegExp(`^\\s*(?:import|export) type\\b[^;]*['"]${module}['"]`, 'm').test(code)) return [`${at}: only its types, as a project brings its own`];
      const known = DEPENDENCIES[name]?.[folder === 'src' ? 'src' : 'all'] ?? [];
      return known.some((dependency) => module === dependency || module.startsWith(`${dependency}/`)) ? [] : [`${at}: it is not in the dependencies of ${name}`];
    }
    const target = join(dirname(path), module);
    if (!target.startsWith(`${name}/`)) return [`${at}: another package is imported by its name`];
    if (name !== 'core' || folder !== 'src' || !IN_CORE[area]) return [];
    const [, , to] = target.split('/') as [string, string, string];
    return to === area || IN_CORE[area].includes(to) ? [] : [`${at}: ${area}/ may not import ${to}`];
  }));
}

const files = (dir: string): Source[] =>
  readdirSync(join(PACKAGES, dir), { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.ts'))
    .map((file) => ({ path: join(dir, file), code: readFileSync(join(PACKAGES, dir, file), 'utf8') }));
const sources = NAMES.flatMap((name) => files(`${name}/src`));

test('every package keeps to the import rules, its tests too', () => {
  assert.deepEqual([...NAMES].sort(), ['adapter-agent-device', 'adapter-dom', 'cli', 'core']);
  const all = [...sources, ...NAMES.flatMap((name) => files(`${name}/tests`))].filter(({ path }) => path !== relative(PACKAGES, import.meta.filename));
  assert.ok(all.length > 40 && all.some(({ code }) => importsOf(code).length > 3));
  assert.deepEqual(all.flatMap(broken), []);
});

test('the DOM adapter brings no browser tool of its own', () => {
  const { dependencies, peerDependencies, peerDependenciesMeta } = JSON.parse(readFileSync(join(PACKAGES, 'adapter-dom/package.json'), 'utf8')) as Record<string, Record<string, unknown>>;
  assert.deepEqual(Object.keys(dependencies!), ['@layout-oracle/core']);
  assert.deepEqual(peerDependenciesMeta, Object.fromEntries(Object.keys(peerDependencies!).map((name) => [name, { optional: true }])));
});

for (const [path, line] of [
  ['core/src/layout/check.ts', "import { agentDeviceAdapter } from '@layout-oracle/adapter-agent-device';"],
  ['core/src/index.ts', "export * from '@layout-oracle/cli';"],
  ['core/src/run/format.ts', "const adapter = await import('@layout-oracle/adapter-agent-device');"],
  ['core/src/layout/check.ts', "import type { RawNode } from '../../../adapter-agent-device/src/index.ts';"],
  ['core/src/layout/check.ts', "import config from '../../../../apps/shop/e2e.config.ts';"],
  ['core/src/ui-tree/tree.ts', "import type { RunInfo } from '../run/format.ts';"],
  ['core/src/ui-tree/tree.ts', "import '../layout/check.ts';"],
  ['core/src/ui-tree/tree.ts', "import { checkRun } from '../index.ts';"],
  ['core/src/run/format.ts', "import {\n  checkRun,\n} from '../layout/check.ts';"],
  ['adapter-agent-device/src/translate.ts', "import { cli } from '@layout-oracle/cli';"],
  ['adapter-agent-device/src/translate.ts', "import { domAdapter } from '@layout-oracle/adapter-dom';"],
  ['adapter-agent-device/src/translate.ts', "import { toScreen } from '../../core/src/layout/screen.ts';"],
  ['core/src/run/translate.ts', "import { domAdapter } from '@layout-oracle/adapter-dom';"],
  ['core/src/layout/check.ts', "import type { RawPage } from '../../../adapter-dom/src/index.ts';"],
  ['adapter-dom/src/translate.ts', "import { toTree } from '@layout-oracle/adapter-agent-device';"],
  ['adapter-dom/src/translate.ts', "import { cli } from '@layout-oracle/cli';"],
  ['adapter-dom/src/capture/capture.ts', "import { launch } from 'puppeteer';"],
  ['adapter-dom/src/playwright/reporter.ts', "import { test } from '@playwright/test';"],
  ['adapter-dom/src/capture/capture.ts', "import { type Page, chromium } from 'playwright';"],
  ['cli/src/cli.ts', "import { toScreen } from '../../core/src/layout/screen.ts';"],
  ['core/src/layout/check.ts', "import tokens from '@oracles/shop';"],
  ['core/src/layout/check.ts', "import type { E2EConfig } from 'e2e';"],
  ['core/src/layout/check.ts', "import { snapshot } from 'agent-device';"],
  ['core/src/layout/check.ts', "const adapter = await import(`@layout-oracle/adapter-agent-device`);"],
  ['core/src/layout/check.ts', "const adapter = require('@layout-oracle/adapter-agent-device');"],
  ['core/src/layout/check.ts', "const adapter = await import(name);"],
  ['core/src/layout/check.ts', "import { cli } from /* the commands */ '@layout-oracle/cli';"],
] as const) {
  test(`${path} may not say: ${line.replace(/\s+/g, ' ')}`, () => assert.equal(broken({ path, code: line }).length, 1));
}

test('the e2e tests import only the capture', () => {
  const shop = join(PACKAGES, '../apps/shop');
  const code = ['e2e.config.ts', ...readdirSync(join(shop, 'e2e'), { recursive: true, encoding: 'utf8' }).map((file) => join('e2e', file))]
    .filter((file) => /\.(ts|mjs)$/.test(file))
    .flatMap((file) => importsOf(readFileSync(join(shop, file), 'utf8')));
  assert.deepEqual([...new Set(code.filter((module) => module.includes('layout-oracle') || module.includes('packages/')))], ['@layout-oracle/adapter-agent-device/capture']);
});

test('the web shop names the oracle only in its config and its fixtures', () => {
  const shop = join(PACKAGES, '../apps/shop-web');
  const code = ['playwright.config.ts', ...['src', 'e2e'].flatMap((dir) => readdirSync(join(shop, dir), { recursive: true, encoding: 'utf8' }).map((file) => join(dir, file)))].filter((file) => /\.tsx?$/.test(file));
  assert.ok(code.includes('e2e/tests/cart.spec.ts') && code.includes('src/main.tsx'));
  const uses = code.flatMap((file) => importsOf(readFileSync(join(shop, file), 'utf8')).filter((module) => module.includes('layout-oracle') || module.includes('packages/')).map((module) => [file, module]));
  assert.deepEqual(uses, [['playwright.config.ts', '@layout-oracle/adapter-dom/playwright'], ['e2e/fixtures/test.ts', '@layout-oracle/adapter-dom/playwright']]);
});

test('the core and the adapters name no file of the shop or of the test page, and the core no raw node', () => {
  const shop = [
    ...readdirSync(SHOP, { withFileTypes: true }).filter((entry) => entry.isFile() && entry.name !== 'package.json').map(({ name }) => name),
    ...['specs', 'fonts', 'scripts'].flatMap((dir) => readdirSync(join(SHOP, dir)).map((file) => file.replace(/\..*$/, ''))).filter((name) => name.includes('-') || name === 'roboto'),
    ...readdirSync(join(SHOP, 'specs')),
  ];
  const page = readdirSync(join(PACKAGES, 'adapter-dom/tests/page')).flatMap((file) => [file, file.replace(/\..*$/, '')]).filter((name) => !['design', 'tokens'].includes(name));
  assert.ok(page.includes('basket.html') && page.includes('basket'));
  assert.ok(shop.includes('design.yaml') && shop.includes('cart.layout.yaml') && shop.includes('product-in-stock') && shop.includes('san-francisco'));
  const named = (list: Source[], words: string[]) => list.flatMap(({ path, code }) => words.filter((word) => code.includes(word)).map((word) => `${path}: ${word}`));
  assert.deepEqual(named(sources.filter(({ path }) => !path.startsWith('cli/')), [...shop, ...page]), []);
  assert.deepEqual(named(sources.filter(({ path }) => path.startsWith('core/')), ['RawNode', 'RawSnapshot']), []);
});

test('the checks read the platform only for fonts and the text size', () => {
  const reads = sources.filter(({ path, code }) => path.startsWith('core/src/layout/') && /\bplatform\b/.test(code.replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, ''))).map(({ path }) => path.slice('core/src/layout/'.length));
  // `screen.ts` hands it on, and `design.ts` loads the fonts for each. In `planted.ts` and `detection.ts` it is the target of the run.
  assert.deepEqual(reads.sort(), ['design.ts', 'detection.ts', 'planted.ts', 'rules/contrast.ts', 'rules/text-fit.ts', 'screen.ts', 'text-size.ts']);
});

test('the core has no branch for the web', () => {
  const says = sources.filter(({ path, code }) => path.startsWith('core/src/') && /\bweb\b/.test(code.replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, ''))).map(({ path, code }) => [path.slice('core/src/'.length), code.match(/.*\bweb\b.*/g)!.filter((line) => !/^\s*(\/\/|\*)/.test(line)).length]);
  // The list of platforms, and the styles for each: none for the web.
  assert.deepEqual(says, [['layout/design.ts', 1], ['ui-tree/tree.ts', 1]]);
});
