import { bottom, isEmpty, overlap, right, UI_TREE_VERSION, type AdapterOptions, type Edge, type Rect, type UiAdapter, type UiNode, type UiRecord, type UiRole, type UiScrollArea, type UiState, type UiTree } from '@layout-oracle/core';

import { fromAndroid, isAndroid, SIDEWAYS } from './android.ts';
import { readCaptures, SOURCE, type CaptureRecord, type RawNode, type RawSnapshot } from './capture/format.ts';
import { textScaleOf } from './text-scale.ts';

/**
 * Turns what agent-device saved into UI trees. This file knows how iOS and
 * agent-device report a screen; android.ts knows what Android does differently.
 */

/**
 * Reads the captures that `withLayoutCapture` saved, with a gap for each one that shows no screen of the app at rest.
 * `appName` is the label of the app on the root of an iOS capture. Android names the app on each node.
 */
export const agentDeviceAdapter: UiAdapter = {
  source: SOURCE,
  translateRun: (run, options) => readCaptures(run).map((record) => translateRecord(record, options)),
};

function translateRecord(record: CaptureRecord, options: AdapterOptions): UiRecord {
  const { attemptId, step, before } = record;
  const at = { version: UI_TREE_VERSION, attemptId, step, before } as const;
  const gap = unusable(record, options);
  if (gap !== undefined || 'error' in record) return { ...at, gap: gap! };
  return {
    ...at,
    tree: toTree(record.snapshot),
    ...(record.screenshot ? { screenshot: record.screenshot } : {}),
    // Runs saved before captures told about scrolls are checked as if there were none.
    scrolledSinceFocus: record.scrolled ?? false,
  };
}

function unusable(record: CaptureRecord, { appName }: AdapterOptions): string | undefined {
  if ('error' in record) return record.error;
  if (!record.settled) return 'the screen never came to rest';
  // On iOS appBundleId still names the target when another app owns the entire capture.
  const { snapshot } = record;
  const root = snapshot.nodes[0];
  if (appName && !isAndroid(snapshot) && root?.kind === 'application' && root.label && root.label !== appName) {
    return `the screen belongs to ${root.label}, expected ${appName}`;
  }
  try {
    if (!normalize(snapshot).nodes[0]?.rect) return 'the capture has no application node with a box';
  } catch (error) {
    return (error as Error).message;
  }
  return transition(snapshot);
}

/** A capture with the same units and kinds on both platforms, and the app itself as the first node. */
export const normalize = (snapshot: RawSnapshot) => (isAndroid(snapshot) ? fromAndroid(snapshot) : snapshot);

/** Why a screen can't be at rest, if its boxes show so. */
export function transition(snapshot: RawSnapshot): string | undefined {
  const { nodes } = normalize(snapshot);
  const screen = nodes[0]?.rect;
  if (!screen) return undefined;
  // While a screen is pushed, the one before it stays behind it, shifted to the side. It goes when the push is done.
  const fullWidth = nodes.filter(({ rect }) => rect && Math.abs(rect.width - screen.width) <= 1 && rect.height > screen.height / 2);
  const parked = fullWidth.some(
    (node) =>
      Math.abs(node.rect!.x) > 1 &&
      fullWidth.some((other) => other.parentIndex === node.parentIndex && other.index > node.index && Math.abs(other.rect!.x) <= 1),
  );
  return parked ? 'a screen was still being pushed' : undefined;
}

type Writable<T> = { -readonly [Key in keyof T]: T[Key] };

/** A node of the tree while it is being built. */
interface Draft extends Writable<Omit<UiNode, 'scroll' | 'children'>> {
  scroll?: Writable<UiScrollArea>;
  children: Draft[];
}

/** An element of the app on its way into the tree. */
interface Item {
  raw: RawNode;
  kind: string;
  node: Draft;
  parent?: Item;
  scroller?: Item;
}

/** What each kind of agent-device is in a UI tree. The others are groups. */
const ROLE_OF: Record<string, UiRole> = {
  text: 'text',
  image: 'image',
  button: 'button',
  link: 'control',
  switch: 'control',
  slider: 'control',
  radiobutton: 'control',
  checkbox: 'control',
  'text-field': 'text-field',
  'search-field': 'text-field',
  'text-view': 'text-field',
  securetextfield: 'password-field',
  'navigation-bar': 'header',
};

const FIELDS = new Set(['text-field', 'securetextfield', 'search-field', 'text-view']);

/** The UI tree of one capture. It has to show the app: `translateRecord` checks that first. */
export function toTree(snapshot: RawSnapshot): UiTree {
  const android = isAndroid(snapshot);
  const { nodes, keyboard } = normalize(snapshot);
  const screen = nodes[0]?.rect;
  if (!screen) throw new Error('the capture has no application node with a box');
  const { items, foreignTexts } = appItems(nodes, screen);
  const root = items[0]!;

  const tabBar = findTabBar(items, screen);
  if (tabBar) tabBar.node.role = 'tab-bar';
  if (android) {
    const header = items.find(({ node }) => node.role === 'header');
    markClippedEdges(items, screen, [header, tabBar]);
  } else {
    markSheets(items, screen);
    for (const item of items) drawCornersLast(item.node.children);
  }

  // iOS keeps empty windows of the system around, and the keyboard is one too. Only a sheet has text above the keyboard.
  const free = keyboard?.frame?.y ?? bottom(screen);
  if (foreignTexts.some((text) => !isEmpty(text) && overlap(text, screen) > 0 && bottom(text) <= free)) {
    for (const { node } of items) node.coveredBy = ['a system sheet'];
  }

  const platform = android ? 'android' : 'ios';
  // Android captures from before the text size was saved were all at the normal size.
  const textScale = textScaleOf(snapshot.textSize, platform) ?? (android ? 1 : undefined);
  return {
    platform,
    // With a hardware keyboard, iOS keeps the one on screen below the bottom edge.
    ...(keyboard?.frame && keyboard.frame.y < bottom(screen) ? { keyboard: android ? keyboard.frame : withTop(keyboard.frame, nodes) } : {}),
    ...(textScale !== undefined ? { textScale } : {}),
    root: finished(root.node),
  };
}

/** A node without the fields that say nothing. */
const finished = ({ children, ...node }: Draft): UiNode => ({ ...node, ...(children.length ? { children: children.map(finished) } : {}) });

/** The elements of the app, linked into a tree, and where the texts of other apps are. */
function appItems(nodes: RawNode[], screen: Rect): { items: Item[]; foreignTexts: Rect[] } {
  const root = nodes[0];
  const byIndex = new Map<number, Item>();
  const items: Item[] = [];
  const skipped = new Set<number>();
  const foreignTexts: Rect[] = [];
  const keyboardRoots = keyboardParts(nodes, screen);
  const inKeyboard = new Set<number>();

  for (const raw of nodes) {
    // The keyboard's own parts are no sheet: their texts say nothing about the app being covered.
    if (keyboardRoots.has(raw.index) || (raw.parentIndex !== undefined && inKeyboard.has(raw.parentIndex))) {
      inKeyboard.add(raw.index);
      skipped.add(raw.index);
      continue;
    }
    const kind = kindOf(raw);
    const parent = raw.parentIndex === undefined ? undefined : byIndex.get(raw.parentIndex);
    // System sheets, and on some phones the keyboard, are applications of their own inside the app's tree.
    const foreign = raw !== root && (kind === 'application' || isKeyboard(raw));
    // React Native reports each text twice, as the view and as the text in it.
    const repeated = kind === 'text' && parent?.kind === 'text';
    if (foreign || repeated || (raw.parentIndex !== undefined && skipped.has(raw.parentIndex))) {
      skipped.add(raw.index);
      if (!repeated && kind === 'text' && raw.label && raw.rect) foreignTexts.push(raw.rect);
      continue;
    }
    const scrolls = kind === 'scroll-area' || kind === SIDEWAYS;
    const state = stateOf(raw);
    const { x, y, width, height } = raw.rect ?? { x: 0, y: 0, width: 0, height: 0 };
    const item: Item = {
      raw,
      kind,
      node: {
        role: Object.hasOwn(ROLE_OF, kind) ? ROLE_OF[kind]! : 'group',
        ...(raw.identifier ? { testId: raw.identifier } : {}),
        ...(raw.label ? { text: raw.label } : {}),
        rect: { x, y, width, height },
        ...(state ? { state } : {}),
        ...(scrolls ? { scroll: { axis: kind === SIDEWAYS ? 'horizontal' : 'vertical' } } : {}),
        children: [],
      },
    };
    // Another window of the app, such as a dialog on Android, has no parent. It is drawn over the first one.
    const holder = parent ?? items[0];
    const ownWindow = holder !== undefined && !parent;
    if (ownWindow && item.node.role === 'group') item.node.role = 'window';
    if (holder) {
      item.parent = holder;
      holder.node.children.push(ownWindow && item.node.role !== 'window' ? { role: 'window', rect: item.node.rect, children: [item.node] } : item.node);
      const scroller = holder.node.scroll ? holder : holder.scroller;
      if (scroller) item.scroller = scroller;
      // iOS does not say which way a scroll view scrolls, but shows content wider than the view.
      if (holder.node.scroll && width > holder.node.rect.width + 1) holder.node.scroll.axis = 'horizontal';
    }
    byIndex.set(raw.index, item);
    items.push(item);
  }
  return { items, foreignTexts };
}

function stateOf({ enabled, selected, checked, focused }: RawNode): UiState | undefined {
  const state: UiState = {
    ...(enabled === false ? { disabled: true } : {}),
    ...(selected === true ? { selected: true } : {}),
    ...(checked === true ? { checked: true } : {}),
    ...(focused === true ? { focused: true } : {}),
  };
  return Object.keys(state).length ? state : undefined;
}

const kindOf = (node: RawNode) => node.kind ?? 'other';

/** Neither platform names its tab bar, so this looks for a full-width group of buttons at the bottom edge. */
const findTabBar = (items: Item[], screen: Rect): Item | undefined =>
  items.find(
    ({ kind, node: { rect, children } }) =>
      kind === 'other' &&
      rect.y > screen.height * 0.75 &&
      bottom(rect) >= screen.height - 1 &&
      rect.width >= screen.width - 1 &&
      children.filter((child) => child.role === 'button').length > 1,
  );

/**
 * Android trims a box to what its parents show. One that ends exactly where its scroll view does may go on behind
 * that edge, if there is more to scroll to, and one that ends exactly at the right side of the screen may go on past
 * it. What is completely past an edge keeps its position and loses its width or height.
 */
function markClippedEdges(items: Item[], screen: Rect, bars: (Item | undefined)[]) {
  const touches = (a: number, b: number) => Math.abs(a - b) < 0.5;
  for (const item of items) {
    const { rect } = item.node;
    const clipped = new Set<Edge>();
    let sideways = false;
    for (let view = item.scroller; view; view = view.scroller) {
      const { rect: outer, scroll } = view.node;
      if (view.raw.hiddenContentAbove === true && touches(rect.y, outer.y)) clipped.add('top');
      if (view.raw.hiddenContentBelow === true && touches(bottom(rect), bottom(outer))) clipped.add('bottom');
      if (scroll!.axis !== 'horizontal') continue;
      sideways = true;
      if (touches(rect.x, outer.x)) clipped.add('left');
      if (touches(right(rect), right(outer))) clipped.add('right');
    }
    if (!sideways && (rect.width <= 0 ? rect.x >= right(screen) : endsAtTheEdge(items, item, screen, bars))) clipped.add('right');
    const above = item.parent && item.parent !== items[0] ? item.parent.node.rect : undefined;
    if (!item.scroller && rect.width > 0 && rect.height <= 0 && rect.y >= bottom(screen) && !(above && (isEmpty(above) || above.y >= bottom(screen) - 1))) clipped.add('bottom');
    if (clipped.size) item.node.clippedEdges = [...clipped];
  }
}

/**
 * Whether a trimmed box ends at the right side of the screen because the screen cut it. Bars have buttons at
 * the very edge, and so do rows of controls that share the whole width. What runs past the left side is
 * reported at 0, so it is not seen.
 */
function endsAtTheEdge(items: Item[], { node: { rect }, parent }: Item, screen: Rect, bars: (Item | undefined)[]): boolean {
  if (isEmpty(rect) || right(rect) < right(screen) - 0.5 || rect.x <= 1) return false;
  const inBar = bars.some((bar) => bar && overlap(bar.node.rect, rect) > 0);
  const fillsRow = items.some(
    (other) => other.parent === parent && isControl(other.node) && Math.abs(right(other.node.rect) - rect.x) <= 1 && overlap(other.node.rect, rect) > -1,
  );
  return !inBar && !fillsRow;
}

const CONTROLS = new Set<UiRole>(['button', 'control', 'text-field', 'password-field']);
const isControl = ({ role }: Draft) => CONTROLS.has(role);

/**
 * Marks the system sheets on iOS. It adds them to the window, after the branch of the page, in views that fill the
 * screen: the sheet is the first view in there that starts lower. One that is a bar too gets a sheet around it.
 */
function markSheets(items: Item[], screen: Rect) {
  for (const { kind, node } of items) {
    if (kind !== 'window') continue;
    const mark = (view: Draft): Draft => {
      if (view.rect.y <= screen.y + 1) view.children = view.children.map(mark);
      else if (view.role === 'group') view.role = 'sheet';
      else if (view.role === 'tab-bar' || view.role === 'header') return { role: 'sheet', rect: view.rect, children: [view] };
      return view;
    };
    node.children = node.children.map((child, i) => (i ? mark(child) : child));
  }
}

/**
 * iOS lists what starts in the top-left corner of a plain view before the view, though it is drawn on it. In a UI tree
 * what is on top comes last. Elsewhere, what comes before is behind it.
 */
function drawCornersLast(siblings: Draft[]) {
  for (const view of siblings.filter(({ role, scroll }) => (role === 'group' || role === 'sheet') && !scroll)) {
    const at = siblings.indexOf(view);
    const onCorner = siblings.slice(0, at).filter((other) => (isContent(other) || (wrapsContent(other) && isSmaller(other.rect, view.rect))) && isInCorner(other.rect, view.rect));
    if (!onCorner.length) continue;
    const rest = siblings.filter((node) => !onCorner.includes(node));
    rest.splice(rest.indexOf(view) + 1, 0, ...onCorner);
    siblings.splice(0, siblings.length, ...rest);
  }
}

const isContent = (node: Draft) => node.role === 'text' || node.role === 'image' || isControl(node);
/** Whether a view only fits closely around one text, image or control. */
const wrapsContent = ({ role, scroll, rect, children: [child, ...others] }: Draft): boolean =>
  role === 'group' && !scroll && child !== undefined && !others.length && (isContent(child) || wrapsContent(child)) &&
  Math.abs(child.rect.x - rect.x) <= 1 && Math.abs(child.rect.y - rect.y) <= 1 && Math.abs(right(child.rect) - right(rect)) <= 1 && Math.abs(bottom(child.rect) - bottom(rect)) <= 1;
const isSmaller = (inner: Rect, view: Rect) => inner.width < view.width - 1 || inner.height < view.height - 1;
const isInCorner = (inner: Rect, view: Rect) =>
  Math.abs(inner.x - view.x) <= 1 && Math.abs(inner.y - view.y) <= 1 && right(inner) <= right(view) + 1 && bottom(inner) <= bottom(view) + 1;

const isKeyboard = (node: RawNode) =>
  ['keyboard', 'key'].includes(kindOf(node)) || ['inputView', 'SystemInputAssistantView'].includes(node.identifier ?? '');

/**
 * The branch of the tree that is the keyboard, for each `Keyboard` node in it.
 * iOS draws the globe and microphone keys beside the letters, in an `Other`
 * next to the one that holds the `Keyboard`, and slides them over the tab bar.
 * They are Buttons, not Keys, and what they say depends on the phone's
 * language, so they are found by where they are: inside the lowest part of the
 * tree that holds the `Keyboard` and nothing but the lower part of the screen.
 */
function keyboardParts(nodes: RawNode[], screen: Rect): Set<number> {
  const byIndex = new Map(nodes.map((node) => [node.index, node]));
  const roots = new Set<number>();
  // Where the keyboard may be: below the top quarter of the screen, never across all of it as an app's window is.
  const zone = (rect: Rect) =>
    rect.y >= screen.y + screen.height / 4 && bottom(rect) <= bottom(screen) + 1 && rect.x >= screen.x - 1 && right(rect) <= right(screen) + 1;
  const descendants = (of: RawNode) =>
    nodes.filter((node) => {
      for (let e = byIndex.get(node.parentIndex ?? -1); e; e = byIndex.get(e.parentIndex ?? -1)) if (e === of) return true;
      return false;
    });
  for (const keyboard of nodes.filter((node) => kindOf(node) === 'keyboard')) {
    let top = keyboard;
    for (let up = byIndex.get(keyboard.parentIndex ?? -1); up && up !== nodes[0] && up.rect && zone(up.rect); up = byIndex.get(up.parentIndex ?? -1)) {
      // Never take a branch with the app's own fields or content outside the keyboard's area, however it is boxed.
      const strays = descendants(up).some(
        (node) => (FIELDS.has(kindOf(node)) || node.focused === true || ((kindOf(node) === 'text' || kindOf(node) === 'button') && node.label)) && node.rect && !isEmpty(node.rect) && !zone(node.rect),
      );
      if (strays) break;
      top = up;
    }
    if (top !== keyboard) roots.add(top.index);
  }
  return roots;
}

/**
 * How far iOS 26+ draws the keyboard's rounded top above its frame, when there is no suggestion strip. Measured in the
 * screenshots of 64 captures on two iPhones: always 16 pt, plus one for its edge. With a strip, the frame is right.
 */
const KEYBOARD_TOP = 17;

/** The keyboard's frame leaves out what is above the keys, which covers content too: the suggestion strip, or its rounded top. */
function withTop(frame: Rect, nodes: RawNode[]): Rect {
  const strip = nodes.find((node) => node.identifier === 'SystemInputAssistantView')?.rect;
  const y = strip && strip.height > 0 ? Math.min(strip.y, frame.y) : frame.y - KEYBOARD_TOP;
  return { x: frame.x, y, width: frame.width, height: bottom(frame) - y };
}
