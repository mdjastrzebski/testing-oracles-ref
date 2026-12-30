import { DRAW_ORDERS, EDGES, PLATFORMS, ROLES, type UiTree } from './tree.ts';

type Fields = Record<string, unknown>;

/** Throws when a value is no UI tree, with the path of what is wrong, such as `root.children[2].rect`. */
export function validateTree(value: unknown): asserts value is UiTree {
  const tree = fields(value, 'tree', ['platform', 'drawOrder', 'root', 'keyboard', 'textScale']);
  oneOf(tree.platform, PLATFORMS, 'platform');
  if (tree.drawOrder !== undefined) oneOf(tree.drawOrder, DRAW_ORDERS, 'drawOrder');
  if (tree.keyboard !== undefined) rect(tree.keyboard, 'keyboard');
  if (tree.textScale !== undefined && !(number(tree.textScale) && tree.textScale > 0)) fail('textScale', 'must be a number above 0');
  node(tree.root, 'root');
}

function node(value: unknown, path: string) {
  const { role, testId, text, state, scroll, clippedEdges, coveredBy, style, textMetrics, children, ...rest } = fields(value, path, ['role', 'testId', 'text', 'rect', 'clippedEdges', 'coveredBy', 'state', 'scroll', 'style', 'textMetrics', 'children']);
  oneOf(role, ROLES, `${path}.role`);
  rect(rest.rect, `${path}.rect`);
  for (const [name, one] of [['testId', testId], ['text', text]] as const) if (one !== undefined && typeof one !== 'string') fail(`${path}.${name}`, 'must be a string');
  if (state !== undefined) {
    for (const [name, on] of Object.entries(fields(state, `${path}.state`, ['disabled', 'selected', 'checked', 'focused']))) if (typeof on !== 'boolean') fail(`${path}.state.${name}`, 'must be true or false');
  }
  if (scroll !== undefined) {
    const { axis, content } = fields(scroll, `${path}.scroll`, ['axis', 'content']);
    oneOf(axis, ['vertical', 'horizontal'], `${path}.scroll.axis`);
    if (content !== undefined) rect(content, `${path}.scroll.content`);
  }
  if (clippedEdges !== undefined) {
    const edges = list(clippedEdges, `${path}.clippedEdges`);
    edges.forEach((edge, i) => oneOf(edge, EDGES, `${path}.clippedEdges[${i}]`));
    once(edges, `${path}.clippedEdges`);
  }
  if (coveredBy !== undefined) {
    const names = list(coveredBy, `${path}.coveredBy`);
    names.forEach((name, i) => {
      if (typeof name !== 'string' || !name.trim()) fail(`${path}.coveredBy[${i}]`, 'must be the name of what covers it');
    });
    once(names, `${path}.coveredBy`);
  }
  if (style !== undefined) {
    const { color, backgroundColor, fontSize, lineHeight, fontWeight } = fields(style, `${path}.style`, ['color', 'backgroundColor', 'fontSize', 'lineHeight', 'fontWeight']);
    for (const [name, one] of [['color', color], ['backgroundColor', backgroundColor]] as const) if (one !== undefined && !(typeof one === 'string' && /^#[0-9a-f]{6}$/i.test(one))) fail(`${path}.style.${name}`, `must be a colour as #RRGGBB, and is ${JSON.stringify(one)}`);
    for (const [name, one] of [['fontSize', fontSize], ['lineHeight', lineHeight], ['fontWeight', fontWeight]] as const) if (one !== undefined && !(number(one) && one > 0)) fail(`${path}.style.${name}`, 'must be a number above 0');
  }
  if (textMetrics !== undefined) {
    const { required, available } = fields(textMetrics, `${path}.textMetrics`, ['required', 'available']);
    size(required, `${path}.textMetrics.required`);
    size(available, `${path}.textMetrics.available`);
  }
  if (children !== undefined) list(children, `${path}.children`).forEach((child, i) => node(child, `${path}.children[${i}]`));
}

function rect(value: unknown, path: string) {
  const { x, y, width, height } = fields(value, path, ['x', 'y', 'width', 'height']);
  if (![x, y, width, height].every(number)) fail(path, 'needs x, y, width and height, all finite numbers');
}

function size(value: unknown, path: string) {
  const { width, height } = fields(value, path, ['width', 'height']);
  if (![width, height].every(number)) fail(path, 'needs width and height, both finite numbers');
}

/** The fields of an object, when it has none but these. A field with a typo would otherwise be a fact that no check sees. */
export function fields(value: unknown, path: string, known: readonly string[]): Fields {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) fail(path, 'must be an object');
  const unknown = Object.keys(value).find((key) => !known.includes(key));
  if (unknown) fail(path, `does not know "${unknown}"`);
  return value as Fields;
}

function list(value: unknown, path: string): unknown[] {
  if (!Array.isArray(value)) fail(path, 'must be a list');
  return value;
}

function once(values: unknown[], path: string) {
  const twice = values.findIndex((value, i) => values.indexOf(value) !== i);
  if (twice >= 0) fail(`${path}[${twice}]`, `lists ${JSON.stringify(values[twice])} again`);
}

function oneOf(value: unknown, known: readonly string[], path: string) {
  if (!known.includes(value as string)) fail(path, `must be one of ${known.join(', ')}, and is ${JSON.stringify(value)}`);
}

const number = (value: unknown): value is number => Number.isFinite(value);

function fail(path: string, message: string): never {
  throw new Error(`${path} ${message}`);
}
