import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseSpec } from '../src/spec.ts';

const spec = (rules: string) => () => parseSpec(`screen: s\nwhen: w\nrules:\n  - ${rules}\n`, 's.layout.yaml');

test('reads relations, settings and reasons', () => {
  assert.deepEqual(spec('min-size: [a]\n    width: 44\n    height: 44\n    why: touch')().rules, [
    { relation: 'min-size', elements: ['a'], settings: { width: 44, height: 44 }, why: 'touch' },
  ]);
});

for (const [what, rules, message] of [
  ['an unknown relation', 'alignright: [a, b]', /needs exactly one of/],
  ['an unknown setting', 'stacked: [a, b]\n    gapp: 8', /does not know "gapp"/],
  ['a missing setting', 'min-size: [a]\n    width: 44', /needs "height"/],
  ['too few elements', 'stacked: [a]', /takes two or more/],
  ['too many elements', 'inside: [a, b, c]', /takes two elements/],
  ['a setting that is not a number', 'stacked: [a, b]\n    gap: ">= 8"', /must be a number/],
] as const) {
  test(`refuses ${what}`, () => assert.throws(spec(rules), message));
}
