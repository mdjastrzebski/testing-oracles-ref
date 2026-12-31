import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toTree } from '@layout-oracle/adapter-agent-device';
import { loadSample, sampleNames } from '@layout-oracle/adapter-agent-device/samples';
import { checkTree, loadDesign, loadSpecs } from '@layout-oracle/core';

import { SHOP } from './helpers.ts';

const design = await loadDesign(`${SHOP}design.yaml`);
const specs = loadSpecs(`${SHOP}specs`, design);

/** What the oracle finds on each saved screen of a phone, from the raw capture on. A screen that is not listed has no finding. */
const FINDINGS: Record<string, string[]> = {
  'addresses-under-header': ['stuck-under-bar: address-a1, the header'],
  'android-product-all-bugs': [
    'off-screen: size-44',
    'off-screen: size-45',
    'off-screen: text "45"',
    'touch-target: product-quantity-decrease',
    'product/photo-is-square (aspect-ratio): product-image',
  ],
  'catalog-names-clipped': [
    'overlap: product-card-p13-name, product-card-p13-price',
    'overlap: product-card-p14-name, product-card-p14-price',
    'overlap: product-card-p15-name, product-card-p15-price',
    'overlap: product-card-p16-name, product-card-p16-price',
    'overlap: product-card-p17-name, product-card-p17-price',
    'overlap: product-card-p18-name, product-card-p18-price',
    'catalog/card-text (column): product-card-p13-name, product-card-p13-price',
    'catalog/card-text (column): product-card-p14-name, product-card-p14-price',
    'catalog/card-text (column): product-card-p15-name, product-card-p15-price',
    'catalog/card-text (column): product-card-p16-name, product-card-p16-price',
    'catalog/name-fits-its-box (inside): product-card-p13-name, product-card-p13-name-box',
    'catalog/name-fits-its-box (inside): product-card-p14-name, product-card-p14-name-box',
    'catalog/name-fits-its-box (inside): product-card-p15-name, product-card-p15-name-box',
    'catalog/name-fits-its-box (inside): product-card-p16-name, product-card-p16-name-box',
  ],
  'product-bar-covers-review': ['stuck-under-bar: reviews-summary, product-bar', 'stuck-under-bar: write-review, product-bar'],
};

test('the findings are of screens there are', () => assert.deepEqual(Object.keys(FINDINGS).filter((name) => !sampleNames().includes(name)), []));

for (const name of sampleNames()) {
  test(`${name}: from the capture of a phone to the findings`, () => {
    const { snapshot, scrolled = false } = loadSample(name);
    const { findings } = checkTree(toTree(snapshot), { design, specs, scrolledSinceFocus: scrolled });
    assert.deepEqual(findings.map(({ rule, elements }) => `${rule}: ${Object.keys(elements).join(', ')}`), FINDINGS[name] ?? []);
  });
}
