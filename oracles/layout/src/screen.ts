import { fromAndroid, isAndroid, SIDEWAYS } from './android.ts';
import type { RawNode, RawSnapshot, Rect } from './capture/format.ts';
import type { Pixels } from './colors.ts';

/** One element of the app. Its box is the whole element, also off-screen or scrolled away, unless the screen is `trimmed`. */
export interface Element {
  id?: string;
  kind: string;
  label: string;
  box: Rect;
  focused: boolean;
  disabled: boolean;
  selected: boolean;
  checked: boolean;
  parent?: Element;
  /** The scroll view it scrolls in. Elements of different layers may overlap: content scrolls under bars. */
  scroller?: Element;
  /** For a scroll view: whether its content runs sideways. */
  sideways?: boolean;
  /** For a scroll view on a trimmed screen: whether content is scrolled away past its top or bottom. */
  hides?: { above: boolean; below: boolean };
  /** On a trimmed screen: the sides that a scroll view may have cut, so their size says nothing. */
  cut?: { width: boolean; height: boolean };
}

export interface Screen {
  box: Rect;
  elements: Element[];
  header?: Rect;
  tabBar?: Rect;
  keyboard?: Rect;
  /**
   * Android reports only the visible part of each box. One that is completely
   * hidden keeps its position and loses its width or height.
   */
  trimmed: boolean;
  /** The phone's text size setting: `1.0` or `large` is the normal one. Old captures do not have it. */
  textSize?: string;
  /** Whether a system sheet or alert was on top, which dims and covers the app. */
  interrupted: boolean;
  /** Whether the test scrolled since the focused field got the focus or text. Old captures do not say. */
  scrolled: boolean;
  /** The screenshot, if the capture has one. */
  pixels?: Pixels;
}

const CONTROLS = new Set(['button', 'link', 'switch', 'slider', 'text-field', 'securetextfield', 'search-field', 'text-view', 'radiobutton', 'checkbox']);

export const isControl = (element: Element) => CONTROLS.has(element.kind);
export const isText = (element: Element) => element.kind === 'text';

/** A capture with the same units and kinds on both platforms, and the app itself as the first node. */
export const normalize = (snapshot: RawSnapshot) => (isAndroid(snapshot) ? fromAndroid(snapshot) : snapshot);

/**
 * Reads agent-device's nodes into elements. This file knows how iOS and
 * agent-device report a screen; android.ts knows what Android does differently.
 */
export function toScreen(snapshot: RawSnapshot, scrolled = false): Screen {
  const trimmed = isAndroid(snapshot);
  const { nodes, keyboard } = normalize(snapshot);
  const root = nodes[0];
  if (!root?.rect) throw new Error('the capture has no application node with a box');
  const box = root.rect;
  const byIndex = new Map<number, Element>();
  const elements: Element[] = [];
  const skipped = new Set<number>();
  const foreignTexts: Rect[] = [];
  const keyboardRoots = keyboardParts(nodes, box);
  const inKeyboard = new Set<number>();

  for (const node of nodes) {
    // The keyboard's own parts are no sheet: their texts say nothing about the app being covered.
    if (keyboardRoots.has(node.index) || (node.parentIndex !== undefined && inKeyboard.has(node.parentIndex))) {
      inKeyboard.add(node.index);
      skipped.add(node.index);
      continue;
    }
    const parent = node.parentIndex === undefined ? undefined : byIndex.get(node.parentIndex);
    // System sheets, and on some phones the keyboard, are applications of their own inside the app's tree.
    const foreign = node !== root && (kindOf(node) === 'application' || isKeyboard(node));
    // React Native reports each text twice, as the view and as the text in it.
    const repeated = kindOf(node) === 'text' && parent?.kind === 'text';
    if (foreign || repeated || (node.parentIndex !== undefined && skipped.has(node.parentIndex))) {
      skipped.add(node.index);
      if (!repeated && kindOf(node) === 'text' && node.label && node.rect) foreignTexts.push(node.rect);
      continue;
    }
    const element: Element = {
      ...(node.identifier ? { id: node.identifier } : {}),
      kind: kindOf(node) === SIDEWAYS ? 'scroll-area' : kindOf(node),
      label: node.label ?? '',
      box: node.rect ?? { x: 0, y: 0, width: 0, height: 0 },
      focused: node.focused === true,
      disabled: node.enabled === false,
      selected: node.selected === true,
      checked: node.checked === true,
      ...(parent ? { parent } : {}),
      ...(kindOf(node) === SIDEWAYS ? { sideways: true } : {}),
      ...(trimmed ? { hides: { above: node.hiddenContentAbove === true, below: node.hiddenContentBelow === true } } : {}),
    };
    const scroller = parent?.kind === 'scroll-area' ? parent : parent?.scroller;
    if (scroller) element.scroller = scroller;
    byIndex.set(node.index, element);
    elements.push(element);
  }

  for (const element of elements) {
    // iOS does not say which way a scroll view scrolls, but shows content wider than the view.
    const view = element.parent;
    if (view?.kind === 'scroll-area' && element.box.width > view.box.width + 1) view.sideways = true;
  }
  if (trimmed) for (const element of elements) element.cut = cutOf(element);

  const header = elements.find((element) => element.kind === 'navigation-bar')?.box;
  // iOS keeps empty windows of the system around, and the keyboard is one too. Only a sheet has text above the keyboard.
  const free = keyboard?.frame?.y ?? bottom(box);
  const interrupted = foreignTexts.some((text) => !isEmpty(text) && overlap(text, box) > 0 && bottom(text) <= free);
  const tabBar = findTabBar(elements, box);
  return {
    box,
    elements,
    trimmed,
    interrupted,
    scrolled,
    ...(snapshot.textSize ? { textSize: snapshot.textSize } : {}),
    ...(header ? { header } : {}),
    ...(tabBar ? { tabBar } : {}),
    // With a hardware keyboard, iOS keeps the one on screen below the bottom edge.
    ...(keyboard?.frame && keyboard.frame.y < bottom(box) ? { keyboard: withSuggestions(keyboard.frame, nodes) } : {}),
  };
}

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

/** An element that ends exactly where its scroll view does may go on behind that edge, if there is more to scroll to. */
function cutOf({ box, scroller }: Element): { width: boolean; height: boolean } {
  const cut = { width: false, height: false };
  const touches = (a: number, b: number) => Math.abs(a - b) < 0.5;
  for (let view = scroller; view; view = view.scroller) {
    if (view.hides?.above && touches(box.y, view.box.y)) cut.height = true;
    if (view.hides?.below && touches(bottom(box), bottom(view.box))) cut.height = true;
    if (view.sideways && (touches(box.x, view.box.x) || touches(right(box), right(view.box)))) cut.width = true;
  }
  return cut;
}

export function scrollsSideways(element: Element): boolean {
  for (let view = element.scroller; view; view = view.scroller) if (view.sideways) return true;
  return false;
}

const isKeyboard = (node: RawNode) =>
  ['keyboard', 'key'].includes(kindOf(node)) || ['inputView', 'SystemInputAssistantView'].includes(node.identifier ?? '');

const kindOf = (node: RawNode) => node.kind ?? 'other';

const FIELDS = new Set(['text-field', 'securetextfield', 'search-field', 'text-view']);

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

/** iOS does not name its tab bar, so this looks for a full-width group of buttons at the bottom edge. */
function findTabBar(elements: Element[], screen: Rect): Rect | undefined {
  return elements.find(
    (element) =>
      element.kind === 'other' &&
      element.box.y > screen.height * 0.75 &&
      bottom(element.box) >= screen.height - 1 &&
      element.box.width >= screen.width - 1 &&
      elements.filter((child) => child.parent === element && child.kind === 'button').length > 1,
  )?.box;
}

/** The keyboard's frame leaves out the suggestion strip above the keys, which covers content too. */
function withSuggestions(frame: Rect, nodes: RawNode[]): Rect {
  const strip = nodes.find((node) => node.identifier === 'SystemInputAssistantView')?.rect;
  if (!strip || strip.height === 0 || strip.y >= frame.y) return frame;
  return { ...frame, y: strip.y, height: bottom(frame) - strip.y };
}

export const right = (box: Rect) => box.x + box.width;
export const bottom = (box: Rect) => box.y + box.height;
export const isEmpty = (box: Rect) => box.width <= 0 || box.height <= 0;

/** How far two boxes reach into each other, on the axis where they do so least. Negative when apart. */
export function overlap(a: Rect, b: Rect): number {
  return Math.min(
    Math.min(right(a), right(b)) - Math.max(a.x, b.x),
    Math.min(bottom(a), bottom(b)) - Math.max(a.y, b.y),
  );
}

export function isAncestor(ancestor: Element, element: Element): boolean {
  for (let e = element.parent; e; e = e.parent) if (e === ancestor) return true;
  return false;
}

/** The navigation bar an element is in, if any. */
export function barOf(element: Element): Element | undefined {
  for (let e = element.parent; e; e = e.parent) if (e.kind === 'navigation-bar') return e;
  return undefined;
}

/**
 * The header of the screen that an element is on. Under a modal sheet, the
 * page behind it is in the capture too, with a header of its own; the right
 * one is the one that shares the closest parent.
 */
export function headerOf(screen: Screen, element: Element): Rect | undefined {
  const headers = screen.elements.filter(({ kind }) => kind === 'navigation-bar');
  for (let e = element.parent; e; e = e.parent) {
    const own = headers.find((header) => isAncestor(e, header));
    if (own) return own.box;
  }
  return undefined;
}

export function isDisabled(element: Element): boolean {
  for (let e: Element | undefined = element; e; e = e.parent) if (e.disabled) return true;
  return false;
}

/**
 * What is drawn on an element: texts, controls and images inside its box that
 * come later. They need not be its children, as iOS lists those of a plain view
 * next to it.
 */
export function drawnOn(screen: Screen, element: Element): Element[] {
  const { box } = element;
  return screen.elements.slice(screen.elements.indexOf(element) + 1).filter(
    (other) =>
      (isText(other) || isControl(other) || other.kind === 'image') &&
      other.box.x >= box.x - 1 && other.box.y >= box.y - 1 && right(other.box) <= right(box) + 1 && bottom(other.box) <= bottom(box) + 1,
  );
}

/** Whether an element starts in a view with a test id, such as a card, and goes on past its side. */
function sticksOut(screen: Screen, element: Element): boolean {
  const { box } = element;
  return screen.elements.slice(0, screen.elements.indexOf(element)).some(
    ({ id, kind, box: card, scroller }) =>
      id && kind !== 'scroll-area' && scroller === element.scroller &&
      box.y >= card.y - 1 && bottom(box) <= bottom(card) + 1 &&
      box.x >= card.x - 1 && box.x < right(card) && right(box) > right(card) + 1,
  );
}

/** Why a screenshot does not show all of an element, or nothing when it does. */
export function whyNotSeen(screen: Screen, element: Element): string | undefined {
  const { box } = element;
  const within = (outer: Rect) =>
    box.x >= outer.x - 1 && box.y >= outer.y - 1 && right(box) <= right(outer) + 1 && bottom(box) <= bottom(outer) + 1;
  if (isEmpty(box) || !within(screen.box)) return 'it is off-screen';
  if (screen.interrupted) return 'a system sheet was on the screen';
  for (let view = element.scroller; view; view = view.scroller) if (!within(view.box)) return 'it is scrolled away';
  if (element.cut?.height || element.cut?.width) return 'it may be partly scrolled away';
  // What is behind the card would be read as a colour of the text. On Android the box ends at the side of the screen, so it looks in view.
  if (sticksOut(screen, element)) return 'it sticks out of its card';

  // Behind a modal sheet is another page, with a header of its own. The one on top comes last.
  const headers = screen.elements.filter(({ kind }) => kind === 'navigation-bar');
  const top = headers.at(-1);
  if (headers.length > 1 && headerOf(screen, element) !== top!.box) return 'another page covers it';

  // A header's box starts below the status bar, but content that scrolls behind the header goes on behind that too.
  const header = headerOf(screen, element);
  const upToHeader = header && { ...header, y: screen.box.y, height: bottom(header) - screen.box.y };
  const bars = [screen.keyboard, ...(element.scroller ? [upToHeader, screen.tabBar] : [])];
  // Boxes that only touch can overlap by less than a thousandth of a point.
  if (bars.some((bar) => bar && overlap(box, bar) > 0.1)) return 'a bar or the keyboard covers it';
  // Anything drawn later over a part of it, such as a sticky bar.
  const later = screen.elements.slice(screen.elements.indexOf(element) + 1);
  const covering = later.some(
    (other) => other.scroller !== element.scroller && !isAncestor(element, other) && !isAncestor(other, element) && (other.id || isControl(other)) && other.kind !== 'scroll-area' && other.box.height < screen.box.height / 2 && overlap(box, other.box) > 0,
  );
  return covering ? 'something covers it' : undefined;
}

/** A name for reports: the test id, or what the element is and says. */
export const nameOf = (element: Element) => element.id ?? `${element.kind} "${element.label.slice(0, 40)}"`;
