import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import type { RunInfo } from '../src/capture/format.ts';
import { checkRun, type RunReport } from '../src/check.ts';
import { loadDesign } from '../src/design.ts';
import { renderDetection } from '../src/detection.ts';
import { renderReport } from '../src/report.ts';
import { parseSpec } from '../src/spec.ts';

const design = { ...(await loadDesign(new URL('../design.yaml', import.meta.url).pathname)), iosAppLabel: undefined };

/** A map with two pins that lie over each other, one with a label, and a button of 20 pt, rounded to pixels. */
const MAP: [kind: string, label: string, box: number[], parent: number, id?: string][] = [
  ['other', '', [0, 0, 402, 800], 0, 'map'],
  ['button', 'Cafe', [100, 100, 40, 40], 1, 'pin-1'],
  ['button', 'Museum', [120, 110, 40, 40], 1, 'pin-2'],
  ['text', 'Art', [125, 125, 30, 20], 3],
  ['button', 'Info', [300, 300, 19.8, 20.2], 1, 'info'],
];

const HEAD = 'version: 0\nprecondition: { visible: $map }\nelements:\n  $map: { test-id: "map" }\n  $pin: { test-id: "pin-{key}" }\n  $info?: { test-id: "info" }\n';
const parse = (automatic: string, { name = 'map', more = '' } = {}) => parseSpec(`name: ${name}\n${more}${HEAD}automatic: ${automatic}\n`, `${name}.layout.yaml`, design);

function check(...specs: ReturnType<typeof parse>[]): RunReport {
  return checkOn(MAP, ...specs);
}

function checkOn(elements: typeof MAP, ...specs: ReturnType<typeof parse>[]): RunReport {
  const dir = mkdtempSync(join(tmpdir(), 'layout-settings-'));
  try {
    const nodes = [['application', '', [0, 0, 402, 874], 0] as (typeof MAP)[number], ...elements].map(([kind, label, [x, y, width, height], parentIndex, identifier], index) => ({
      index, kind, label, rect: { x, y, width, height }, ...(index ? { parentIndex } : {}), ...(identifier ? { identifier } : {}),
    }));
    writeFileSync(join(dir, 'a.jsonl'), JSON.stringify({ version: 2, attemptId: 'a', step: 0, before: 'tap', settled: true, snapshot: { nodes, textSize: 'large' } }));
    writeFileSync(join(dir, 'run.json'), JSON.stringify({ bugs: [], tests: { a: { title: 'map', status: 'passed' } } }));
    return checkRun(dir, specs, design);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const found = ({ findings }: RunReport) => findings.map(({ rule, elements }) => `${rule}: ${Object.keys(elements).join(', ')}`);
const OVERLAPS = ['overlap: pin-1, pin-2', 'overlap: pin-1, text "Art"'];
const SMALL = 'touch-target: info';

test('without settings every check runs as it is', () => {
  const report = check();
  assert.deepEqual(found(report), [...OVERLAPS, SMALL]);
  assert.equal(report.adjusted, undefined);
});

test('a check can be off on a screen, which is listed and does not count as checked', () => {
  const report = check(parse('{ overlap: { enabled: false, why: Pins may share a spot } }'));
  assert.deepEqual(found(report), [SMALL]);
  assert.deepEqual(report.unchecked.overlap, ['turned off in map: Pins may share a spot']);
  const counted = report.adjusted!.map(({ heldBack, ...adjustment }) => ({ ...adjustment, heldBack: heldBack.length }));
  assert.deepEqual(counted, [{ spec: 'map', check: 'overlap', change: 'off', why: 'Pins may share a spot', screens: 1, heldBack: 2 }]);
  assert.match(renderReport({ bugs: [], tests: { a: { title: 'map', file: 'map.ts', status: 'passed', durationMs: 1 } } }, report), /1 automatic check setting from spec files[\s\S]*\*\*overlap\*\* off \(map\): Pins may share a spot\. 2 findings held back on 1 screen/);
});

test('a check can be off for some elements and what is on them', () => {
  const report = check(parse('{ overlap: { on: $pin, enabled: false, why: Pins may share a spot } }'));
  assert.deepEqual(found(report), [SMALL]);
  assert.equal(report.unchecked.overlap, undefined, 'the rest of the screen was checked');
  assert.equal(report.adjusted![0]!.change, 'off for $pin');
});

test('every finding a setting held back is listed under it, so another cause shows', () => {
  const search: typeof MAP = [...MAP, ['button', 'Search this area', [90, 90, 150, 30], 1, 'search']];
  const report = checkOn(search, parse('{ overlap: { on: $pin, enabled: false, why: Pins may share a spot } }'));
  const held = report.adjusted![0]!.heldBack.map(({ message }) => message);
  assert.deepEqual(held, ['pin-1 and pin-2 overlap by 20 pt', 'pin-1 and text "Art" overlap by 15 pt', 'pin-1 and search overlap by 20 pt', 'pin-2 and search overlap by 10 pt']);

  const info: RunInfo = { bugs: [], tests: { a: { title: 'map', file: 'map.ts', status: 'passed', durationMs: 1 } } };
  const listed = /4 findings held back on 1 screen\.\n  - `pin-1` and `pin-2` overlap by 20 pt\n  - [^\n]+\n  - `pin-1` and `search` overlap by 20 pt\n/;
  assert.match(renderReport(info, report), listed);
  const run = { info, report };
  const { page } = renderDetection(run, run, {});
  for (const note of ['with bugs', 'without bugs']) assert.match(page.split(`from spec files (${note})`)[1]!, listed);
});

test('a check can be off except for some elements', () => {
  assert.deepEqual(found(check(parse('{ touch-target: [{ enabled: false, why: a }, { on: $info, enabled: true, why: b }], overlap: { enabled: false, why: c } }'))), [SMALL]);
  assert.deepEqual(found(check(parse('{ touch-target: [{ enabled: false, why: a }, { on: $pin, enabled: true, why: b }], overlap: { enabled: false, why: c } }'))), []);
});

test('a limit can be looser or stricter, for the screen or some elements', () => {
  assert.deepEqual(found(check(parse('{ touch-target: { min: 20, why: a } }'))), OVERLAPS);
  assert.deepEqual(found(check(parse('{ touch-target: { on: $pin, min: size.touch, why: a } }'))), [...OVERLAPS, 'touch-target: pin-1', 'touch-target: pin-2', SMALL]);
  // The pins reach 20 pt into each other, and the label 15.
  assert.deepEqual(found(check(parse('{ overlap: { allow: 15, why: a } }'))), [OVERLAPS[0], SMALL]);
});

test('elements that only touch do not overlap, also when nothing is allowed', () => {
  const at = (y: number) => {
    const page: typeof MAP = [MAP[0]!, ['button', 'a', [10, 100.1, 40, 40.2], 1, 'pin-1'], ['button', 'b', [10, y, 40, 40], 1, 'pin-2']];
    return found(checkOn(page, parse('{ overlap: { allow: 0, why: a } }')));
  };
  assert.deepEqual(at(140.29999), [], 'rounded');
  assert.deepEqual(at(140), ['overlap: pin-1, pin-2']);
});

test('a setting that held nothing back says so', () => {
  assert.deepEqual(check(parse('{ contrast: { min: 3, why: a } }')).adjusted![0]!.heldBack, []);
});

test('settings only count on the screens of their spec', () => {
  const other = parseSpec('version: 0\nname: other\nprecondition: { visible: $x }\nelements: { $x: { test-id: "x" } }\nautomatic: { overlap: { enabled: false, why: a } }\n', 'other.layout.yaml', design);
  const report = check(other);
  assert.deepEqual(found(report), [...OVERLAPS, SMALL]);
  assert.equal(report.adjusted, undefined);
});

test('the setting that names an element wins over one for what it is in, in any order', () => {
  const pin = '{ on: $map, min: 44, why: a }';
  const info = '{ on: $info, min: 16, why: b }';
  for (const list of [[pin, info], [info, pin]]) assert.deepEqual(found(check(parse(`{ touch-target: [${list}] }`))).filter((f) => f === SMALL), []);
  assert.ok(found(check(parse('{ touch-target: [{ on: $map, enabled: false, why: a }, { on: $info, enabled: true, why: b }] }'))).includes(SMALL));
});

test('of views listed next to each other, the setting of the inner one wins, in any order', () => {
  const box = { map: [0, 0, 402, 800], card: [20, 100, 200, 200], x: [40, 120, 15, 15] };
  const screen = (card: number[], parent = 0): typeof MAP => [['other', '', box.map, 0, 'map'], ['other', '', card, parent, 'card'], ['button', 'X', box.x, parent, 'x']];
  const parseCard = (automatic: string, name = 'map') => parseSpec(`name: ${name}\nversion: 0\nprecondition: { visible: $map }\nelements:\n  $map: { test-id: "map" }\n  $card: { test-id: "card" }\nautomatic: ${automatic}\n`, `${name}.layout.yaml`, design);
  const off = (on: string) => `{ on: ${on}, enabled: false, why: a }`;
  const on = (name: string) => `{ on: ${name}, enabled: true, why: b }`;
  // Next to the map, in it, and with the same box as the map.
  for (const elements of [screen(box.card), screen(box.card, 1), screen(box.map)]) {
    for (const [outer, inner, expected] of [[off('$map'), on('$card'), ['touch-target: x']], [on('$map'), off('$card'), []]] as const) {
      for (const [a, b] of [[outer, inner], [inner, outer]]) {
        assert.deepEqual(found(checkOn(elements, parseCard(`{ touch-target: [${a}, ${b}] }`))), expected);
        const split = checkOn(elements, parseCard(`{ touch-target: ${a} }`), parseCard(`{ touch-target: ${b} }`, 'twin'));
        assert.equal(split.specErrors, undefined);
        assert.deepEqual(found(split), expected);
      }
    }
  }
});

test('what iOS lists before a view, in its top-left corner, gets the setting of the view', () => {
  const card: typeof MAP = [
    ['other', '', [0, 0, 402, 800], 0, 'map'],
    ['button', 'Behind', [60, 220, 15, 15], 1, 'pin-1'],
    ['button', 'X', [40, 200, 20, 20], 1, 'pin-2'],
    ['other', '', [40, 200, 100, 60], 1, 'info'],
  ];
  const report = checkOn(card, parse('{ touch-target: { on: $info, min: 20, why: a } }'));
  assert.deepEqual(found(report), ['touch-target: pin-1'], 'what comes before it elsewhere lies behind it');
  assert.equal(report.adjusted![0]!.heldBack.length, 1);
});

test('a finding that two settings hold back counts for one of them', () => {
  const base = parse('{ overlap: { enabled: false, why: a } }');
  const state = parse('{ overlap: { enabled: false, why: b } }', { name: 'open', more: 'state-of: map\n' });
  assert.deepEqual(check(base, state).adjusted!.map(({ spec, heldBack }) => [spec, heldBack.length]), [['open', 2], ['map', 0]]);
});

test('two buttons with one name each count for their own setting', () => {
  // Without test ids, both go by the name `button "Edit"`.
  const twins: typeof MAP = [
    ['other', '', [0, 0, 402, 800], 0, 'map'],
    ['other', '', [0, 100, 402, 50], 1, 'pin-1'],
    ['button', 'Edit', [10, 110, 20, 20], 2],
    ['other', '', [0, 200, 402, 50], 1, 'info'],
    ['button', 'Edit', [10, 210, 16, 16], 4],
  ];
  const held = (automatic: string) => {
    const report = checkOn(twins, parse(`{ touch-target: ${automatic} }`));
    return [report.findings.length, ...report.adjusted!.map(({ heldBack }) => heldBack.length)];
  };
  assert.deepEqual(held('[{ on: $pin, enabled: false, why: a }, { on: $info, min: 10, why: b }]'), [0, 1, 1]);
  assert.deepEqual(held('{ on: $info, enabled: false, why: a }'), [1, 1], 'the other one is still reported');
});

test('a check that is off, but for elements that are not there, is not checked', () => {
  const report = checkOn(MAP.slice(0, 4), parse('{ overlap: [{ enabled: false, why: a }, { on: $info, enabled: true, why: b }] }'));
  assert.deepEqual(report.unchecked.overlap, ['turned off in map: a']);
});

test('what lies over an element in a container of its own does not get its settings', () => {
  const dialog: typeof MAP = [...MAP.slice(0, 4), ['other', '', [50, 200, 300, 300], 0], ['button', 'Close', [60, 210, 15, 15], 5, 'close']];
  assert.ok(found(checkOn(dialog, parse('{ touch-target: { on: $map, enabled: false, why: a } }'))).includes('touch-target: close'));
});

test('stuck-under-bar can be off but for some content or some bar', () => {
  const page: typeof MAP = [
    ['other', '', [0, 0, 402, 874], 0, 'map'],
    ['scroll-area', '', [0, 100, 402, 774], 1, 'list'],
    ['other', '', [0, -400, 402, 1274], 2],
    ['button', 'Review', [16, 810, 370, 48], 3, 'info'],
    ['other', '', [0, 800, 402, 74], 1, 'pin-1'],
  ];
  const stuck = ['stuck-under-bar: info, pin-1'];
  assert.deepEqual(found(checkOn(page)), stuck);
  assert.deepEqual(found(checkOn(page, parse('{ stuck-under-bar: { on: $pin, enabled: false, why: a } }'))), []);
  for (const name of ['$info', '$pin']) assert.deepEqual(found(checkOn(page, parse(`{ stuck-under-bar: [{ enabled: false, why: a }, { on: ${name}, enabled: true, why: b }] }`))), stuck);
});

test('off-screen looks at the side and the bottom, each with the limit', () => {
  const at = (box: number[], setting?: string, height = 874) => {
    const page: typeof MAP = [['other', '', [0, 0, 402, height], 0, 'map'], ['button', 'Pay', box, 1, 'info']];
    return checkOn(page, ...(setting ? [parse(`{ off-screen: { ${setting}, why: a } }`)] : [])).findings.map(({ message }) => message);
  };
  const corner = [304, 850, 100, 50];
  assert.deepEqual(at(corner), ['info runs 2 pt past the side and 26 pt past the bottom of the screen']);
  assert.deepEqual(at(corner, 'allow: 5'), ['info runs 26 pt past the bottom of the screen']);
  assert.deepEqual(at(corner, 'allow: 26'), []);
  assert.deepEqual(at([410, 100, 40, 40], 'allow: 50'), ['info runs 48 pt past the side of the screen'], 'completely out of view');
  assert.deepEqual(at([100, 880, 40, 40], 'allow: 50', 1000), ['info runs 46 pt past the bottom of the screen'], 'completely out of view');
  // Half a point is ignored, unless the spec allows nothing.
  for (const [box, edge] of [[[302.5, 100, 100, 50], 'side'], [[100, 824.5, 100, 50], 'bottom']] as const) {
    assert.deepEqual(at([...box]), []);
    assert.deepEqual(at([...box], 'allow: 0'), [`info runs 0.5 pt past the ${edge} of the screen`]);
  }
});

test('two specs that set one element differently are a spec error, whatever their order', () => {
  const [a, b] = [parse('{ touch-target: { on: $info, min: 16, why: a } }'), parse('{ touch-target: { on: $info, min: 24, why: b } }', { name: 'twin' })];
  for (const specs of [[a, b], [b, a]]) assert.match(check(...specs).specErrors?.[0] ?? '', /touch-target is set differently for info by (map and twin|twin and map)/);
  // No contradiction: the same setting, other elements, or one that is closer.
  for (const automatic of ['{ touch-target: { on: $info, min: 16, why: b } }', '{ touch-target: { on: $pin, min: 24, why: b } }', '{ touch-target: { on: $map, min: 24, why: b } }']) {
    assert.equal(check(a, parse(automatic, { name: 'twin' })).specErrors, undefined);
  }
});

test('two specs that clash fail both reports, even with every bug found and no false alarm', () => {
  const spec = (min: number, name: string) => parse(`{ touch-target: { on: $info, min: ${min}, why: a }, overlap: { enabled: false, why: a } }`, { name });
  const tiny: typeof MAP = MAP.map((element) => (element[4] === 'info' ? ['button', 'Info', [300, 300, 8, 8], 1, 'info'] : element));
  const info: RunInfo = { bugs: [], tests: { a: { title: 'map', file: 'map.ts', status: 'passed', durationMs: 1 } } };
  const detection = (...specs: ReturnType<typeof parse>[]) =>
    renderDetection({ info, report: { ...checkOn(tiny, ...specs), bugs: ['tiny'] } }, { info, report: check(...specs) }, {
      tiny: { what: 'A tiny button', kind: 'Touch target', 'found-by': [{ rule: 'touch-target', on: 'info' }] },
    });
  assert.ok(detection(spec(16, 'map'), spec(16, 'twin')).ok, 'without the clash it passes');

  const clash = [spec(16, 'map'), spec(12, 'twin')];
  const { page, ok } = detection(...clash);
  assert.ok(!ok);
  assert.match(page, /1 of 1 bugs found · ❌ 1 spec error\n/);
  assert.match(page, /### ✅ False alarms: 0/);
  assert.match(page, /- touch-target is set differently for info by map and twin; keep one of them \(both runs\)/);
  assert.match(renderReport(info, check(...clash)), /^## 🔴 Tests 1\/1 passed · Layout: 1 spec error\n/);
});

test('stuck-under-bar can be off for a header', () => {
  const page: typeof MAP = [
    ['other', '', [0, 0, 402, 874], 0, 'map'],
    ['navigation-bar', '', [0, 50, 402, 60], 1, 'info'],
    ['scroll-area', '', [0, 0, 402, 874], 1, 'list'],
    ['other', '', [0, 0, 402, 300], 3],
    ['button', 'First', [16, 70, 370, 48], 4, 'pin-1'],
  ];
  const stuck = ['stuck-under-bar: pin-1, the header'];
  assert.deepEqual(found(checkOn(page)), stuck);
  const report = checkOn(page, parse('{ stuck-under-bar: { on: $info, enabled: false, why: a } }'));
  assert.deepEqual(found(report), []);
  assert.equal(report.adjusted![0]!.heldBack.length, 1);
  assert.deepEqual(found(checkOn(page, parse('{ stuck-under-bar: [{ enabled: false, why: a }, { on: $info, enabled: true, why: b }] }'))), stuck);
});

test('the spec of a state goes before that of the screen, and two others must not disagree', () => {
  const base = parse('{ touch-target: { min: 44, why: a } }');
  const state = parse('{ touch-target: { min: 20, why: b } }', { name: 'open', more: 'state-of: map\n' });
  const report = check(base, state);
  assert.deepEqual(found(report), OVERLAPS);
  assert.equal(report.specErrors, undefined);
  const named = (setting: string) => `{ touch-target: { on: $info, ${setting}, why: a }, overlap: { enabled: false, why: a } }`;
  assert.deepEqual(found(check(parse(named('enabled: false')), parse(named('min: 24'), { name: 'open', more: 'state-of: map\n' }))), [SMALL]);
  assert.match(check(base, parse('{ touch-target: { min: 20, why: b } }', { name: 'twin' })).specErrors![0]!, /touch-target is set differently for the whole screen by map and twin/);
});

for (const [what, automatic, message] of [
  ['an unknown check', '{ overlaps: { enabled: false, why: a } }', /automatic: does not know "overlaps", only off-screen, overlap/],
  ['no reason', '{ overlap: { enabled: false } }', /overlap: needs "why"/],
  ['a setting that sets nothing', '{ overlap: { why: a } }', /overlap: needs "enabled" or "allow"/],
  ['a limit the check does not have', '{ text-fit: { min: 3, why: a } }', /text-fit: does not know "min"/],
  ['a limit for a check that is off', '{ overlap: { enabled: false, allow: 3, why: a } }', /can't be off and have "allow"/],
  ['an element that is not declared', '{ overlap: { on: $pins, enabled: false, why: a } }', /\$pins is not declared/],
  ['an element twice', '{ overlap: [{ on: $pin, enabled: false, why: a }, { on: $pin, allow: 3, why: a }] }', /lists \$pin twice/],
  ['a contrast that is a length', '{ contrast: { min: size.touch, why: a } }', /must be a contrast from 1 to 21/],
  ['"off" for false', '{ overlap: { enabled: off, why: a } }', /"enabled" must be true or false/],
] as const) {
  test(`refuses ${what}`, () => assert.throws(() => parse(automatic), message));
}
