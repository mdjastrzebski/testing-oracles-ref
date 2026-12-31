import { bottom, isEmpty, overlap, right, type DrawOrder, type Edge, type Platform, type Rect, type UiNode, type UiRole, type UiStyle, type UiTextMetrics, type UiTree } from '../ui-tree/index.ts';

import type { Pixels } from './colors.ts';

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
  /** Which sides of its box are its real edges. A source that only gives the part in view has false ones. */
  trusted: Record<Edge, boolean>;
  /** What is behind a state other than whole, or an untrusted side, such as `the header` or `scroll view cart-list`. */
  cause?: string;
  /**
   * For an element that reaches past the side of the screen, where no scrolling brings it in view: how far, when the
   * box says. However little it is, as a check decides what it ignores.
   */
  offScreen?: { past?: number };
  /** The same for the bottom of the screen. */
  offBottom?: { past?: number };
}

/** One element of a UI tree, linked to those around it. Its box is the whole element, also off-screen or scrolled away, except at its `clippedEdges`. */
export interface Element {
  id?: string;
  role: UiRole;
  label: string;
  box: Rect;
  focused: boolean;
  disabled: boolean;
  selected: boolean;
  checked: boolean;
  parent?: Element;
  /** The scroll view it scrolls in. Elements of different layers may overlap: content scrolls under bars. */
  scroller?: Element;
  /** For a scroll view: whether its content runs sideways, and where all of it is, if the source says. */
  scrolls?: { sideways: boolean; content?: Rect };
  /** The sides of the box that the source says are not real edges. */
  clippedEdges?: readonly Edge[];
  /** The names of what the source says lies on top, or none when nothing does. Without it, `classify` works it out from the boxes. */
  coveredBy?: readonly string[];
  /** Its exact colours and font, as far as the source knows them. */
  style?: UiStyle;
  /** The room that its text needs and has, when the source measured it. */
  textMetrics?: UiTextMetrics;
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
  drawOrder?: DrawOrder;
  /** What the text size multiplies sizes by, when it is known. */
  textScale?: number;
  /** Whether the test scrolled since the focused field got the focus or text, when it is known. */
  scrolled?: boolean;
  /** The screenshot, if the capture has one. */
  pixels?: Pixels;
}

const CONTROLS = new Set<UiRole>(['button', 'control', 'text-field', 'password-field']);

export const isControl = (element: Element) => CONTROLS.has(element.role);
export const isText = (element: Element) => element.role === 'text';

/** Links the nodes of a UI tree into a screen, in their order, and works out what it shows of each. */
export function toScreen({ platform, drawOrder, root, keyboard, textScale }: UiTree, scrolled?: boolean): Screen {
  const elements: Element[] = [];
  const add = (node: UiNode, parent?: Element) => {
    const { role, testId, text = '', rect, state = {}, scroll, clippedEdges, coveredBy, style, textMetrics, children = [] } = node;
    const scroller = parent?.scrolls ? parent : parent?.scroller;
    const element: Element = {
      ...(testId ? { id: testId } : {}),
      role,
      label: text,
      // A box of its own, as rules tell elements apart by it, and a tree written by hand can use one rect twice.
      box: { ...rect },
      focused: state.focused === true,
      disabled: state.disabled === true,
      selected: state.selected === true,
      checked: state.checked === true,
      ...(parent ? { parent } : {}),
      ...(scroller ? { scroller } : {}),
      ...(scroll ? { scrolls: { sideways: scroll.axis === 'horizontal', ...(scroll.content ? { content: scroll.content } : {}) } } : {}),
      ...(clippedEdges ? { clippedEdges } : {}),
      ...(coveredBy ? { coveredBy } : {}),
      ...(style ? { style } : {}),
      ...(textMetrics ? { textMetrics } : {}),
      seen: WHOLE,
    };
    elements.push(element);
    // A window lies over the page and belongs to no part of it, so it does not have the page's header either.
    for (const child of children) add(child, child.role === 'window' ? undefined : element);
  };
  add(root);
  const header = elements.find(({ role }) => role === 'header')?.box;
  const tabBar = elements.find(({ role }) => role === 'tab-bar')?.box;
  return classifyElements({
    box: root.rect,
    elements,
    platform,
    ...(drawOrder ? { drawOrder } : {}),
    ...(scrolled !== undefined ? { scrolled } : {}),
    ...(textScale !== undefined ? { textScale } : {}),
    ...(header ? { header } : {}),
    ...(tabBar ? { tabBar } : {}),
    ...(keyboard ? { keyboard } : {}),
  });
}

/** Works out what the capture shows of each element. Run it again after changing a box. */
export function classifyElements(screen: Screen): Screen {
  for (const element of screen.elements) element.seen = classify(screen, element);
  return screen;
}

/** What a new element shows until `classifyElements` runs. */
export const WHOLE: Visibility = { state: 'whole', trusted: { left: true, right: true, top: true, bottom: true } };

/** The sides of a box that are its real edges, with what cut the others: the scroll view that ends right there, or else the screen. */
function trustedSides({ box, clippedEdges = [], scroller }: Element): { trusted: Record<Edge, boolean>; cause?: string } {
  const trusted = { left: true, right: true, top: true, bottom: true };
  if (!clippedEdges.length) return { trusted };
  for (const side of clippedEdges) trusted[side] = false;
  const touches = (a: number, b: number) => Math.abs(a - b) < 0.5;
  for (let view = scroller; view; view = view.scroller) {
    const ends: Record<Edge, boolean> = {
      top: touches(box.y, view.box.y),
      bottom: touches(bottom(box), bottom(view.box)),
      left: view.scrolls!.sideways && touches(box.x, view.box.x),
      right: view.scrolls!.sideways && touches(right(box), right(view.box)),
    };
    if (clippedEdges.some((side) => ends[side])) return { trusted, cause: scrollViewName(view) };
  }
  return { trusted, cause: 'the screen' };
}

export function scrollsSideways(element: Element): boolean {
  for (let view = element.scroller; view; view = view.scroller) if (view.scrolls!.sideways) return true;
  return false;
}

export function isAncestor(ancestor: Element, element: Element): boolean {
  for (let e = element.parent; e; e = e.parent) if (e === ancestor) return true;
  return false;
}

/** The navigation bar an element is in, if any. */
export function barOf(element: Element): Element | undefined {
  for (let e = element.parent; e; e = e.parent) if (e.role === 'header') return e;
  return undefined;
}

/**
 * The header of the screen that an element is on. Under a modal sheet, the
 * page behind it is in the capture too, with a header of its own; the right
 * one is the one that shares the closest parent.
 */
export function headerOf(screen: Screen, element: Element): Rect | undefined {
  const headers = screen.elements.filter(({ role }) => role === 'header');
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
 * What is drawn on an element and comes before it: a source whose order is not exact can list what starts in the
 * top-left corner of a view before the view. Elsewhere, what comes before is behind it.
 */
export function drawnOnCorner(screen: Screen, element: Element): Element[] {
  if (screen.drawOrder !== 'approximate') return [];
  const { box } = element;
  return screen.elements
    .slice(0, screen.elements.indexOf(element))
    .filter((other) => isContentIn(box, other) && Math.abs(other.box.x - box.x) <= 1 && Math.abs(other.box.y - box.y) <= 1);
}

/** Whether an element is a text, control or image inside a box. */
function isContentIn(box: Rect, element: Element): boolean {
  const inner = element.box;
  return (
    (isText(element) || isControl(element) || element.role === 'image') &&
    inner.x >= box.x - 1 && inner.y >= box.y - 1 && right(inner) <= right(box) + 1 && bottom(inner) <= bottom(box) + 1
  );
}

/**
 * The view with a test id in the same window, such as a card, that an element starts in and goes on past the side of.
 * A source that knows what covers what also knows what is in what, so there only a view around the element is its card,
 * and not one that it lies over.
 */
function cardItSticksOutOf(screen: Screen, element: Element): Element | undefined {
  const { box } = element;
  const window = windowOf(element);
  const around = (view: Element) => windowOf(view) === window && (!element.coveredBy || isAncestor(view, element));
  return screen.elements.slice(0, screen.elements.indexOf(element)).filter(around).find(
    ({ id, scrolls, box: card, scroller }) =>
      id && !scrolls && scroller === element.scroller &&
      box.y >= card.y - 1 && bottom(box) <= bottom(card) + 1 &&
      box.x >= card.x - 1 && box.x < right(card) && right(box) > right(card) + 1,
  );
}

/** Boxes that only touch an edge can cross it by less than a thousandth of a point. */
export const ROUNDING = 0.01;

/** What the capture shows of an element. See `Visibility`. */
function classify(screen: Screen, element: Element): Visibility {
  const { box } = element;
  const { trusted, cause: cutBy } = trustedSides(element);
  const offScreen = pastTheSide(screen, element);
  const offBottom = pastTheBottom(screen, element);
  const as = (state: Visibility['state'], cause?: string): Visibility => ({ state, trusted, ...(cause ? { cause } : {}), ...(offScreen ? { offScreen } : {}), ...(offBottom ? { offBottom } : {}) });
  const within = (outer: Rect) =>
    box.x >= outer.x - 1 && box.y >= outer.y - 1 && right(box) <= right(outer) + 1 && bottom(box) <= bottom(outer) + 1;

  // One that is completely past the right side can keep its position and lose its width. One past the bottom loses its height.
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
  if (cutBy) return as('clipped', cutBy);
  const { coveredBy } = element;
  if (coveredBy?.length) return as('covered', coveredBy.join(', '));
  // What is behind the card would be read as a colour of the text. On Android the box ends at the side of the screen, so it looks in view.
  const card = cardItSticksOutOf(screen, element);
  if (card) return as('clipped', `its card ${nameOf(card)}`);

  // From here on, it is worked out from the boxes and their order, for a source that does not know.
  if (coveredBy) return as('whole');

  // Behind a modal sheet is another page, with a header of its own. The one on top comes last. A window is
  // over the page, so the page's headers say nothing about it, and its own only about what it lies on.
  const window = windowOf(element);
  const headers = screen.elements.filter((other) => {
    if (other.role !== 'header') return false;
    const own = windowOf(other);
    return own === window || (screen.elements.indexOf(own) > screen.elements.indexOf(window) && overlap(box, own.box) > 0);
  });
  const header = headerOf(screen, element);
  if (headers.length > 1 && header !== headers.at(-1)!.box) return as('covered', 'another page');

  // A header's box starts below the status bar, but content that scrolls behind the header goes on behind that too.
  const upToHeader = header && { ...header, y: screen.box.y, height: bottom(header) - screen.box.y };
  const bars: [string, Rect | undefined][] = [['the keyboard', screen.keyboard], ...(element.scroller ? [['the header', upToHeader], ['the tab bar', tabBarOf(screen, element)]] as [string, Rect | undefined][] : [])];
  // Boxes that only touch can overlap by less than a thousandth of a point.
  const bar = bars.find(([, rect]) => rect && overlap(box, rect) > 0.1);
  if (bar) return as('covered', bar[0]);
  // Anything drawn later over a part of it, such as a sticky bar.
  const later = screen.elements.slice(screen.elements.indexOf(element) + 1);
  const covering = later.find(
    (other) => other.scroller !== element.scroller && !isAncestor(element, other) && !isAncestor(other, element) && (other.id || isControl(other)) && !other.scrolls && other.box.height < screen.box.height / 2 && overlap(box, other.box) > 0,
  );
  return covering ? as('covered', nameOf(covering)) : as('whole');
}

/**
 * Whether an element reaches past the left or right side of the screen, and how far when its box says. Content
 * that scrolls sideways may. When the source cut the box there, only one with no width says how far.
 */
function pastTheSide(screen: Screen, element: Element): Visibility['offScreen'] {
  if (scrollsSideways(element)) return undefined;
  const { box, clippedEdges } = element;
  const edge = right(screen.box);
  if (clippedEdges?.includes('right')) return box.width <= 0 ? { past: box.x - edge } : {};
  if (clippedEdges?.includes('left')) return box.width <= 0 ? { past: screen.box.x - box.x } : {};
  if (isEmpty(box) || inWindow(element)) return undefined;
  const past = Math.max(screen.box.x - box.x, right(box) - edge);
  return past > ROUNDING ? { past } : undefined;
}

/** How far down a page can start, as a part of the height: below the status bar. Lower than that, it may be a sheet. */
const PAGE_TOP = 0.1;

/**
 * Whether an element that does not scroll reaches past the bottom of the screen. Not in a sheet that is partly open, as
 * there is more to drag up. One that is completely below may wait there to slide in, so it only counts in a page that
 * goes on past the bottom too. When the source cut the box right there, only one with no height says how far.
 */
function pastTheBottom(screen: Screen, element: Element): Visibility['offBottom'] {
  const { box, clippedEdges, parent, scroller } = element;
  const edge = bottom(screen.box);
  if (scroller || (parent && isEmpty(parent.box))) return undefined;
  if (clippedEdges?.includes('bottom') && box.height <= 0) return { past: box.y - edge };
  if (isEmpty(box) || inPartlyOpenSheet(screen, element)) return undefined;
  const past = bottom(box) - edge;
  if (clippedEdges?.includes('bottom')) return past >= -1 ? {} : undefined;
  if (past <= ROUNDING || inWindow(element)) return undefined;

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
 * just above it, while its content goes on below.
 */
function inPartlyOpenSheet(screen: Screen, element: Element): boolean {
  for (let e = element.parent; e; e = e.parent) if (e.role === 'sheet') return !startsAsPage(screen, e);
  return false;
}

/** Whether an element is in another window than the page. That one can be on a part of the phone that the page does not reach. */
function inWindow(element: Element): boolean {
  return windowOf(element).role === 'window';
}

/**
 * The window that an element is in, or the root for the page. What compares elements by their boxes has to ask for it:
 * a window lies over the page, so what is in it is no bar, header or card of the page, and the other way round.
 */
export function windowOf(element: Element): Element {
  let top = element;
  while (top.parent) top = top.parent;
  return top;
}

/** The tab bar of the window that an element is in. That of the page is behind a dialog, and says nothing about it. */
export function tabBarOf(screen: Screen, element: Element): Rect | undefined {
  const window = windowOf(element);
  return screen.elements.find((other) => other.role === 'tab-bar' && windowOf(other) === window)?.box;
}

/** Whether the source says that nothing lies on an element. It only knows that of one in view. */
export const isClear = ({ coveredBy, seen }: Element) => coveredBy?.length === 0 && seen.state === 'whole';

/** Whether an element is only a view around others. */
const isPlain = ({ role, scrolls }: Element) => !scrolls && (role === 'group' || role === 'sheet' || role === 'tab-bar');

/** The views an element is drawn in: its parents, and plain views around it, as iOS lists what is in those next to them. */
function holdersOf(screen: Screen, element: Element): Element[] {
  const { box } = element;
  return screen.elements.filter(
    (other) =>
      isAncestor(other, element) ||
      (other !== element && isPlain(other) && other.parent && isAncestor(other.parent, element) &&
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
export function untrusted(element: Element, sides: readonly Edge[]): string | undefined {
  const missing = sides.filter((side) => !element.seen.trusted[side]);
  return missing.length ? `its ${missing.join(' and ')} ${missing.length === 1 ? 'edge is' : 'edges are'} cut${element.seen.cause ? ` by ${element.seen.cause}` : ''}` : undefined;
}

/** A name for reports: the test id, or what the element is and says. */
export const nameOf = (element: Element) => element.id ?? `${element.role} "${element.label.slice(0, 40)}"`;
