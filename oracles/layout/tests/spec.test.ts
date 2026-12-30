import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import type { RawSnapshot, Rect } from '../src/capture/format.ts';
import { checkRun } from '../src/check.ts';
import { loadDesign } from '../src/design.ts';
import { classifyElements, WHOLE, type Element, type Screen, type Side } from '../src/screen.ts';
import { appliesTo, scrolledIn, specRules } from '../src/spec-rules.ts';
import { same } from '../src/rules/relations.ts';
import { parseSpec } from '../src/spec.ts';

const design = await loadDesign(new URL('../design.yaml', import.meta.url).pathname);

const ELEMENTS = `
  $a: { test-id: "a" }
  $b: { test-id: "b" }
  $c?: { test-id: "c" }
  $list: { test-id: "list", scrolls: true }
  $row: { test-id: "row-{key}" }
  $row.name: { test-id-suffix: "name" }
  $row.note?: { test-id-suffix: "note" }
  $row-error?: { test-id: "row-error" }`;

const parse = ({ rule = '{ expect: $a, inside: $b }', elements = ELEMENTS, precondition = '{ visible: $a }', head = 'version: 0\nname: s' } = {}) =>
  parseSpec(`${head}\nprecondition: ${precondition}\nelements:${elements}\nrules:\n  the-rule: ${rule}\n`, 's.layout.yaml', design);

test('reads elements, settings and reasons', () => {
  const { elements, rules } = parse({ rule: '{ expect: $row.name, min-size: size.touch, why: touch }' });
  assert.deepEqual(elements.get('$c'), { name: '$c', testId: 'c', optional: true, scrolls: false });
  assert.deepEqual(elements.get('$row.name'), { name: '$row.name', testId: 'row-{key}-name', optional: false, scrolls: false, owner: '$row', suffix: 'name' });
  assert.deepEqual(rules, [{ id: 'the-rule', elements: ['$row.name'], expectations: [{ check: 'min-size', width: 44, height: 44 }], why: 'touch' }]);
});

test('a column can also ask for an alignment, a gap and equal spacing', () => {
  assert.deepEqual(parse({ rule: '{ column: [$a, $b, $c], align: end, gap: { min: space.sm, equal: true } }' }).rules[0]!.expectations, [
    { check: 'order', arrangement: 'column' },
    { check: 'align', edge: 'end' },
    { check: 'gap', arrangement: 'column', gap: { min: 8, equal: true } },
  ]);
});

for (const [what, rule, message] of [
  ['an unknown check', '{ expect: $a, insde: $b }', /the-rule: does not know "insde"/],
  ['no check', '{ expect: $a }', /needs at least one of align/],
  ['one invalid check among several', '{ expect: $a, inside: $b, min-size: -1 }', /must be a number of points/],
  ['presence on one element', '{ expect: $a, presence: together }', /presence needs at least 2/],
  ['an unknown presence constraint', '{ expect: [$a, $b], presence: either }', /presence must be one or together/],
  ['two lists', '{ row: [$a, $b], column: [$a, $b] }', /needs exactly one of expect, column, row/],
  ['an element that is not declared', '{ expect: $aa, inside: $b }', /\$aa is not declared/],
  ['a test id in place of an element', '{ expect: a, inside: $b }', /those start with \$/],
  ['a part of the phone that does not exist', '{ column: [$a, $system.tabbar] }', /there is no \$system\.tabbar/],
  ['too few elements', '{ column: [$a] }', /column needs at least 2/],
  ['the old spacing setting', '{ column: [$a, $b, $c], spacing: equal }', /does not know "spacing"/],
  ['the old min-gap setting', '{ row: [$a, $b], min-gap: 8 }', /does not know "min-gap"/],
  ['equal gaps between two elements', '{ column: [$a, $b], gap: equal }', /equal gap needs at least 3/],
  ['an empty gap', '{ row: [$a, $b], gap: {} }', /gap needs min, max or equal/],
  ['an unknown gap field', '{ row: [$a, $b], gap: { exact: 8 } }', /does not know "exact"/],
  ['an inverted gap', '{ row: [$a, $b], gap: { min: space.lg, max: 8 } }', /gap.min cannot exceed gap.max/],
  ['a negative gap', '{ row: [$a, $b], gap: -1 }', /must be a number of points/],
  ['a null bound', '{ row: [$a, $b], gap: { max: null } }', /gap.max must be a number/],
  ['an unknown gap token', '{ row: [$a, $b], gap: { min: space.huge } }', /no size "space.huge"/],
  ['a false equal setting', '{ row: [$a, $b, $c], gap: { equal: false } }', /gap.equal must be true/],
  ['an element listed twice', '{ column: [$a, $a] }', /twice/],
  ['an alignment of the other direction', '{ row: [$a, $b], align: end }', /align must be top, bottom, center-y/],
  ['a baseline, for now', '{ row: [$a, $b], align: baseline }', /not supported yet/],
  ['a gap without a direction', '{ expect: [$a, $b], align: end, gap: 8 }', /does not know "gap"/],
  ['a size the design does not have', '{ expect: $a, min-size: size.tuch }', /no size "size.tuch"/],
  ['a size that is a property of every object', '{ expect: $a, min-size: constructor }', /no size "constructor"/],
  ['a null size', '{ expect: $a, min-size: null }', /must be a number of points/],
  ['a min-size without a side', '{ expect: $a, min-size: {} }', /needs a width or a height/],
  ['a side that is null', '{ expect: $a, min-size: { width: null } }', /width must be a number of points/],
  ['an infinite size', '{ expect: $a, min-size: .inf }', /must be a number of points/],
  ['an aspect ratio that is not a number', '{ expect: $a, aspect-ratio: .nan }', /aspect-ratio must be/],
  ['an infinite aspect ratio', '{ expect: $a, aspect-ratio: .inf }', /aspect-ratio must be/],
  ['no element to check', '{ expect: [], inside: $b }', /expect needs at least one element/],
  ['no elements in a list', '{ column: [] }', /column needs at least one element/],
  ['a colour that is a property of every object', '{ expect: $a, background: color.constructor }', /has no colour "constructor"/],
  ['a colour the design does not have', '{ expect: $a, background: color.pink }', /has no colour "pink"/],
  ['a colour without its prefix', '{ expect: $a, background: primary }', /such as color\.primary/],
  ['a state that does not exist', '{ expect: $a, background: { default: color.text, hovered: color.text } }', /does not know the state "hovered"/],
  ['states without a default', '{ expect: $a, background: { selected: color.text } }', /needs a "default" colour/],
] as const) {
  test(`refuses ${what}`, () => assert.throws(() => parse({ rule }), message));
}

for (const [what, change, message] of [
  ['another version', { head: 'version: 1\nname: s' }, /needs "version: 0"/],
  ['an unknown part', { head: 'version: 0\nname: s\nscreen: s' }, /does not know "screen"/],
  ['a precondition that is not declared', { precondition: '{ visible: $x }' }, /precondition: \$x is not declared/],
  ['a repeated element as the precondition', { precondition: '{ visible: $row }' }, /\$row is a repeated element/],
  ['a part without its repeated element', { elements: `${ELEMENTS}\n  $line.name: { test-id-suffix: "name" }` }, /\$line\.name: needs \$line to be declared/],
  ['a part of an element that is not repeated', { elements: `${ELEMENTS}\n  $a.name: { test-id-suffix: "name" }` }, /\$a\.name: needs \$a to be declared, with \{key\}/],
  ['a part with a test id', { elements: `${ELEMENTS}\n  $row.icon: { test-id: "row-{key}-icon" }` }, /a part is declared by the end of its test id/],
  ['a suffix with a key', { elements: `${ELEMENTS}\n  $row.icon: { test-id-suffix: "{key}-icon" }` }, /"test-id-suffix" must be letters, digits and dashes/],
  ['a suffix that ends another', { elements: `${ELEMENTS}\n  $row.first-name: { test-id-suffix: "first-name" }` }, /the test-id-suffix "name" ends the test-id-suffix "first-name" of \$row\.first-name/],
  ['a part with the test id of an element', { elements: `${ELEMENTS}\n  $x: { test-id: "row-{key}-icon" }\n  $row.icon: { test-id-suffix: "icon" }` }, /\$row\.icon: has the same test-id as \$x/],
  ['a way to find elements that is not supported', { elements: `${ELEMENTS}\n  $x: { label: "Close" }` }, /does not know "label"/],
  ['the same test id twice', { elements: `${ELEMENTS}\n  $x: { test-id: "a" }` }, /same test-id as \$a/],
  ['a repeated container that scrolls', { elements: `${ELEMENTS}\n  $x: { test-id: "x-{key}", scrolls: true }` }, /"scrolls" is not supported for a repeated element/],
  ['an element declared twice', { elements: `${ELEMENTS}\n  $c: { test-id: "d" }` }, /\$c: is declared twice/],
  ['a rule that mixes two repeated elements', { elements: `${ELEMENTS}\n  $x: { test-id: "x-{key}" }`, rule: '{ expect: [$x, $row], align: end }' }, /can't mix the repeated elements/],
] as const) {
  test(`refuses ${what}`, () => assert.throws(() => parse(change), message));
}

test('refuses a spec named like an automatic check', () => assert.throws(() => parse({ head: 'version: 0\nname: overlap' }), /name of an automatic check/));

test('same height compares the extremes, whatever the order', () => {
  const heights = (list: number[]) =>
    same.height(list.map((height, i) => ({ name: `e${i}`, box: { x: 0, y: 0, width: 10, height } })));
  assert.equal(heights([20, 21, 22]).length, 1);
  assert.equal(heights([20, 22, 21]).length, 1);
  assert.equal(heights([20, 21, 20.5]).length, 0);
});

/** A screen with these elements. A name such as `list>row-1` puts one inside another. */
function screen(boxes: Record<string, [x: number, y: number, width: number, height: number]>, more: Partial<Screen> = {}): Screen {
  const elements: Element[] = [];
  for (const [path, [x, y, width, height]] of Object.entries(boxes)) {
    const [id, parentId] = path.split('>').reverse() as [string, string?];
    const parent = elements.find((element) => element.id === parentId);
    elements.push({ id, kind: 'text', label: id, box: { x, y, width, height }, focused: false, disabled: false, selected: false, checked: false, ...(parent ? { parent } : {}), seen: WHOLE });
  }
  return classifyElements({ box: { x: 0, y: 0, width: 400, height: 800 } as Rect, elements, platform: 'ios', trimmed: false, interrupted: false, scrolled: false, ...more });
}

/** Marks sides of an element as cut, as a trimmed box that a scroll view cuts. Only those, so the test says what it means. */
function cutSides(shown: Screen, id: string, sides: { width?: boolean; height?: boolean }): Screen {
  const element = shown.elements.find((candidate) => candidate.id === id)!;
  const trusted = { ...element.seen.trusted };
  const cut: Side[] = [...(sides.width ? (['left', 'right'] as const) : []), ...(sides.height ? (['top', 'bottom'] as const) : [])];
  for (const side of cut) trusted[side] = false;
  element.seen = { state: 'clipped', trusted, cause: 'scroll view list' };
  return shown;
}

const A = { a: [0, 0, 100, 20], b: [0, 30, 100, 20], list: [0, 100, 400, 400] } satisfies Parameters<typeof screen>[0];

/** What the rules find on one screen. The others tell where elements usually are. */
function check(rule: string | undefined, shown: Screen, others: Screen[] = []) {
  const spec = parse(rule ? { rule } : {});
  const results = specRules(spec, design, scrolledIn(spec, [shown, ...others])).map((r) => ({ name: r.name, ...r.check(shown) }));
  const about = (test: (name: string) => boolean) => {
    const some = results.filter(({ name }) => test(name));
    return { findings: some.flatMap(({ findings }) => findings.map(({ message }) => message)), notChecked: some.flatMap(({ notChecked }) => notChecked ?? []) };
  };
  return { rule: about((name) => name.startsWith('s/')), presence: about((name) => name.startsWith('s: ')) };
}

test('each assertion keeps its name and result independently of its neighbours', () => {
  const results = (asks: string) => specRules(parse({ rule: `{ expect: $a, ${asks} }` }), design)
    .filter(({ name }) => name.startsWith('s/'))
    .map((rule) => ({ name: rule.name, ...rule.check(screen(A)) }));
  const inside = results('inside: $b');
  assert.equal(inside[0]!.name, 's/the-rule (inside)');
  assert.equal(inside[0]!.findings.length, 1);
  const all = results('background: color.primary, inside: $b, min-size: 44, text-color: color.text');
  assert.deepEqual(all, results('text-color: color.text, inside: $b, min-size: 44, background: color.primary'));
  assert.deepEqual(all[0], inside[0]);
  assert.deepEqual(all.flatMap(({ findings }) => findings.map(({ rule }) => rule)), ['s/the-rule (inside)', 's/the-rule (min-size)']);
  assert.deepEqual(all.filter(({ notChecked }) => notChecked).map(({ name }) => name), ['s/the-rule (background)', 's/the-rule (text-color)']);
});

test('applies only when the element of its precondition is on the screen', () => {
  const spec = parse();
  assert.ok(appliesTo(spec, screen(A)));
  assert.ok(!appliesTo(spec, screen({ ...A, a: [0, 900, 100, 20] })));
  assert.ok(!appliesTo(spec, screen({ b: A.b })));
});

test('a required element that is missing fails, an optional one does not', () => {
  assert.deepEqual(check(undefined, screen(A)).presence.findings, []);
  assert.deepEqual(check(undefined, screen({ a: A.a, list: A.list })).presence.findings, ['b is missing']);
});

test('presence counts real absences, independently of required declarations', () => {
  const together = '{ expect: [$b, $c], presence: together, why: one control }';
  const one = '{ expect: [$b, $c], presence: one }';
  const none = screen({ a: A.a, list: A.list });
  const both = screen({ ...A, c: A.a });
  const passed = { findings: [], notChecked: [] };
  assert.deepEqual(check(together, none).rule, passed);
  assert.deepEqual(check(together, none).presence.findings, ['b is missing']);
  assert.deepEqual(check(together, both).rule, passed);
  assert.deepEqual(check(together, screen(A)).rule.findings, ['expected all or none of b, c, found 1 (one control)']);
  assert.deepEqual(check(one, screen(A)).rule, passed);
  assert.deepEqual(check(one, screen({ a: A.a, c: A.b })).rule, passed);
  assert.deepEqual(check(one, none).rule, { findings: ['expected exactly one of b, c, found 0'], notChecked: [] });
  assert.deepEqual(check(one, both).rule, { findings: ['expected exactly one of b, c, found 2'], notChecked: [] });
});

test('presence cannot infer absence from a hidden, ambiguous or scrolled element', () => {
  for (const mode of ['one', 'together']) {
    const rule = `{ expect: [$b, $c], presence: ${mode} }`;
    const unknown = (why: string) => ({ findings: [], notChecked: [why] });
    assert.deepEqual(check(rule, screen({ ...A, c: [0, 0, 0, 0] })).rule, unknown('c is scrolled away'));
    assert.deepEqual(check(rule, screen({ ...A, c: A.a, 'list>c': A.b })).rule, unknown('2 elements are called c'));
    assert.deepEqual(check(rule, screen(A), [screen({ ...A, 'list>c': A.b })]).rule, unknown('c may be scrolled away'));
  }
  assert.deepEqual(check('{ expect: [$b, $system.keyboard], presence: one }', screen(A)).rule.notChecked, ['no $system.keyboard']);
});

test('a system region with no area leaves presence unchecked', () => {
  const hidden = screen(A, { header: { x: 0, y: 0, width: 400, height: 0 } });
  assert.deepEqual(check('{ expect: [$a, $system.header], presence: one }', hidden).rule, { findings: [], notChecked: ['no $system.header'] });
});

test('presence reports each repeated group with missing parts, except when the owner is cut', () => {
  const shown = screen({ ...A, 'row-1': A.a, 'row-1-name': A.a, 'row-2': A.b, 'row-2-name': A.b });
  cutSides(shown, 'row-2', { height: true });
  const rule = specRules(parse({ rule: '{ expect: [$row.name, $row.note], presence: together }' }), design).find(({ name }) => name === 's/the-rule (presence)')!;
  const result = rule.check(shown);
  assert.deepEqual(result.each, { 'row-1': undefined, 'row-2': 'row-2-note may be scrolled away' });
  assert.deepEqual(result.findings.map(({ elements }) => Object.keys(elements)), [['row-1-name', 'row-1-note']]);
});

test('a missing element that other screens show in a container that scrolls is not checked', () => {
  const without = screen({ a: A.a, list: A.list });
  const inList = screen({ a: A.a, list: A.list, 'list>b': A.b });
  const { findings, notChecked } = check(undefined, without, [inList]).presence;
  assert.deepEqual(findings, []);
  assert.ok(notChecked.includes('b may be scrolled away'));
  assert.deepEqual(check(undefined, without, [screen(A)]).presence.findings, ['b is missing'], 'elsewhere it is outside of the list');
});

test('a missing element is not scrolled away when what was on both sides of it is in full view', () => {
  // A row of controls in a list that scrolls, such as a stepper, with the middle one gone.
  const row = { list: A.list, 'list>a': [0, 100, 44, 44], 'list>c': [44, 110, 30, 24], 'list>b': [74, 100, 44, 44] } satisfies Parameters<typeof screen>[0];
  const { 'list>c': _, ...rest } = row;
  const inList = (boxes: Parameters<typeof screen>[0]) => {
    const shown = screen(boxes);
    const list = shown.elements.find(({ id }) => id === 'list')!;
    for (const element of shown.elements) if (element !== list) element.scroller = list;
    return classifyElements(shown);
  };
  const together = '{ expect: [$b, $c], presence: together }';
  assert.deepEqual(check(together, inList(rest), [inList(row)]).rule, { findings: ['expected all or none of b, c, found 1'], notChecked: [] });

  const cut = inList(rest);
  cutSides(cut, 'b', { height: true });
  assert.deepEqual(check(together, cut, [inList(row)]).rule, { findings: [], notChecked: ['c may be scrolled away'] }, 'c may go on past the edge with b');
  const past = inList({ ...rest, 'list>b': [74, 480, 44, 44] });
  assert.deepEqual(check(together, past, [inList(row)]).rule, { findings: [], notChecked: ['c may be scrolled away'] }, 'b runs past the bottom of the list');

  // A required element too, such as a price between the name and the description.
  const column = inList({ list: A.list, 'list>a': [0, 100, 100, 20], 'list>c': [0, 160, 100, 20] });
  const withB = inList({ list: A.list, 'list>a': [0, 100, 100, 20], 'list>b': [0, 130, 100, 20], 'list>c': [0, 160, 100, 20] });
  assert.deepEqual(check(undefined, column, [withB]).presence.findings, ['b is missing']);
});

test('there can be no repeated elements, but each one needs its parts', () => {
  const rows = { ...A, 'row-1': [0, 100, 400, 50], 'row-1-name': [0, 100, 50, 20], 'row-2': [0, 160, 400, 50] } satisfies Parameters<typeof screen>[0];
  assert.deepEqual(check(undefined, screen(rows)).presence.findings, ['row-2-name is missing']);
  const cut = screen(rows);
  cutSides(cut, 'row-2', { height: true });
  assert.deepEqual(check(undefined, cut).presence.findings, [], 'it may be in the part that is scrolled away');
});

test('an id with a dash and a declared suffix is a part, and the start of a part is the element', () => {
  // Keys can have dashes: row-1-M is a row of its own, as row-1-M-name is on the screen.
  const rows = { ...A, 'row-1': [0, 100, 400, 50], 'row-1-name': [0, 100, 50, 20], 'row-1-M': [0, 160, 400, 50], 'row-1-M-name': [0, 160, 50, 20] } satisfies Parameters<typeof screen>[0];
  assert.deepEqual(check('{ expect: $row, min-size: 44 }', screen(rows)).rule, { findings: [], notChecked: [] });
  // The part of a row that is not on the screen is a part all the same, and no row of its own.
  assert.deepEqual(check(undefined, screen({ ...A, 'row-1': [0, 100, 400, 50], 'row-1-name': [0, 100, 50, 20], 'row-2-name': [0, 200, 50, 20] })).presence.findings, []);
  // An id that no suffix explains is a row, here one without its parts. Nothing guesses that it is an undeclared part.
  const badge = { ...A, 'row-1': [0, 100, 400, 50], 'row-1-name': [0, 100, 50, 20], 'row-1-badge': [0, 100, 10, 10] } satisfies Parameters<typeof screen>[0];
  assert.deepEqual(check(undefined, screen(badge)).presence.findings, ['row-1-badge-name is missing']);
});

test('a part inside another repeated element is a spec error', () => {
  const spec = parse();
  const errors = (boxes: Parameters<typeof screen>[0]) => specRules(spec, design).flatMap((rule) => rule.check(screen(boxes)).specErrors ?? []);
  assert.deepEqual(errors({ ...A, 'row-1': [0, 100, 400, 50], 'row-1>row-1-name': [0, 100, 50, 20] }), []);
  assert.deepEqual(errors({ ...A, 'row-1': [0, 100, 400, 50], 'row-2': [0, 200, 400, 50], 'row-1>row-2-name': [0, 100, 50, 20], 'row-2>row-1-name': [0, 200, 50, 20] }), [
    'row-2-name is inside row-1, but its id makes it a part of row-2',
    'row-1-name is inside row-2, but its id makes it a part of row-1',
  ]);
});

test('an element of its own and a declared part are no repeated elements', () => {
  const rows = screen({ ...A, 'row-1': [0, 100, 50, 50], 'row-1-name': [0, 100, 10, 10], 'row-error': [0, 200, 10, 10] });
  assert.deepEqual(check('{ expect: $row, min-size: 44 }', rows).rule, { findings: [], notChecked: [] });
});

test('a repeated element whose test id also fits a broader one counts only as itself', () => {
  const elements = `
  $a: { test-id: "a" }
  $card: { test-id: "card-{key}" }
  $card.name: { test-id-suffix: "name" }
  $promo: { test-id: "card-promo-{key}" }
  $promo.title: { test-id-suffix: "title" }`;
  const shown = screen({ a: A.a, 'card-1': [0, 100, 50, 50], 'card-1-name': [0, 100, 10, 10], 'card-promo-1': [0, 200, 20, 20], 'card-promo-1-title': [0, 200, 10, 10] });
  const results = (subject: string) => {
    const all = specRules(parse({ elements, rule: `{ expect: ${subject}, min-size: 44 }` }), design).map((rule) => ({ name: rule.name, ...rule.check(shown) }));
    return { messages: all.flatMap(({ findings }) => findings.map(({ message }) => message)), each: all.find(({ name }) => name === 's/the-rule (min-size)')!.each };
  };
  assert.deepEqual(results('$card'), { messages: [], each: { 'card-1': undefined } });
  assert.deepEqual(results('$promo'), { messages: ['card-promo-1 is 20 pt × 20 pt, expected at least 44 × 44'], each: { 'card-promo-1': undefined } });
});

test('an optional element that is not there is left out', () => {
  const rule = '{ column: [$a, $c, $b] }';
  assert.deepEqual(check(rule, screen(A)).rule, { findings: [], notChecked: [] });
  assert.equal(check(rule, screen({ ...A, c: [0, 40, 100, 20] })).rule.findings.length, 1);
});

test('what is left is still checked when an element is missing, and the rule does not count as checked', () => {
  const { findings, notChecked } = check('{ expect: [$a, $b], min-size: 44 }', screen({ a: A.a, list: A.list })).rule;
  assert.deepEqual(findings, ['a is 100 pt × 20 pt, expected at least 44 × 44']);
  assert.deepEqual(notChecked, ['no b']);
});

test('a row needs horizontal order and vertical overlap, but no particular alignment', () => {
  const row = '{ row: [$a, $b] }';
  assert.deepEqual(check(row, screen({ ...A, b: [99, 19, 100, 20] })).rule.findings, []);
  assert.deepEqual(check(row, screen({ ...A, b: [100, 20, 100, 20] })).rule.findings, ['a and b do not overlap vertically']);
  assert.deepEqual(check('{ row: [$a, $b] }', screen({ ...A, b: [90, 0, 100, 20] })).rule.findings, ['b starts -10 pt right of a, expected at least 0 pt']);
});

test('a wrapped row reports both the order and overlap failures in one finding', () => {
  const { findings } = check('{ row: [$a, $b] }', screen(A)).rule;
  assert.equal(findings.length, 1);
  assert.match(findings[0]!, /starts -100 pt right of a.*do not overlap vertically/);
});

test('rounding to Android points does not turn touching edges into overlap', () => {
  const shown = screen({ a: [0, 22 / 2.625, 20, 50 / 2.625], b: [20, 72 / 2.625, 20, 20] });
  assert.deepEqual(check('{ row: [$a, $b] }', shown).rule.findings, ['a and b do not overlap vertically']);
});

test('a column needs vertical order and horizontal overlap across the whole list', () => {
  const column = '{ column: [$a, $b, $c] }';
  const staggered = { ...A, b: [60, 30, 100, 20] } satisfies Parameters<typeof screen>[0];
  assert.deepEqual(check(column, screen(staggered)).rule.findings, []);
  assert.deepEqual(check(column, screen({ ...staggered, c: [120, 60, 100, 20] })).rule.findings, ['a and c do not overlap horizontally']);
  assert.deepEqual(check(column, screen({ ...A, b: [0, 18, 100, 20] })).rule.findings, ['b starts -2 pt below a, expected at least 0 pt']);
});

test('alignment: small steps between neighbours do not hide a large one', () => {
  const shown = screen({ ...A, b: [0.9, 30, 100, 20], c: [1.8, 60, 100, 20] });
  assert.deepEqual(check('{ expect: [$a, $b, $c], align: start }', shown).rule.findings, ['the start edges of a and c are 1.8 pt apart']);
});

test('alignment: centres', () => {
  const shown = screen({ ...A, b: [120, 5, 10, 10] });
  assert.deepEqual(check('{ row: [$a, $b], align: center-y }', shown).rule.findings, []);
  assert.deepEqual(check('{ row: [$a, $b], align: top }', shown).rule.findings, ['the top edges of a and b are 5 pt apart']);
});

test('Android pixel conversion preserves the tolerance for order, bounds and equal gaps', () => {
  const row = (x: number) => screen({ a: [11 / 3, 0, 50 / 3, 20], b: [x / 3, 0, 50 / 3, 20], c: [156 / 3, 0, 20, 20] });
  assert.deepEqual(check('{ row: [$a, $b] }', row(58)).rule.findings, []);
  assert.deepEqual(check('{ row: [$a, $b, $c], gap: { min: 8, equal: true } }', row(82)).rule.findings, []);
  const wide = screen({ a: [24 / 3, 0, 2 / 3, 20], b: [53 / 3, 0, 20, 20] });
  assert.deepEqual(check('{ row: [$a, $b], gap: 8 }', wide).rule.findings, []);
});

test('gaps skip truly absent optional elements but never bridge an unobservable one', () => {
  const row = '{ row: [$a, $c, $b], gap: 8 }';
  const shown = screen({ ...A, a: [0, 0, 20, 20], b: [56, 0, 20, 20] });
  assert.match(check(row, shown).rule.findings[0]!, /gap of 36 pt/);
  const elsewhere = screen({ ...A, 'list>c': [28, 0, 20, 20] });
  assert.deepEqual(check(row, shown, [elsewhere]).rule, { findings: [], notChecked: ['c may be scrolled away'] });

  const part = '{ row: [$a, $row.note, $b], gap: 8 }';
  const cut = screen({ 'row-1': A.a, a: [0, 0, 20, 20], b: [56, 0, 20, 20] });
  cutSides(cut, 'row-1', { width: true });
  assert.deepEqual(check(part, cut).rule, { findings: [], notChecked: ['row-1-note may be scrolled away'] });
});

test('a pass on an element that is partly scrolled away is not complete, but its findings stand', () => {
  const inside = '{ expect: $a, inside: $b }';
  const trim = (shown: Screen, id: string, cut: { width: boolean; height: boolean }) => cutSides(shown, id, cut);
  const fits = screen({ a: [10, 10, 20, 20], b: [0, 0, 100, 100] });
  assert.deepEqual(check(inside, fits).rule, { findings: [], notChecked: [] });
  const both = { width: false, height: true };
  assert.deepEqual(check(inside, trim(trim(fits, 'a', both), 'b', both)).rule, { findings: [], notChecked: ['b: its top and bottom edges are cut by scroll view list, a: its top and bottom edges are cut by scroll view list'] });
  const sticksOut = trim(screen({ a: [10, 90, 20, 30], b: [0, 0, 100, 100] }), 'a', both);
  assert.equal(check(inside, sticksOut).rule.findings.length, 1);
  // A cut container is smaller than it is, so what seems to stick out of it may not.
  const cutContainer = trim(screen({ a: [10, 90, 20, 30], b: [0, 0, 100, 100] }), 'b', both);
  assert.deepEqual(check(inside, cutContainer).rule, { findings: [], notChecked: ['b: its top and bottom edges are cut by scroll view list'] });

  const start = '{ expect: [$a, $b], align: start }';
  const sideways = trim(screen({ a: [0, 0, 20, 20], b: [0, 30, 20, 20] }), 'a', { width: true, height: false });
  assert.deepEqual(check(start, sideways).rule, { findings: [], notChecked: ['a: its left edge is cut by scroll view list'] });
  const vertical = trim(screen({ a: [0, 0, 20, 20], b: [0, 30, 20, 20] }), 'a', both);
  assert.deepEqual(check(start, vertical).rule, { findings: [], notChecked: [] });
});

test('scalar gaps are exact, and both bounds allow one point of rounding', () => {
  const gaps = (gap: string, space: number) => check(`{ row: [$a, $b], gap: ${gap} }`, screen({ ...A, b: [100 + space, 0, 100, 20] })).rule.findings;
  for (const exact of ['space.sm', '8']) {
    assert.deepEqual(gaps(exact, 7), []);
    assert.deepEqual(gaps(exact, 9), []);
    assert.equal(gaps(exact, 6).length, 1);
    assert.equal(gaps(exact, 10).length, 1);
  }
  assert.deepEqual(gaps('0', 0), []);
  const range = '{ min: space.sm, max: space.lg }';
  assert.deepEqual(gaps(range, 7), []);
  assert.deepEqual(gaps(range, 17), []);
  assert.match(gaps(range, 6)[0]!, /expected at least 8 pt/);
  assert.match(gaps(range, 18)[0]!, /expected at most 16 pt/);
  assert.deepEqual(gaps('{ max: 12 }', 0), []);
});

test('equal gaps and bounds both apply, including across absent optional elements', () => {
  const rule = '{ column: [$a, $c, $b], gap: { equal: true, min: 12 } }';
  assert.match(check(rule, screen(A)).rule.findings[0]!, /expected at least 12 pt/);
  const shown = (y: number) => screen({ ...A, c: [0, 30, 100, 20], b: [0, y, 100, 20] });
  assert.match(check(rule, shown(64)).rule.findings[0]!, /expected at least 12 pt.*gaps are not equal/);
  assert.equal(check(rule, shown(60)).rule.findings.length, 1);
});

test('equal gaps', () => {
  const rule = '{ column: [$a, $b, $c], gap: equal }';
  assert.deepEqual(check(rule, screen({ ...A, c: [0, 61, 100, 20] })).rule.findings, []);
  assert.deepEqual(check(rule, screen({ ...A, c: [0, 60, 100, 20] })).rule.findings, []);
  assert.deepEqual(check(rule, screen({ ...A, c: [0, 70, 100, 20] })).rule.findings, ['the gaps are not equal: 10 pt between a and b, 20 pt between b and c']);
});

test('equal gaps with only two of the three elements on the screen say how many were', () => {
  assert.deepEqual(check('{ column: [$a, $b, $c], gap: equal }', screen(A)).rule.notChecked, ['only 2 of its elements were on the screen, it needs 3']);
});

/** What a run could not check of a spec, when its test saw these rows: how high each is, and whether it has a name. */
function uncheckedIn(rule: string, ...screens: Record<string, { height: number; name?: false }>[]) {
  const dir = mkdtempSync(join(tmpdir(), 'layout-spec-'));
  try {
    const lines = screens.map((rows, step) => {
      const nodes: RawSnapshot['nodes'] = [{ index: 0, kind: 'application', label: 'Shop', rect: { x: 0, y: 0, width: 400, height: 800 } }];
      const add = (identifier: string, rect: Rect) => nodes.push({ index: nodes.length, parentIndex: 0, kind: 'other', identifier, rect });
      add('a', { x: 0, y: 0, width: 100, height: 20 });
      Object.entries(rows).forEach(([key, { height, name }], i) => {
        add(`row-${key}`, { x: 0, y: 100 * (i + 1), width: 400, height });
        if (name !== false) add(`row-${key}-name`, { x: 0, y: 100 * (i + 1), width: 100, height });
      });
      return JSON.stringify({ version: 1, attemptId: 't', step, before: 'tap', settled: true, snapshot: { nodes } });
    });
    writeFileSync(join(dir, 't.jsonl'), lines.join('\n'));
    writeFileSync(join(dir, 'run.json'), JSON.stringify({ bugs: [], tests: { t: { title: 'rows', file: 'rows.e2e.ts', status: 'passed', durationMs: 1 } } }));
    const { findings, unchecked } = checkRun(dir, [parse({ rule })], design);
    const ofRows = (name: string) => name.startsWith('s/') || name.startsWith('s: $row.name');
    return { findings: findings.filter((finding) => finding.rule.startsWith('s/')).map(({ message }) => message), unchecked: Object.fromEntries(Object.entries(unchecked).filter(([name]) => ofRows(name))) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('a checked assertion does not hide an unchecked sibling in the run report', () => {
  const report = uncheckedIn('{ expect: $row.name, min-size: 44, text-color: color.text }', { 1: { height: 20 } });
  assert.equal(report.findings.length, 1);
  assert.deepEqual(report.unchecked, { 's/the-rule (text-color)': ['the capture has no screenshot'] });
});

const NAMES = '{ expect: $row.name, min-size: 44 }';
const SHOWN = { height: 50 };
const AWAY = { height: 0 };

test('a repeated element that was never checked is listed, although the rule was checked for others', () => {
  assert.deepEqual(uncheckedIn(NAMES, { 1: SHOWN, 2: AWAY }).unchecked, { 's/the-rule (min-size) (row-2)': ['row-2-name is scrolled away'] });
  assert.deepEqual(uncheckedIn(NAMES, { 1: SHOWN, 2: { height: 0, name: false } }).unchecked, {
    's: $row.name (row-2)': ['row-2-name may be scrolled away'],
    's/the-rule (min-size) (row-2)': ['no row-2-name'],
  });
});

test('repeated elements can be checked on different screens', () => {
  assert.deepEqual(uncheckedIn(NAMES, { 1: SHOWN, 2: AWAY }, { 1: AWAY, 2: SHOWN }).unchecked, {});
});

test('a rule that was checked for no repeated element is listed once', () => {
  assert.deepEqual(uncheckedIn(NAMES, { 1: AWAY, 2: AWAY }).unchecked, { 's/the-rule (min-size)': ['row-1-name is scrolled away, row-2-name is scrolled away'] });
});

test('one repeated element that is wrong fails, with another that was not checked', () => {
  const { findings, unchecked } = uncheckedIn(NAMES, { 1: { height: 20 }, 2: AWAY });
  assert.deepEqual(findings, ['row-1-name is 100 pt × 20 pt, expected at least 44 × 44']);
  assert.deepEqual(Object.keys(unchecked), ['s/the-rule (min-size) (row-2)']);
});

test('an optional part that a repeated element does not have is nothing to check', () => {
  assert.deepEqual(uncheckedIn('{ expect: [$row.name, $row.note], align: start }', { 1: SHOWN, 2: SHOWN }).unchecked, {
    's/the-rule (align)': ['only 1 of its elements was on the screen, it needs 2'],
  });
});

test('a key with $ signs builds the same test id', () => {
  assert.deepEqual(uncheckedIn(NAMES, { 'x$$y': { height: 20 }, 'a$&b': { height: 20 } }).findings, [
    'row-x$$y-name is 100 pt × 20 pt, expected at least 44 × 44',
    'row-a$&b-name is 100 pt × 20 pt, expected at least 44 × 44',
  ]);
});

test('a colour is told for each repeated element', () => {
  const rule = specRules(parse({ rule: '{ expect: $row.name, text-color: color.text }' }), design).find(({ name }) => name === 's/the-rule (text-color)')!;
  const shown = screen({ ...A, 'row-1': [0, 100, 400, 50], 'row-1-name': [0, 100, 100, 20], 'row-2': [0, 200, 400, 0], 'row-2-name': [0, 200, 100, 0] });
  assert.deepEqual(rule.check(shown).each, { 'row-1': 'the capture has no screenshot', 'row-2': 'the capture has no screenshot' });
  const { background, text } = design.colors.light!;
  shown.pixels = { count: () => [[background!, 800], [text!, 100]] };
  assert.deepEqual(rule.check(shown), { findings: [], each: { 'row-1': undefined, 'row-2': 'row-2-name is scrolled away' } });
});

/** What a run finds and can't check of `scales-with-text` on $b, when its screens show $b this high at these text sizes. */
function scaling(...screens: { height: number; textSize?: string; version?: number }[]) {
  const dir = mkdtempSync(join(tmpdir(), 'layout-scale-'));
  try {
    const lines = screens.map(({ height, textSize, version = 2 }, step) => {
      const nodes: RawSnapshot['nodes'] = [
        { index: 0, kind: 'application', label: 'Shop', rect: { x: 0, y: 0, width: 400, height: 800 } },
        { index: 1, parentIndex: 0, kind: 'other', identifier: 'a', rect: { x: 0, y: 0, width: 100, height: 20 } },
        { index: 2, parentIndex: 0, kind: 'text', identifier: 'b', label: 'Total', rect: { x: 0, y: 100, width: 100, height } },
      ];
      return JSON.stringify({ version, attemptId: 't', step, before: 'tap', settled: true, snapshot: { nodes, ...(textSize ? { textSize } : {}) } });
    });
    writeFileSync(join(dir, 't.jsonl'), lines.join('\n'));
    writeFileSync(join(dir, 'run.json'), JSON.stringify({ bugs: [], tests: { t: { title: 'sizes', file: 'sizes.e2e.ts', status: 'passed', durationMs: 1 } } }));
    const { findings, unchecked } = checkRun(dir, [parse({ rule: '{ expect: $b, scales-with-text: true }' })], design);
    const name = 's/the-rule (scales-with-text)';
    return {
      findings: findings.filter(({ rule }) => rule === name).map(({ message, data, step }) => ({ message, data, step })),
      unchecked: Object.fromEntries(Object.entries(unchecked).filter(([rule]) => rule.startsWith(name))),
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('scales-with-text: a height that stays the same at a larger text size fails, on the larger screen', () => {
  const { findings, unchecked } = scaling({ height: 22, textSize: 'large' }, { height: 22, textSize: 'accessibility-medium' });
  assert.deepEqual(findings, [{
    message: 'b is 22 pt high at the text size accessibility-medium, and 22 pt at large',
    data: { sizes: ['large', 'accessibility-medium'], heights: [22, 22] },
    step: 1,
  }]);
  assert.deepEqual(unchecked, {});
});

test('scales-with-text: a height that grows passes', () => {
  assert.deepEqual(scaling({ height: 20, textSize: 'large' }, { height: 36, textSize: 'accessibility-medium' }), { findings: [], unchecked: {} });
});

test('scales-with-text: one text size in the run is not checked', () => {
  assert.deepEqual(scaling({ height: 20, textSize: 'large' }, { height: 20, textSize: 'large' }), {
    findings: [],
    unchecked: { 's/the-rule (scales-with-text)': ['the run saw its elements at one text size only'] },
  });
});

test('scales-with-text: an iOS text size from before capture version 2 is not trusted', () => {
  assert.deepEqual(scaling({ height: 22, textSize: 'large', version: 1 }, { height: 22, textSize: 'accessibility-medium', version: 1 }).unchecked, {
    's/the-rule (scales-with-text)': ['no screen showed its elements whole, with a known text size'],
  });
});

test('scales-with-text must be true, and not on parts of the phone', () => {
  assert.throws(() => parse({ rule: '{ expect: $a, scales-with-text: yes }' }), /scales-with-text must be true/);
  assert.throws(() => parse({ rule: '{ expect: $system.header, scales-with-text: true }' }), /can't be checked on parts of the phone/);
});
