import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import type { RunReport } from '@layout-oracle/core';

import { cli as run, withRun } from './helpers.ts';

const yaml = (...waivers: Record<string, string>[]) => waivers.map((w) => `- ${JSON.stringify(w)}`).join('\n');

/** Runs the CLI on a run of one sample screen, with these waivers. */
const cli = (command: string, waivers: string, sample = 'android-product-all-bugs') =>
  withRun(sample, (dir) => {
    writeFileSync(join(dir, 'waivers.yaml'), waivers);
    const result = run([command, ...(command === 'validate' ? [] : [dir]), '--waivers', join(dir, 'waivers.yaml')]);
    return { ...result, findings: command === 'validate' ? undefined : (JSON.parse(readFileSync(join(dir, 'findings.json'), 'utf8')) as RunReport).findings };
  });

const until = '2027-01-31';

test('check passes when waivers cover every finding, and lists them as waived', () => {
  const all = cli('check', '[]');
  assert.equal(all.code, 1);
  assert.ok(all.findings!.length > 1);
  // One waiver for each finding, on its first element; JSON keeps the quotes of a text element's name.
  const waivers = [...new Set(all.findings!.map(({ rule, elements }) => JSON.stringify({ rule, on: Object.keys(elements)[0]!, why: 'accepted', until })))];
  const waived = cli('check', waivers.map((w) => `- ${w}`).join('\n'));
  assert.equal(waived.code, 0, waived.out);
  assert.match(waived.out, new RegExp(`0 findings, ${all.findings!.length} waived`));
  assert.match(waived.out, /~ waived: /);
  // The rules still ran: what they found is in findings.json, which detection would read.
  assert.equal(waived.findings!.length, all.findings!.length);
});

test('check fails on a waiver that matched nothing', () => {
  const { code, out } = cli('check', yaml({ rule: 'overlap', on: 'nothing-here', why: 'x', until }), 'cart-full-discount');
  assert.equal(code, 1);
  assert.match(out, /the waiver for overlap on nothing-here \(until 2027-01-31\) matched no finding/);
});

test('validate refuses a waiver for a rule there is not', () => {
  const { code, out } = cli('validate', yaml({ rule: 'cart/no-such-rule', on: 'cart-total', why: 'x', until }));
  assert.equal(code, 1);
  assert.match(out, /names no rule there is/);
  assert.equal(cli('validate', yaml({ rule: 'cart/summary-column', on: 'cart-total', why: 'x', until })).code, 0);
});
