import assert from 'node:assert/strict';
import { test } from 'node:test';

import { validateTree, type UiNode, type UiState, type UiStyle, type UiTextMetrics, type UiTree } from '../src/index.ts';

const rect = { x: 0, y: 0, width: 402, height: 874 };
/** A tree whose second element has these fields. */
const treeWith = (fields: object) => ({ platform: 'web', root: { role: 'group', rect, children: [{ role: 'group', rect }, { role: 'text', rect, ...fields }] } });

test('a tree with every field is valid', () => {
  const all = {
    testId: 'a', text: 'A', clippedEdges: ['left', 'top'], coveredBy: ['cart-summary', 'button "Pay"'],
    state: { disabled: true, selected: false, checked: true, focused: false }, scroll: { axis: 'vertical', content: { ...rect, y: -100 } },
    style: { color: '#1e5CFA', backgroundColor: '#FFFFFF', fontSize: 15.5, lineHeight: 20, fontWeight: 600 }, textMetrics: { required: { width: 90, height: 20 }, available: { width: 60, height: 20 } }, children: [],
  };
  validateTree({ ...treeWith(all), keyboard: rect, textScale: 1.5 });
  validateTree({ ...treeWith({}), drawOrder: 'approximate' });
  assert.throws(() => validateTree({ ...treeWith({}), drawOrder: 'random' }), /^Error: drawOrder must be one of exact, approximate/);
  validateTree(treeWith({ coveredBy: [] }));
  validateTree(treeWith({}));
});

for (const [what, fields, message] of [
  ['an unknown role', { role: 'link' }, /^root\.children\[1\]\.role must be one of text, image, .*"link"$/],
  ['no role', { role: undefined }, /^root\.children\[1\]\.role must be one of/],
  ['an unknown edge', { clippedEdges: ['left', 'start'] }, /^root\.children\[1\]\.clippedEdges\[1\] must be one of left, right, top, bottom, and is "start"$/],
  ['an edge that is listed twice', { clippedEdges: ['left', 'top', 'left'] }, /^root\.children\[1\]\.clippedEdges\[2\] lists "left" again$/],
  ['edges that are no list', { clippedEdges: 'left' }, /^root\.children\[1\]\.clippedEdges must be a list$/],
  ['no rect', { rect: undefined }, /^root\.children\[1\]\.rect must be an object$/],
  ['a rect without a height', { rect: { x: 0, y: 0, width: 1 } }, /^root\.children\[1\]\.rect needs .* all finite numbers$/],
  ['a rect with an infinite number', { rect: { ...rect, width: Infinity } }, /^root\.children\[1\]\.rect needs/],
  ['a rect with NaN', { rect: { ...rect, y: NaN } }, /^root\.children\[1\]\.rect needs/],
  ['a rect with a text', { rect: { ...rect, y: '1' } }, /^root\.children\[1\]\.rect needs/],
  ['a scroll content that is no rect', { scroll: { axis: 'vertical', content: { x: 0 } } }, /^root\.children\[1\]\.scroll\.content needs/],
  ['an unknown scroll axis', { scroll: { axis: 'both' } }, /^root\.children\[1\]\.scroll\.axis must be one of vertical, horizontal/],
  ['a coveredBy that is no list', { coveredBy: 'cart-summary' }, /^root\.children\[1\]\.coveredBy must be a list$/],
  ['a coveredBy of false', { coveredBy: false }, /^root\.children\[1\]\.coveredBy must be a list$/],
  ['a coveredBy of null', { coveredBy: null }, /^root\.children\[1\]\.coveredBy must be a list$/],
  ['an empty name in coveredBy', { coveredBy: ['a', ''] }, /^root\.children\[1\]\.coveredBy\[1\] must be the name/],
  ['a name in coveredBy that is no text', { coveredBy: [1] }, /^root\.children\[1\]\.coveredBy\[0\] must be the name/],
  ['a name twice in coveredBy', { coveredBy: ['a', 'b', 'a'] }, /^root\.children\[1\]\.coveredBy\[2\] lists "a" again$/],
  ['a state that is no boolean', { state: { focused: 'yes' } }, /^root\.children\[1\]\.state\.focused must be true or false$/],
  ['a colour by its name', { style: { color: 'red' } }, /^root\.children\[1\]\.style\.color must be a colour as #RRGGBB, and is "red"$/],
  ['a short colour', { style: { backgroundColor: '#FFF' } }, /^root\.children\[1\]\.style\.backgroundColor must be a colour as #RRGGBB/],
  ['a colour with an alpha', { style: { backgroundColor: '#FFFFFF80' } }, /^root\.children\[1\]\.style\.backgroundColor must be a colour as #RRGGBB/],
  ['a colour that is no text', { style: { color: 0xffffff } }, /^root\.children\[1\]\.style\.color must be/],
  ['a font size with a unit', { style: { fontSize: '16px' } }, /^root\.children\[1\]\.style\.fontSize must be a number above 0$/],
  ['a line without a height', { style: { lineHeight: 0 } }, /^root\.children\[1\]\.style\.lineHeight must be a number above 0$/],
  ['a font weight by its name', { style: { fontWeight: 'bold' } }, /^root\.children\[1\]\.style\.fontWeight must be a number above 0$/],
  ['a style it does not know', { style: { letterSpacing: 1 } }, /^root\.children\[1\]\.style does not know "letterSpacing"$/],
  ['a text that was measured in part', { textMetrics: { required: { width: 1, height: 1 } } }, /^root\.children\[1\]\.textMetrics\.available must be an object$/],
  ['a measured size that is not finite', { textMetrics: { required: { width: 1, height: Infinity }, available: { width: 1, height: 1 } } }, /^root\.children\[1\]\.textMetrics\.required needs .* finite numbers$/],
  ['a text that is no string', { text: 7 }, /^root\.children\[1\]\.text must be a string$/],
  ['a field it does not know', { cutEdges: [] }, /^root\.children\[1\] does not know "cutEdges"$/],
  ['a child of a child that is wrong', { children: [{ role: 'text', rect: {} }] }, /^root\.children\[1\]\.children\[0\]\.rect needs/],
] as const) {
  test(`refuses ${what}`, () => assert.throws(() => validateTree(treeWith(fields)), { message }));
}

for (const [what, change, message] of [
  ['an unknown platform', { platform: 'tv' }, /^platform must be one of ios, android, web/],
  ['a keyboard that is no rect', { keyboard: {} }, /^keyboard needs/],
  ['a text scale of 0', { textScale: 0 }, /^textScale must be a number above 0$/],
  ['no root', { root: undefined }, /^root must be an object$/],
] as const) {
  test(`refuses ${what}`, () => assert.throws(() => validateTree({ ...treeWith({}), ...change }), { message }));
}

/** Never runs: the type check fails when one of these writes is allowed, as its `@ts-expect-error` is then unused. */
export function writes(tree: UiTree, node: UiNode, state: UiState, style: UiStyle, metrics: UiTextMetrics) {
  // @ts-expect-error
  tree.root = node;
  // @ts-expect-error
  tree.platform = 'ios';
  // @ts-expect-error
  tree.textScale = 2;
  // @ts-expect-error
  tree.keyboard = node.rect;
  // @ts-expect-error
  tree.keyboard!.height = 0;
  // @ts-expect-error
  node.role = 'text';
  // @ts-expect-error
  node.testId = 'a';
  // @ts-expect-error
  node.text = 'A';
  // @ts-expect-error
  node.rect = { ...node.rect };
  // @ts-expect-error
  node.rect.x = 1;
  // @ts-expect-error
  node.rect.width = 1;
  // @ts-expect-error
  node.clippedEdges = [];
  // @ts-expect-error
  node.clippedEdges!.push('left');
  // @ts-expect-error
  node.coveredBy = [];
  // @ts-expect-error
  node.coveredBy!.push('a');
  // @ts-expect-error
  node.state = state;
  // @ts-expect-error
  state.disabled = true;
  // @ts-expect-error
  state.selected = true;
  // @ts-expect-error
  state.checked = true;
  // @ts-expect-error
  state.focused = true;
  // @ts-expect-error
  node.scroll = { axis: 'vertical' };
  // @ts-expect-error
  node.scroll!.axis = 'vertical';
  // @ts-expect-error
  node.scroll!.content = node.rect;
  // @ts-expect-error
  node.style = style;
  // @ts-expect-error
  style.color = '#FFFFFF';
  // @ts-expect-error
  style.backgroundColor = '#FFFFFF';
  // @ts-expect-error
  style.fontSize = 16;
  // @ts-expect-error
  style.fontWeight = 700;
  // @ts-expect-error
  node.textMetrics = metrics;
  // @ts-expect-error
  metrics.required = metrics.available;
  // @ts-expect-error
  metrics.available.width = 0;
  // @ts-expect-error
  node.children = [];
  // @ts-expect-error
  node.children!.push(node);
}
