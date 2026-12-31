import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as raw from '@layout-oracle/adapter-agent-device/samples';
import { formatSample, sampleNames } from '@layout-oracle/core/samples';

import { translateSample } from '../src/sample.ts';
import { PACKAGES } from './helpers.ts';

test('the core has the UI tree of every capture that is kept, and no other', () => {
  assert.deepEqual(sampleNames().sort(), raw.sampleNames().sort());
});

for (const name of raw.sampleNames()) {
  test(`${name}: the saved UI tree is what the adapter gives now; else run \`bun run sample\``, () => {
    assert.equal(readFileSync(`${PACKAGES}core/samples/${name}.json`, 'utf8'), formatSample(translateSample(name)));
  });
}
