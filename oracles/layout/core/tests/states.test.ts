import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { loadSpecs, parseSpec } from '../src/layout/spec.ts';
import { loadSample } from '../src/samples.ts';
import type { UiNode, UiTree } from '../src/ui-tree/index.ts';
import { checkScreens, design, SHOP } from './helpers.ts';

const specs = loadSpecs(`${SHOP}specs`, design);

const IN_STOCK = 'android-product-all-bugs';
const SOLD_OUT = 'product-sold-out-end';

/** A sample's tree without the elements whose test ids are given, as if the app had not drawn them. */
function without(sample: string, ...ids: string[]): UiTree {
  const { tree } = loadSample(sample);
  const keep = ({ children, ...node }: UiNode): UiNode => ({ ...node, ...(children ? { children: children.filter(({ testId }) => !ids.includes(testId ?? '')).map(keep) } : {}) });
  return { ...tree, root: keep(tree.root) };
}

/** Checks a run of one test that captured these screens. */
const check = (...trees: UiTree[]) => checkScreens(trees.map((tree) => ({ tree, scrolledSinceFocus: false })), { specs });

const rules = (report: ReturnType<typeof check>) => report.findings.map(({ rule }) => rule);

test('an in-stock product without its stepper is a finding', () => {
  const missing = (report: ReturnType<typeof check>) => rules(report).filter((rule) => rule.startsWith('product-in-stock: '));
  assert.deepEqual(missing(check(loadSample(IN_STOCK).tree)), []);
  const report = check(without(IN_STOCK, 'product-quantity-decrease', 'product-quantity-value', 'product-quantity-increase'));
  assert.deepEqual(missing(report), ['product-in-stock: $decrease', 'product-in-stock: $quantity', 'product-in-stock: $increase']);
  assert.deepEqual(report.findings.find(({ rule }) => rule === 'product-in-stock: $quantity')!.data, { missing: 'product-quantity-value' });
});

test('a run without a sold-out product lists that state as never seen', () => {
  const { unchecked, gaps } = check(loadSample(IN_STOCK).tree);
  assert.deepEqual(unchecked['product-sold-out'], ['its screen never appeared: no screen showed product-bar, notify-me, without add-to-cart']);
  assert.equal(unchecked['product-in-stock'], undefined);
  // It rules out "Notify me", so that is not something it left unchecked.
  assert.equal(unchecked['product-in-stock: $notify-me'], undefined);
  assert.deepEqual(gaps, []);
});

test('a sold-out product is checked by its own state, and not as in stock', () => {
  const { unchecked } = check(loadSample(SOLD_OUT).tree);
  assert.match(unchecked['product-in-stock']![0]!, /never appeared/);
  assert.equal(unchecked['product-sold-out'], undefined);
});

test('a product in a state that no spec describes is a gap', () => {
  const neither = without(IN_STOCK, 'add-to-cart');
  const report = check(loadSample(SOLD_OUT).tree, neither, neither);
  assert.deepEqual(report.gaps, ['product is in a state that no spec describes, on 2 screens, first in shop, step 1']);
});

const parse = (head: string, precondition: string) =>
  parseSpec(`version: 0\nname: s\n${head}precondition: ${precondition}\nelements:\n  $a: { test-id: "a" }\n  $b: { test-id: "b" }\n  $row: { test-id: "row-{key}" }\nrules:\n  r: { expect: [$a, $b], presence: one }\n`, 's.layout.yaml', design);

test('a precondition takes one element or a list, and what must be absent', () => {
  assert.deepEqual(parse('', '{ visible: $a }').visible, ['$a']);
  const spec = parse('state-of: base\n', '{ visible: [$a], absent: $b }');
  assert.deepEqual([spec.visible, spec.absent, spec.stateOf], [['$a'], ['$b'], 'base']);
});

for (const [what, head, precondition, message] of [
  ['no visible element', '', '{ visible: [] }', /visible needs at least one element/],
  ['only an absent element', '', '{ absent: $a }', /needs "precondition: \{ visible/],
  ['an unknown key', '', '{ visible: $a, hidden: $b }', /precondition: does not know "hidden"/],
  ['an element that is both', '', '{ visible: [$a, $b], absent: $b }', /\$b can't be both visible and absent/],
  ['a repeated element', '', '{ visible: $a, absent: $row }', /\$row is a repeated element/],
  ['an undeclared element', '', '{ visible: $a, absent: $c }', /\$c is not declared/],
  ['a state of itself', 'state-of: s\n', '{ visible: $a }', /"state-of" must be the name of another spec/],
] as const) {
  test(`a spec with ${what} is refused`, () => assert.throws(() => parse(head, precondition), message));
}

test('state-of must name a spec that is not a state itself', () => {
  const dir = mkdtempSync(join(tmpdir(), 'layout-state-of-'));
  const write = (name: string, head: string) =>
    writeFileSync(join(dir, `${name}.layout.yaml`), `version: 0\nname: ${name}\n${head}precondition: { visible: $a }\nelements:\n  $a: { test-id: "a" }\n  $b: { test-id: "b" }\nrules:\n  r: { expect: [$a, $b], presence: one }\n`);
  try {
    write('one', 'state-of: base\n');
    assert.throws(() => loadSpecs(dir, design), /one: state-of names "base", and no spec has that name/);
    write('base', 'state-of: one\n');
    assert.throws(() => loadSpecs(dir, design), /state-of names "(base|one)", which is a state of/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
