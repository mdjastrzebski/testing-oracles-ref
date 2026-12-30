import { fromAndroid, isAndroid, SIDEWAYS } from './android.ts';
import type { RawNode, RawSnapshot, Rect } from './capture/format.ts';
import type { Pixels } from './colors.ts';
import { factorOf } from './text-size.ts';
import type { Platform } from './text.ts';

export type Side = 'left' | 'right' | 'top' | 'bottom';
export const SIDES: readonly Side[] = ['left', 'right', 'top', 'bottom'];

/**
 * What a capture shows of an element, worked out once per screen so that
 * every rule judges it the same way.
 *
 * | state | means |
 * |---|---|
 * | whole | all of it is on the screen, and nothing covers it |
 * | clipped | a scroll view, its card or the screen cuts it |
 * | scrolled-away | none of it is in view |
 * | covered | a bar, the keyboard, a sheet or another element lies over it |
 * | absent | the capture does not have it (only for elements a spec looks for) |
 */
export interface Visibility {
  state: 'whole' | 'clipped' | 'scrolled-away' | 'covered' | 'absent';
  /** Which sides of its box are its real edges. A box that a platform trims to what is in view has false ones. */
  trusted: Record<Side, boolean>;
  /** What is behind a state other than whole, or an untrusted side, such as `the header` or `scroll view cart-list`. */
  cause?: string;
  /**
   * For an element that reaches past the side of the screen, where no scrolling brings it in view: how far, when the
   * box says. However little it is, as a check decides what it ignores.
   */
  offScreen?: { past?: number };
  /** The same for the bottom of the screen. */
  offBottom?: { past: number };
}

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
  /** What the capture shows of it. */
  seen: Visibility;
}

export interface Screen {
  box: Rect;
  elements: Element[];
  header?: Rect;
  tabBar?: Rect;
  keyboard?: Rect;
  platform: Platform;
  /**
   * Android reports only the visible part of each box. One that is completely
   * hidden keeps its position and loses its width or height. Only the screen
   * model reads this: rules read `Element.seen`.
   */
  trimmed: boolean;
  /** The phone's text size setting: `1.0` or `large` is the normal one. Old captures do not have it. */
  textSize?: string;
  /** What the text size multiplies sizes by, when it is known. */
  textFactor?: number;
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
      seen: WHOLE,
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

  const header = elements.find((element) => element.kind === 'navigation-bar')?.box;
  // iOS keeps empty windows of the system around, and the keyboard is one too. Only a sheet has text above the keyboard.
  const free = keyboard?.frame?.y ?? bottom(box);
  const interrupted = foreignTexts.some((text) => !isEmpty(text) && overlap(text, box) > 0 && bottom(text) <= free);
  const tabBar = findTabBar(elements, box);
  const platform: Platform = trimmed ? 'android' : 'ios';
  // Android captures from before the text size was saved were all at the normal size.
  const textFactor = factorOf(snapshot.textSize, platform) ?? (trimmed ? 1 : undefined);
  const screen: Screen = {
    box,
    elements,
    platform,
    trimmed,
    interrupted,
    scrolled,
    ...(snapshot.textSize ? { textSize: snapshot.textSize } : {}),
    ...(textFactor !== undefined ? { textFactor } : {}),
    ...(header ? { header } : {}),
    ...(tabBar ? { tabBar } : {}),
    // With a hardware keyboard, iOS keeps the one on screen below the bottom edge.
    ...(keyboard?.frame && keyboard.frame.y < bottom(box) ? { keyboard: trimmed ? keyboard.frame : withTop(keyboard.frame, nodes) } : {}),
  };
  classifyElements(screen);
  return screen;
}

/** Works out what the capture shows of each element. Run it again after changing a box. */
export function classifyElements(screen: Screen): Screen {
  for (const element of screen.elements) element.seen = classify(screen, element);
  return screen;
}

/** What a new element shows until `classifyElements` runs. */
export const WHOLE: Visibility = { state: 'whole', trusted: { left: true, right: true, top: true, bottom: true } };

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

/**
 * The sides of a box that are its real edges, with what may have cut the others. iOS reports whole boxes.
 * Android trims a box to what its parents show: one that ends exactly where its scroll view does may go on
 * behind that edge, if there is more to scroll to, and one that ends exactly at the right side of the screen
 * may go on past it.
 */
function trustedSides(screen: Screen, element: Element): { trusted: Record<Side, boolean>; cause?: string } {
  const trusted = { left: true, right: true, top: true, bottom: true };
  if (!screen.trimmed) return { trusted };
  const { box } = element;
  let cause: string | undefined;
  const untrust = (side: Side, by: string) => {
    trusted[side] = false;
    cause ??= by;
  };
  const touches = (a: number, b: number) => Math.abs(a - b) < 0.5;
  for (let view = element.scroller; view; view = view.scroller) {
    const by = scrollViewName(view);
    if (view.hides?.above && touches(box.y, view.box.y)) untrust('top', by);
    if (view.hides?.below && touches(bottom(box), bottom(view.box))) untrust('bottom', by);
    if (view.sideways && touches(box.x, view.box.x)) untrust('left', by);
    if (view.sideways && touches(right(box), right(view.box))) untrust('right', by);
  }
  if (!scrollsSideways(element) && endsAtTheEdge(screen, element)) untrust('right', 'the screen');
  return cause ? { trusted, cause } : { trusted };
}

/**
 * Whether a trimmed box ends at the right side of the screen because the screen cut it. Bars have buttons at
 * the very edge, and so do rows of controls that share the whole width. What runs past the left side is
 * reported at 0, so it is not seen.
 */
function endsAtTheEdge(screen: Screen, element: Element): boolean {
  const { box } = element;
  if (isEmpty(box) || right(box) < right(screen.box) - 0.5 || box.x <= 1) return false;
  const inBar = [screen.header, screen.tabBar].some((bar) => bar && overlap(bar, box) > 0);
  const fillsRow = screen.elements.some(
    (other) => other.parent === element.parent && isControl(other) && Math.abs(right(other.box) - box.x) <= 1 && overlap(other.box, box) > -1,
  );
  return !inBar && !fillsRow;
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

/**
 * How far iOS 26+ draws the keyboard's rounded top above its frame, when there is no suggestion strip. Measured in the
 * screenshots of 64 captures on two iPhones: always 16 pt, plus one for its edge. With a strip, the frame is right.
 */
const KEYBOARD_TOP = 17;

/** The keyboard's frame leaves out what is above the keys, which covers content too: the suggestion strip, or its rounded top. */
function withTop(frame: Rect, nodes: RawNode[]): Rect {
  const strip = nodes.find((node) => node.identifier === 'SystemInputAssistantView')?.rect;
  const y = strip && strip.height > 0 ? Math.min(strip.y, frame.y) : frame.y - KEYBOARD_TOP;
  return { ...frame, y, height: bottom(frame) - y };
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
  return screen.elements.slice(screen.elements.indexOf(element) + 1).filter((other) => isContentIn(element.box, other));
}

/**
 * What is drawn on an element and comes before it: iOS lists what starts in the top-left corner of a plain view
 * before the view. Elsewhere, what comes before is behind it.
 */
export function drawnOnCorner(screen: Screen, element: Element): Element[] {
  if (screen.platform !== 'ios') return [];
  const { box } = element;
  return screen.elements
    .slice(0, screen.elements.indexOf(element))
    .filter((other) => isContentIn(box, other) && Math.abs(other.box.x - box.x) <= 1 && Math.abs(other.box.y - box.y) <= 1);
}

/** Whether an element is a text, control or image inside a box. */
function isContentIn(box: Rect, element: Element): boolean {
  const inner = element.box;
  return (
    (isText(element) || isControl(element) || element.kind === 'image') &&
    inner.x >= box.x - 1 && inner.y >= box.y - 1 && right(inner) <= right(box) + 1 && bottom(inner) <= bottom(box) + 1
  );
}

/** The view with a test id, such as a card, that an element starts in and goes on past the side of. */
function cardItSticksOutOf(screen: Screen, element: Element): Element | undefined {
  const { box } = element;
  return screen.elements.slice(0, screen.elements.indexOf(element)).find(
    ({ id, kind, box: card, scroller }) =>
      id && kind !== 'scroll-area' && scroller === element.scroller &&
      box.y >= card.y - 1 && bottom(box) <= bottom(card) + 1 &&
      box.x >= card.x - 1 && box.x < right(card) && right(box) > right(card) + 1,
  );
}

/** Boxes that only touch an edge can cross it by less than a thousandth of a point. */
export const ROUNDING = 0.01;

/** What the capture shows of an element. See `Visibility`. */
function classify(screen: Screen, element: Element): Visibility {
  const { box } = element;
  const { trusted, cause: trimmedBy } = trustedSides(screen, element);
  const offScreen = pastTheSide(screen, element);
  const offBottom = pastTheBottom(screen, element);
  const as = (state: Visibility['state'], cause?: string): Visibility => ({ state, trusted, ...(cause ? { cause } : {}), ...(offScreen ? { offScreen } : {}), ...(offBottom ? { offBottom } : {}) });
  const within = (outer: Rect) =>
    box.x >= outer.x - 1 && box.y >= outer.y - 1 && right(box) <= right(outer) + 1 && bottom(box) <= bottom(outer) + 1;

  // A trimmed box past the right side keeps its position and loses its width. One past the bottom loses its height.
  if ((offScreen || offBottom) && isEmpty(box)) {
    if (offScreen) trusted.left = trusted.right = false;
    if (offBottom) trusted.top = trusted.bottom = false;
    return as('clipped', 'the screen');
  }
  if (isEmpty(box)) return as('scrolled-away', element.scroller ? scrollViewName(element.scroller) : 'the screen');
  for (let view = element.scroller; view; view = view.scroller) {
    if (!within(view.box)) return as(overlap(box, view.box) > 0 ? 'clipped' : 'scrolled-away', scrollViewName(view));
  }
  if (!within(screen.box)) return as(overlap(box, screen.box) > 0 ? 'clipped' : 'scrolled-away', 'the screen');
  if (trimmedBy) return as('clipped', trimmedBy);
  if (screen.interrupted) return as('covered', 'a system sheet');
  // What is behind the card would be read as a colour of the text. On Android the box ends at the side of the screen, so it looks in view.
  const card = cardItSticksOutOf(screen, element);
  if (card) return as('clipped', `its card ${nameOf(card)}`);

  // Behind a modal sheet is another page, with a header of its own. The one on top comes last.
  const headers = screen.elements.filter(({ kind }) => kind === 'navigation-bar');
  const header = headerOf(screen, element);
  if (headers.length > 1 && header !== headers.at(-1)!.box) return as('covered', 'another page');

  // A header's box starts below the status bar, but content that scrolls behind the header goes on behind that too.
  const upToHeader = header && { ...header, y: screen.box.y, height: bottom(header) - screen.box.y };
  const bars: [string, Rect | undefined][] = [['the keyboard', screen.keyboard], ...(element.scroller ? [['the header', upToHeader], ['the tab bar', screen.tabBar]] as [string, Rect | undefined][] : [])];
  // Boxes that only touch can overlap by less than a thousandth of a point.
  const bar = bars.find(([, rect]) => rect && overlap(box, rect) > 0.1);
  if (bar) return as('covered', bar[0]);
  // Anything drawn later over a part of it, such as a sticky bar.
  const later = screen.elements.slice(screen.elements.indexOf(element) + 1);
  const covering = later.find(
    (other) => other.scroller !== element.scroller && !isAncestor(element, other) && !isAncestor(other, element) && (other.id || isControl(other)) && other.kind !== 'scroll-area' && other.box.height < screen.box.height / 2 && overlap(box, other.box) > 0,
  );
  return covering ? as('covered', nameOf(covering)) : as('whole');
}

/**
 * Whether an element reaches past the left or right side of the screen, and how far when its box says. Content
 * that scrolls sideways may. A trimmed box shows it by having no width past the right side, or by ending
 * exactly there; then only the first says how far.
 */
function pastTheSide(screen: Screen, element: Element): Visibility['offScreen'] {
  if (scrollsSideways(element)) return undefined;
  const { box } = element;
  const edge = right(screen.box);
  if (screen.trimmed) {
    if (box.width <= 0) return box.x >= edge ? { past: box.x - edge } : undefined;
    return endsAtTheEdge(screen, element) ? {} : undefined;
  }
  if (isEmpty(box)) return undefined;
  const past = Math.max(screen.box.x - box.x, right(box) - edge);
  return past > ROUNDING ? { past } : undefined;
}

/** How far down a page can start, as a part of the height: below the status bar. Lower than that, it may be a sheet. */
const PAGE_TOP = 0.1;

/**
 * Whether an element that does not scroll reaches past the bottom of the screen. Not in a sheet that is partly open, as
 * there is more to drag up. One that is completely below may wait there to slide in, so it only counts in a page that
 * goes on past the bottom too. A trimmed box that ends at the bottom edge may just as well be a bar, so there only what
 * is completely below counts, unless its parent is too.
 */
function pastTheBottom(screen: Screen, element: Element): Visibility['offBottom'] {
  const { box, parent, scroller } = element;
  const edge = bottom(screen.box);
  if (scroller || (parent && isEmpty(parent.box))) return undefined;
  if (screen.trimmed) return box.width > 0 && box.height <= 0 && box.y >= edge && !(parent && parent.box.y >= edge - 1) ? { past: box.y - edge } : undefined;
  const past = bottom(box) - edge;
  if (isEmpty(box) || past <= ROUNDING || inPartlyOpenSheet(screen, element)) return undefined;

  const holders = holdersOf(screen, element).filter((holder) => bottom(holder.box) > edge + 1);
  if (holders.some((holder) => !startsAsPage(screen, holder) && holder.box.height >= screen.box.height / 4)) return undefined;
  // What closes a system sheet when tapped starts far above the screen, so it is no page.
  const inPage = holders.some((holder) => startsAsPage(screen, holder) && holder.box.y >= screen.box.y - 1 && bottom(box) <= bottom(holder.box) + 1);
  return box.y < edge - 1 || inPage ? { past } : undefined;
}

/** Whether a view starts where a page does: at the top of the screen, or right below its header. */
function startsAsPage(screen: Screen, view: Element): boolean {
  const header = headerOf(screen, view);
  return view.box.y < screen.box.y + screen.box.height * PAGE_TOP || (header !== undefined && Math.abs(view.box.y - bottom(header)) <= 1);
}

/**
 * Whether an element is in a system sheet that is not open all the way. Such a sheet ends at the bottom of the screen or
 * just above it, while its content goes on below. iOS adds it to the window, after the branch of the page.
 */
function inPartlyOpenSheet(screen: Screen, element: Element): boolean {
  let sheet: Element | undefined;
  for (let e = element.parent; e?.parent; e = e.parent) {
    if (e.box.y > screen.box.y + 1) sheet = e;
    const { parent } = e;
    if (parent.kind === 'window') return sheet !== undefined && !startsAsPage(screen, sheet) && screen.elements.find((other) => other.parent === parent) !== e;
  }
  return false;
}

/** The views an element is drawn in: its parents, and plain views around it, as iOS lists what is in those next to them. */
function holdersOf(screen: Screen, element: Element): Element[] {
  const { box } = element;
  return screen.elements.filter(
    (other) =>
      isAncestor(other, element) ||
      (other !== element && other.kind === 'other' && other.parent && isAncestor(other.parent, element) &&
        box.x >= other.box.x - 1 && box.y >= other.box.y - 1 && right(box) <= right(other.box) + 1 && bottom(box) <= bottom(other.box) + 1),
  );
}

const scrollViewName = (view: Element) => (view.id ? `scroll view ${view.id}` : 'a scroll view');

/** A sentence part for reports: why a rule could not judge this element. */
export function whyNot({ state, cause }: Visibility): string {
  const by = cause ? ` by ${cause}` : '';
  switch (state) {
    case 'whole':
      return cause ? `partly cut${by}` : 'in view';
    case 'clipped':
      return `cut${by}`;
    case 'scrolled-away':
      return `scrolled away${cause && cause !== 'the screen' ? ` in ${cause}` : ''}`;
    case 'covered':
      return `covered${by}`;
    case 'absent':
      return 'not on the screen';
  }
}

/** The sides a rule needs, as a phrase, when some of them are not real edges; otherwise nothing. */
export function untrusted(element: Element, sides: readonly Side[]): string | undefined {
  const missing = sides.filter((side) => !element.seen.trusted[side]);
  return missing.length ? `its ${missing.join(' and ')} ${missing.length === 1 ? 'edge is' : 'edges are'} cut${element.seen.cause ? ` by ${element.seen.cause}` : ''}` : undefined;
}

/** A name for reports: the test id, or what the element is and says. */
export const nameOf = (element: Element) => element.id ?? `${element.kind} "${element.label.slice(0, 40)}"`;
