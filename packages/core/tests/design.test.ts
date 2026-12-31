import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { checkTree, loadDesign, NO_DESIGN, parseSpec, type Design, type UiTree } from '../src/index.ts';

/** Loads a design from the text of design.yaml and the tokens. */
async function designOf(yaml: string, tokens?: object, fonts: Record<string, object> = {}): Promise<Design> {
  const dir = mkdtempSync(join(tmpdir(), 'layout-design-'));
  try {
    writeFileSync(join(dir, 'design.yaml'), yaml);
    if (tokens) writeFileSync(join(dir, 'tokens.json'), JSON.stringify(tokens));
    mkdirSync(join(dir, 'fonts'));
    for (const [name, table] of Object.entries(fonts)) writeFileSync(join(dir, 'fonts', `${name}.json`), JSON.stringify(table));
    return await loadDesign(join(dir, 'design.yaml'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const TOKENS = 'tokens: tokens.json\n';
const px = (value: number) => ({ value, unit: 'px' });
const style = (fontFamily: string) => ({ $type: 'typography', $value: { fontFamily, fontSize: px(15), fontWeight: 400, lineHeight: 1.4 } });
const TABLE = { '15/400': { 65: 10 } };

const TREE: UiTree = {
  platform: 'ios',
  textScale: 1,
  root: {
    role: 'group',
    rect: { x: 0, y: 0, width: 402, height: 874 },
    children: [
      { role: 'text', testId: 'name', text: 'Tea', rect: { x: 16, y: 80, width: 86, height: 22 } },
      { role: 'button', testId: 'remove', text: 'Remove', rect: { x: 16, y: 300, width: 20, height: 20 } },
    ],
  },
};

test('without a design the checks that need none run, and the others say that they did not', () => {
  const { findings, notChecked } = checkTree(TREE);
  assert.deepEqual(findings.map(({ rule }) => rule), ['touch-target']);
  assert.ok(notChecked.some(({ rule, reason }) => rule === 'text-fit' && /no font for ios/.test(reason)));
});

test('every field and every group of tokens can be left out', async () => {
  for (const [yaml, tokens] of [['', undefined], ['ios-app-label: Shop\n', undefined], [TOKENS, {}], [TOKENS, { size: { touch: { $type: 'dimension', $value: px(44) } } }]] as const) {
    const design = await designOf(yaml, tokens);
    assert.deepEqual([design.styles, design.colors], [NO_DESIGN.styles, {}]);
  }
  assert.equal((await designOf('may-shorten:\n  card-*-name: 2\n')).mayShorten('card-tea-name'), 2);
});

test('text styles wait for the fonts, on each phone', async () => {
  const text = { text: { body: style('system-ui'), brand: style('Inter') } };
  const count = ({ styles }: Design) => [styles.ios.length, styles.android.length];
  assert.deepEqual(count(await designOf(TOKENS, text)), [0, 0]);
  // One style without a table would make its texts look cut off, so then there are none.
  assert.deepEqual(count(await designOf(`${TOKENS}fonts: { system-ui: { ios: sf }, Inter: inter }\n`, text, { sf: TABLE, inter: TABLE })), [2, 0]);
  await assert.rejects(designOf(`${TOKENS}fonts: { system-ui: sf }\n`, text, { sf: TABLE }), /no font for fontFamily "Inter" of style "brand"/);
  await assert.rejects(designOf(`${TOKENS}fonts: { system-ui: { andriod: sf } }\n`, text), /the font "system-ui" needs/);
});

test('a spec that names a token of a design that has none is refused', () => {
  const spec = (rule: string) => `version: 0\nname: s\nprecondition: { visible: $a }\nelements:\n  $a: { test-id: "a" }\nrules:\n  r: { expect: $a, ${rule} }\n`;
  assert.throws(() => parseSpec(spec('background: color.primary'), 's.layout.yaml'), /no colour "primary", as it has no colour tokens at all/);
  assert.throws(() => parseSpec(spec('min-size: size.touch'), 's.layout.yaml'), /no size "size.touch", as it has no size tokens at all/);
  assert.equal(parseSpec(spec('min-size: 44'), 's.layout.yaml').rules.length, 1);
});

test('a colour outside a scheme is refused', async () => {
  const primary = { $type: 'color', $value: { hex: '#1E5CFA' } };
  await assert.rejects(designOf(TOKENS, { color: { primary } }), /"color" must have a group for each scheme/);
});
