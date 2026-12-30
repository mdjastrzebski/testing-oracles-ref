import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { test } from 'node:test';

import { SHOP } from './helpers.ts';

/** A file of a package, by its path from `oracles/layout`, with what is in it. */
interface Source {
  path: string;
  code: string;
}

const SCOPE = '@layout-oracle/';
const NAMES = readdirSync(SHOP, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && readdirSync(join(SHOP, entry.name)).includes('package.json'))
  .map(({ name }) => name);

/** The packages of this scope that each one may import. An adapter that is not listed may import the core. */
const mayImport = (name: string) => (name === 'core' ? [] : name === 'cli' ? NAMES.filter((other) => other !== 'cli') : ['core']);

/** The folders in core/src that each one may import. The files next to them may import all. */
const IN_CORE: Record<string, string[]> = { 'ui-tree': [], run: ['ui-tree'], layout: ['ui-tree', 'run'] };

/** Every module that a file names, also for types only, in `import()` and in `/// <reference>`. */
const importsOf = (code: string) =>
  [...code.matchAll(/\b(?:from|import)\s*\(?\s*['"]([^'"]+)['"]|<reference\s+path=["']([^"']+)["']/g)].map(([, module, path]) => (module ?? path)!);

/** What is wrong with the imports of a file. */
function broken({ path, code }: Source): string[] {
  const [name, folder, area] = path.split('/') as [string, string, string];
  return importsOf(code).flatMap((module) => {
    const at = `${path} imports ${module}`;
    if (module.startsWith('@oracles/')) return [`${at}: the packages do not know the rest of the repo`];
    if (module.startsWith(SCOPE)) {
      const to = module.slice(SCOPE.length).split('/')[0]!;
      return mayImport(name).includes(to) ? [] : [`${at}: ${name} may not import ${to}`];
    }
    if (!module.startsWith('.')) return [];
    const target = join(dirname(path), module);
    if (!target.startsWith(`${name}/`)) return [`${at}: another package is imported by its name`];
    if (name !== 'core' || folder !== 'src' || !IN_CORE[area]) return [];
    const [, , to] = target.split('/') as [string, string, string];
    return to === area || IN_CORE[area].includes(to) ? [] : [`${at}: ${area}/ may not import ${to}`];
  });
}

const files = (dir: string): Source[] =>
  readdirSync(join(SHOP, dir), { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.ts'))
    .map((file) => ({ path: join(dir, file), code: readFileSync(join(SHOP, dir, file), 'utf8') }));
const sources = NAMES.flatMap((name) => files(`${name}/src`));

test('every package keeps to the import rules, its tests too', () => {
  assert.deepEqual([...NAMES].sort(), ['adapter-agent-device', 'cli', 'core']);
  const all = [...sources, ...NAMES.flatMap((name) => files(`${name}/tests`))].filter(({ path }) => path !== relative(SHOP, import.meta.filename));
  assert.ok(all.length > 40 && all.some(({ code }) => importsOf(code).length > 3));
  assert.deepEqual(all.flatMap(broken), []);
});

for (const [path, line] of [
  ['core/src/layout/check.ts', "import { agentDeviceAdapter } from '@layout-oracle/adapter-agent-device';"],
  ['core/src/index.ts', "export * from '@layout-oracle/cli';"],
  ['core/src/run/format.ts', "const adapter = await import('@layout-oracle/adapter-agent-device');"],
  ['core/src/layout/check.ts', "import type { RawNode } from '../../../adapter-agent-device/src/index.ts';"],
  ['core/src/layout/check.ts', "import config from '../../../../../e2e/e2e.config.ts';"],
  ['core/src/ui-tree/tree.ts', "import type { RunInfo } from '../run/format.ts';"],
  ['core/src/ui-tree/tree.ts', "import '../layout/check.ts';"],
  ['core/src/ui-tree/tree.ts', "import { checkRun } from '../index.ts';"],
  ['core/src/run/format.ts', "import {\n  checkRun,\n} from '../layout/check.ts';"],
  ['adapter-agent-device/src/translate.ts', "import { cli } from '@layout-oracle/cli';"],
  ['adapter-agent-device/src/translate.ts', "import { domAdapter } from '@layout-oracle/adapter-dom';"],
  ['adapter-agent-device/src/translate.ts', "import { toScreen } from '../../core/src/layout/screen.ts';"],
  ['cli/src/cli.ts', "import { toScreen } from '../../core/src/layout/screen.ts';"],
  ['core/src/layout/check.ts', "import tokens from '@oracles/shop';"],
] as const) {
  test(`${path} may not say: ${line.replace(/\s+/g, ' ')}`, () => assert.equal(broken({ path, code: line }).length, 1));
}

test('the core and the adapters name no file of the shop, and the core no raw node', () => {
  const shop = [
    ...readdirSync(SHOP, { withFileTypes: true }).filter((entry) => entry.isFile() && !['package.json', 'README.md'].includes(entry.name)).map(({ name }) => name),
    ...['specs', 'fonts', 'scripts'].flatMap((dir) => readdirSync(join(SHOP, dir)).map((file) => file.replace(/\..*$/, ''))).filter((name) => name.includes('-') || name === 'roboto'),
  ];
  assert.ok(shop.includes('design.yaml') && shop.includes('product-in-stock') && shop.includes('san-francisco'));
  const named = (list: Source[], words: string[]) => list.flatMap(({ path, code }) => words.filter((word) => code.includes(word)).map((word) => `${path}: ${word}`));
  assert.deepEqual(named(sources.filter(({ path }) => !path.startsWith('cli/')), shop), []);
  assert.deepEqual(named(sources.filter(({ path }) => path.startsWith('core/')), ['RawNode', 'RawSnapshot']), []);
});

test('the checks read the platform only for fonts and the text size', () => {
  const reads = sources.filter(({ path, code }) => path.startsWith('core/src/layout/') && /\bplatform\b/.test(code.replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, ''))).map(({ path }) => path.slice('core/src/layout/'.length));
  // `screen.ts` hands it on, and `design.ts` loads the fonts for each. In `planted.ts` and `detection.ts` it is the target of the run.
  assert.deepEqual(reads.sort(), ['design.ts', 'detection.ts', 'planted.ts', 'rules/text-fit.ts', 'screen.ts', 'text-size.ts']);
});
