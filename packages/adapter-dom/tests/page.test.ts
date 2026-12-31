import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkTree, loadDesign, loadSpecs, type UiTree } from '@layout-oracle/core';

import { found, openBasket, page, PAGE_DIR, scrollList, treeNow, withoutCoverage } from './helpers.ts';

const design = await loadDesign(`${PAGE_DIR}design.yaml`);
const specs = loadSpecs(PAGE_DIR, design);
// There is no screenshot and no font table in any of these.
const check = (tree: UiTree) => checkTree(tree, { design, specs });

test('the page without bugs gives no findings, with the list at its start, in the middle and at its end', async () => {
  await openBasket();
  const tops = [];
  for (const at of [0, 0.5, 1]) {
    await scrollList(at);
    const report = check(await treeNow());
    assert.deepEqual(found(report), [], `at ${at}`);
    for (const rule of ['contrast', 'text-fit', 'basket/pay (background)', 'basket/pay (text-color)', 'ragged-values']) {
      assert.ok(!report.notChecked.some((one) => one.rule === rule), `${rule} was checked`);
    }
    tops.push(await page.getByTestId('basket-list').evaluate((list) => list.scrollTop));
  }
  assert.ok(tops[0] === 0 && tops[1]! > 50 && tops[2]! > tops[1]! + 50, `the list scrolls: ${tops}`);
});

for (const { bug, at = 0, finds } of [
  { bug: 'text-past-side', finds: ['off-screen: item-tea-note'] },
  { bug: 'texts-overlap', finds: ['overlap: item-coffee-name, item-coffee-note'] },
  { bug: 'small-button', finds: ['touch-target: item-tea-remove'] },
  { bug: 'row-under-bar', at: 1, finds: ['item-rice-name', 'item-rice-remove', 'text "✕"', 'item-rice-note'].map((name) => `stuck-under-bar: ${name}, basket-summary`) },
  { bug: 'label-cut', finds: ['text-fit: label-delivery'] },
  { bug: 'faint-text', finds: ['contrast: item-tea-note'] },
  { bug: 'ragged-amounts', finds: ['ragged-values: label-items, label-delivery, label-total'] },
  { bug: 'wrong-button-color', finds: ['basket/pay (background): basket-pay'] },
  { bug: 'button-off-center', finds: ['basket/pay-is-centered (align): basket-summary, basket-pay'] },
]) {
  test(`${bug}: gives a finding of its check, and no other`, async () => {
    await openBasket(bug, at);
    assert.deepEqual(found(check(await treeNow())), finds);
  });
}

test('stuck-under-bar: the row under the bar only counts once the list can scroll no further', async () => {
  const stuck = async (bug: string | undefined, at: number) => {
    await openBasket(bug, at);
    return found(check(await treeNow())).filter((one) => one.startsWith('stuck-under-bar: item-rice-name'));
  };
  const last = async () => (await page.getByTestId('item-rice-name').boundingBox())!.y;
  assert.deepEqual(await stuck('row-under-bar', 0.95), []);
  const [bar, before] = [(await page.getByTestId('basket-summary').boundingBox())!.y, await last()];
  assert.equal((await stuck('row-under-bar', 1)).length, 1);
  assert.ok(before > bar && (await last()) > bar, 'the same row was under the bar both times');
  // With room for the bar at the end of the list, the row comes out.
  assert.deepEqual(await stuck(undefined, 1), []);
});

test('without coveredBy, the same page gives the result of the estimate', async () => {
  await openBasket(undefined, 0.5);
  assert.deepEqual(found(check(withoutCoverage(await treeNow()))), []);
  await openBasket('row-under-bar', 1);
  const tree = await treeNow();
  assert.deepEqual(found(check(withoutCoverage(tree))), found(check(tree)));
});
