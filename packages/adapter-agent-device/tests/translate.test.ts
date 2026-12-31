import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { checkTree, parseSpec, type Rect, type UiNode } from '@layout-oracle/core';
import { PNG } from 'pngjs';

import { toTree, type RawSnapshot } from '../src/index.ts';
import { loadSample } from '../src/samples.ts';
import { textScaleOf } from '../src/text-scale.ts';
import { checkCaptures, design, drawn, drawnOnAndroid, elementsOf, findings, type Drawn } from './helpers.ts';

/** What the automatic checks find on a capture of its own. */
const checked = (...nodes: Drawn[]) => findings(drawn(...nodes), []);

const has = (elements: UiNode[], role: string) => elements.some((e) => e.role === role);

test('the keyboard\'s own keys are not app elements, but the tab bar under them is', () => {
  // In this sample the globe and microphone keys are Buttons next to the branch that holds the Keyboard, and slide over the tab bar.
  const { snapshot } = loadSample('keyboard-globe-and-dictation-keys');
  const elements = elementsOf(snapshot);
  assert.deepEqual(elements.filter((e) => e.role === 'button' && e.rect.y > 760 && e.rect.y < 800).map((e) => e.testId), ['tab-shop', 'tab-cart', 'tab-orders', 'tab-profile']);
  assert.ok(elements.some((e) => e.testId === 'checkout-place-order'));
  assert.ok(has(elements, 'tab-bar') && toTree(snapshot).keyboard);
  // Nodes that are labelled by another language are no different.
  const german = structuredClone(snapshot);
  for (const node of german.nodes) if (node.label === 'Next keyboard' || node.identifier === 'dictation') node.label = 'Nächste Tastatur';
  assert.deepEqual(findings(german), []);
});

test('the keyboard branch never takes the app with it', () => {
  const { snapshot } = loadSample('keyboard-globe-and-dictation-keys');
  const keys = (nodes: typeof snapshot.nodes) => elementsOf({ ...snapshot, nodes }).filter((e) => e.text === 'Next keyboard' && e.role === 'button').length;
  const keyboard = snapshot.nodes.find((n) => n.kind === 'keyboard')!;
  const at = (index: number) => snapshot.nodes.find((n) => n.index === index)!;
  assert.equal(keys(snapshot.nodes), 0);

  // The Keyboard directly under the screen-sized wrapper: that wrapper may be the app's own window, so only the Keyboard goes.
  const wrapper = at(at(at(keyboard.parentIndex!).parentIndex!).parentIndex!);
  assert.deepEqual(wrapper.rect, snapshot.nodes[0]!.rect);
  const flat = structuredClone(snapshot.nodes);
  const kb = flat.find((n) => n.kind === 'keyboard')!;
  kb.parentIndex = wrapper.index;
  assert.equal(keys(flat), 1);

  // An app field in the same branch as the Keyboard, above it: the branch is not the keyboard's alone.
  const mixed = structuredClone(snapshot.nodes);
  const field = mixed.find((n) => n.identifier === 'checkout-street')!;
  field.parentIndex = at(keyboard.parentIndex!).parentIndex!;
  field.rect = { ...field.rect!, y: 100 };
  assert.equal(keys(mixed), 1);
});

test('ios: the keyboard begins above its frame, at its rounded top or its suggestions', () => {
  const frame = { x: 0, y: 590, width: 402, height: 226 };
  const capture = (strip?: number[]) => ({
    ...drawn(
      // As on the shop's sign-up screen: it ends above the frame's edge, and its lower half is under the keyboard.
      ['button', '', [16, 540, 370, 48], 0, 'sign-in'],
      ...(strip ? [['other', '', strip, 0, 'SystemInputAssistantView'] as Drawn] : []),
    ),
    keyboard: { kind: 'visible', frame },
  });
  assert.deepEqual(toTree(capture()).keyboard, { ...frame, y: 573, height: 243 });
  assert.deepEqual(toTree(capture([0, 546, 402, 44])).keyboard, { ...frame, y: 546, height: 270 });

  // A colour is only read in full view, so the check says what hides the button.
  const spec = parseSpec('version: 0\nname: s\nprecondition: { visible: $a }\nelements:\n  $a: { test-id: "sign-in" }\nrules:\n  r: { expect: $a, background: color.primary }\n', 's.layout.yaml', design);
  const dir = mkdtempSync(join(tmpdir(), 'layout-keyboard-'));
  try {
    const screenshot = join(dir, 'screen.png');
    writeFileSync(screenshot, PNG.sync.write(new PNG({ width: 402, height: 874 })));
    const { notChecked } = checkTree(toTree(capture()), { design, specs: [spec], screenshot });
    assert.deepEqual(notChecked.find(({ rule }) => rule === 's/r (background)')?.reason, 'sign-in is covered by the keyboard');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('android: boxes are in dp and only the app counts', () => {
  const { snapshot } = loadSample('android-cart');
  const elements = elementsOf(snapshot);
  assert.equal(Math.round(elements[0]!.rect.width), 411);
  assert.equal(toTree(snapshot).platform, 'android');
  assert.ok(!elements.some((e) => e.testId?.startsWith('com.android.systemui')), 'the status bar is not part of the app');
  assert.ok(has(elements, 'header') && has(elements, 'tab-bar'), 'the app bar and the tab bar are found');
});

test('android: a capture already in dp is not scaled again', () => {
  const { snapshot } = loadSample('android-cart');
  const density = snapshot.androidSnapshot!.pixelDensity!;
  const dp = (rect: Rect): Rect => ({ x: rect.x / density, y: rect.y / density, width: rect.width / density, height: rect.height / density });
  const inDp = {
    ...snapshot,
    coordinates: { unit: 'dp', pixelDensity: density },
    nodes: snapshot.nodes.map((node) => (node.rect ? { ...node, rect: dp(node.rect) } : node)),
    ...(snapshot.keyboard?.frame ? { keyboard: { ...snapshot.keyboard, frame: dp(snapshot.keyboard.frame) } } : {}),
  };
  assert.deepEqual(toTree(inDp).root.rect, toTree(snapshot).root.rect);
  assert.deepEqual(findings(inDp), findings(snapshot));
});

test('android: a clean catalog from agent-device 0.22.6, with boxes in dp and `tab` kinds', () => {
  const { snapshot } = loadSample('android-catalog-dp');
  const elements = elementsOf(snapshot);
  assert.equal(Math.round(elements[0]!.rect.width), 411);
  assert.ok(has(elements, 'header') && has(elements, 'tab-bar'), 'the app bar and the tab bar are found');
  assert.deepEqual(findings(snapshot), []);
});

test('generic: a system sheet ends at the bottom, and its content goes on below when it is partly open', () => {
  const inSheet = (top: number, y: number, ...views: Drawn[]) =>
    checked(
      ['window', '', [0, 0, 402, 874]],
      ['other', '', [0, 0, 402, 874], 1],
      ['other', '', [0, 0, 402, 874], 1],
      ['other', 'dismiss popup', [-402, -874, 1206, 2622], 3, 'PopoverDismissRegion'],
      ['other', '', [8, top, 386, 867 - top], 3],
      ['button', 'Pay', [16, y, 370, 48], 5, 'pay'],
      ...views,
    );
  assert.deepEqual(inSheet(438, 850), []);
  assert.deepEqual(inSheet(438, 900), []);
  assert.deepEqual(inSheet(62, 850), ['off-screen: pay'], 'it is open all the way');
  assert.deepEqual(inSheet(62, 900), []);
  assert.deepEqual(inSheet(62, 900, ['other', '', [8, 62, 386, 900], 5]), ['off-screen: pay'], 'its page goes on past the bottom');
  // The same boxes in the page itself: a lower part that is too small for its content.
  assert.deepEqual(checked(['window', '', [0, 0, 402, 874]], ['other', '', [0, 0, 402, 874], 1], ['other', '', [0, 438, 402, 436], 2], ['button', 'Pay', [16, 850, 370, 48], 3, 'pay']), ['off-screen: pay']);
});

test('generic: a button of a menu over the list is no floating button, also when iOS lists it before the menu', () => {
  const over = (...nodes: Drawn[]) =>
    checked(
      ['other', '', [0, 0, 402, 874]],
      ['scroll-area', '', [0, 100, 402, 774], 1, 'list'],
      ['other', '', [0, 100, 402, 774], 2],
      ['button', 'Delete', [150, 400, 100, 48], 3, 'delete'],
      ...nodes,
    ).filter((finding) => finding.startsWith('stuck-under-bar'));
  assert.deepEqual(over(['button', 'OK', [40, 390, 282, 60], 1, 'ok'], ['other', '', [40, 390, 322, 300], 1, 'menu']), [], 'iOS lists what is in its corner before it');
});

test('what iOS lists before a view, in its top-left corner, gets the setting of the view', () => {
  const card = drawn(
    ['other', '', [0, 0, 402, 800], 0, 'map'],
    ['button', 'Behind', [60, 220, 15, 15], 1, 'pin-1'],
    ['button', 'X', [40, 200, 20, 20], 1, 'pin-2'],
    ['other', '', [40, 200, 100, 60], 1, 'info'],
  );
  const spec = parseSpec('version: 0\nname: map\nprecondition: { visible: $map }\nelements:\n  $map: { test-id: "map" }\n  $info: { test-id: "info" }\nautomatic: { touch-target: { on: $info, min: 20, why: a } }\n', 'map.layout.yaml', design);
  const report = checkCaptures([{ snapshot: { ...card, textSize: 'large' } }], { specs: [spec] });
  assert.deepEqual(report.findings.map(({ rule, elements }) => `${rule}: ${Object.keys(elements).join(', ')}`), ['touch-target: pin-1'], 'what comes before it elsewhere lies behind it');
  assert.equal(report.adjusted![0]!.heldBack.length, 1);
});

test('scales-with-text: an iOS text size from before capture version 2 is not trusted', () => {
  const spec = parseSpec('version: 0\nname: s\nprecondition: { visible: $b }\nelements:\n  $b: { test-id: "b" }\nrules:\n  the-rule: { expect: $b, scales-with-text: true }\n', 's.layout.yaml', design);
  const unchecked = (version: number) => {
    const at = (textSize: string) => ({ version, snapshot: { ...drawn(['text', 'Total', [0, 100, 100, 22], 0, 'b']), textSize } });
    return checkCaptures([at('large'), at('accessibility-medium')], { specs: [spec] }).unchecked['s/the-rule (scales-with-text)'];
  };
  assert.deepEqual(unchecked(1), ['no screen showed its elements whole, with a known text size']);
  assert.equal(unchecked(2), undefined, 'the same from version 2 is');
});

test('a saved text size is a factor on Android and a name on iOS', () => {
  assert.equal(textScaleOf('1.5', 'android'), 1.5);
  assert.equal(textScaleOf('large', 'ios'), 1);
  assert.equal(textScaleOf('accessibility-medium', 'ios'), 1.786);
  assert.equal(textScaleOf('huge', 'ios'), undefined);
  assert.equal(textScaleOf(undefined, 'ios'), undefined);
});

test('android: a second window of the app does not have the header or the list of the page under it', () => {
  type View = [kind: string, label: string, box: number[], parent?: number, id?: string];
  const over = (...views: View[]) => {
    const snapshot = structuredClone(loadSample('android-catalog-dp').snapshot);
    const first = Math.max(...snapshot.nodes.map(({ index }) => index)) + 1;
    for (const [i, [kind, label, [x, y, width, height], parent, identifier]] of views.entries()) {
      snapshot.nodes.push({
        index: first + i, kind, label, bundleId: snapshot.appBundleId, rect: { x: x!, y: y!, width: width!, height: height! },
        ...(parent !== undefined ? { parentIndex: first + parent } : {}), ...(identifier ? { identifier } : {}),
      });
    }
    return { snapshot, found: findings(snapshot, []) };
  };
  const dialog = over(['group', '', [0, 0, 411, 914]], ['scroll-area', '', [0, 0, 411, 914], 0], ['group', '', [0, 0, 411, 300], 1], ['text', 'A very long title that never fits here', [16, 60, 120, 22], 2, 'title']);
  assert.deepEqual(toTree(dialog.snapshot).root.children!.at(-1)!.role, 'window');
  assert.deepEqual(dialog.found, ['text-fit: title'], 'the header of the page covers nothing in it');
  const popup = over(['group', '', [40, 300, 120, 48]], ['button', 'Undo', [40, 300, 120, 48], 0, 'undo']);
  assert.deepEqual(popup.found, [], 'it is no floating button of the page');
  assert.deepEqual(toTree(over(['button', 'Undo', [40, 300, 120, 48], undefined, 'undo']).snapshot).root.children!.at(-1)!.children![0]!.testId, 'undo', 'a control can be a window of its own');
});

test('android: a dialog at the bottom with two buttons stays a window, and is no tab bar', () => {
  const buttons = (parent: number): Drawn[] => [['button', 'Cancel', [16, 720, 176, 48], parent, 'cancel'], ['button', 'OK', [208, 720, 176, 48], parent, 'ok']];
  const treeWith = (bar: Drawn, ...views: Drawn[]) => {
    const snapshot = drawnOnAndroid(['text', 'Your cart', [16, 80, 200, 24], 0, 'title'], bar, ...views);
    snapshot.nodes[0]!.rect = { x: 0, y: 0, width: 800, height: 1600 };
    return snapshot;
  };
  const roles = (snapshot: RawSnapshot) => elementsOf(snapshot).filter(({ role }) => role === 'window' || role === 'tab-bar').map(({ role }) => role);
  const box = [0, 700, 400, 100];
  const dialog = treeWith(['other', '', box], ...buttons(2));
  delete dialog.nodes[2]!.parentIndex;
  assert.deepEqual(roles(dialog), ['window']);
  assert.deepEqual(roles(treeWith(['other', '', box], ...buttons(2))), ['tab-bar'], 'the same view in the page');

  const own = treeWith(['other', '', box], ['other', '', box, 2], ...buttons(3));
  delete own.nodes[2]!.parentIndex;
  assert.deepEqual(roles(own), ['window', 'tab-bar'], 'a window can have a tab bar of its own');
});

test('ios: a partly open sheet can have a bar for its first view', () => {
  const sheet = (bar: Drawn, ...views: Drawn[]) =>
    checked(['window', '', [0, 0, 402, 874]], ['other', '', [0, 0, 402, 874], 1], ['other', '', [0, 0, 402, 874], 1], bar, ...views);
  const [yes, no]: Drawn[] = [['button', 'Yes', [16, 850, 150, 48], 4, 'yes'], ['button', 'No', [200, 850, 150, 48], 4, 'no']];
  assert.deepEqual(sheet(['other', '', [0, 700, 402, 174], 3], yes!, no!), [], 'it looks like a tab bar');
  assert.deepEqual(sheet(['navigation-bar', '', [0, 500, 402, 374], 3], yes!), []);
});

test('ios: a picture in the corner of a page does not cover the texts that iOS lists after it', () => {
  const found = checked(
    ['other', '', [0, 0, 402, 874]],
    ['image', 'Hero', [0, 0, 402, 300], 1, 'hero'],
    ['other', '', [0, 0, 402, 874], 1, 'page'],
    ['scroll-area', '', [0, 0, 402, 874], 3, 'list'],
    ['text', 'A very long title that never fits in this narrow box', [16, 60, 100, 22], 4, 'title'],
  );
  assert.ok(found.includes('text-fit: title'), found.join('; '));
});

test('android: a dialog can reach past the window of the page', () => {
  const snapshot = structuredClone(loadSample('android-catalog-dp').snapshot);
  const index = Math.max(...snapshot.nodes.map((node) => node.index)) + 1;
  const bundleId = snapshot.appBundleId;
  snapshot.nodes.push(
    { index, kind: 'group', bundleId, rect: { x: 0, y: 600, width: 440, height: 360 } },
    { index: index + 1, parentIndex: index, kind: 'button', label: 'Save', identifier: 'save', bundleId, rect: { x: 300, y: 900, width: 130, height: 48 } },
  );
  assert.deepEqual(findings(snapshot, []).filter((finding) => finding.startsWith('off-screen')), []);
});
