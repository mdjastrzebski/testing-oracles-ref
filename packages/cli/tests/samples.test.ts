import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toTree } from '@layout-oracle/adapter-agent-device';
import { loadSample, sampleNames } from '@layout-oracle/adapter-agent-device/samples';
import { checkTree, loadDesign, loadSpecs } from '@layout-oracle/core';

import { SHOP } from './helpers.ts';

const design = await loadDesign(`${SHOP}design.yaml`);
const specs = loadSpecs(`${SHOP}specs`, design);

for (const name of sampleNames()) {
  test(`${name}: nothing is wrong on this screen of a real phone`, () => {
    const { snapshot, scrolled = false } = loadSample(name);
    assert.deepEqual(checkTree(toTree(snapshot), { design, specs, scrolledSinceFocus: scrolled }).findings, []);
  });
}
