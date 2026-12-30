import { bottom, right, UI_TREE_VERSION, type Rect, type UiAdapter, type UiNode, type UiRecord, type UiRole, type UiScrollArea, type UiState, type UiStyle, type UiTextMetrics, type UiTree } from '@layout-oracle/core';

import { readCaptures, SOURCE, type CaptureRecord, type RawElement, type RawPage, type RawText } from './capture/format.ts';
import { areaOf, common, innerBox, isCut, isScrolled, isWithin, pageOf, solid, windowOf, type Page } from './page.ts';

/** Reads the captures of a run of web pages, with a gap for each one that shows no page at rest. A page has no name of an app to compare. */
export const domAdapter: UiAdapter = {
  source: SOURCE,
  translateRun: (run) => readCaptures(run).map(translateRecord),
};

function translateRecord(record: CaptureRecord): UiRecord {
  const { attemptId, step, before } = record;
  const at = { version: UI_TREE_VERSION, attemptId, step, before } as const;
  if ('error' in record) return { ...at, gap: record.error };
  if (!record.settled) return { ...at, gap: 'the page never came to rest' };
  return { ...at, tree: toTree(record.page), ...(record.screenshot ? { screenshot: record.screenshot } : {}) };
}

/** What each `role` of the web is in a UI tree. The others are groups. */
const ROLE_OF: Record<string, UiRole> = {
  button: 'button',
  link: 'control', switch: 'control', slider: 'control', checkbox: 'control', radio: 'control', spinbutton: 'control',
  menuitem: 'control', menuitemcheckbox: 'control', menuitemradio: 'control', option: 'control', tab: 'control',
  textbox: 'text-field', searchbox: 'text-field', combobox: 'text-field',
  img: 'image', image: 'image',
  banner: 'header',
};

const TAGS: Record<string, UiRole> = {
  button: 'button', summary: 'button', select: 'control', textarea: 'text-field',
  img: 'image', svg: 'image', video: 'image', canvas: 'image',
};

const INPUTS: Record<string, UiRole> = {
  button: 'button', submit: 'button', reset: 'button', image: 'button',
  checkbox: 'control', radio: 'control', range: 'control', color: 'control', file: 'control',
  password: 'password-field',
};

const CONTROLS = new Set<UiRole>(['button', 'control', 'text-field', 'password-field']);

/** A `header` in one of these is that of a part of the page. */
const SECTIONS = new Set(['article', 'aside', 'main', 'nav', 'section']);

/** What an element is: its `role` says so, or else its tag. */
function roleOf(page: Page, at: number): UiRole {
  const { tag, role, type = 'text', parent } = page.elementAt(at);
  if (role) return Object.hasOwn(ROLE_OF, role) ? ROLE_OF[role]! : 'group';
  if (tag === 'input') return INPUTS[type] ?? 'text-field';
  if (tag === 'a') return 'control';
  if (tag === 'header') return isInSection(page, parent) ? 'group' : 'header';
  return TAGS[tag] ?? 'group';
}

const isInSection = (page: Page, at: number | undefined): boolean =>
  at !== undefined && ((page.items[at]!.kind === 'element' && SECTIONS.has(page.elementAt(at).tag)) || isInSection(page, page.items[at]!.parent));

/** An item with its place in the tree. */
interface Draft {
  at: number;
  /** The text that this element is, when there is nothing else in it. */
  text?: number;
  role: UiRole;
  scroll?: UiScrollArea;
  children: Draft[];
}

/** The UI tree of one captured page. */
export function toTree(raw: RawPage): UiTree {
  const page = pageOf(raw);
  const screen: Rect = { x: 0, y: 0, ...raw.viewport };
  const drafts = arrange(page, screen);
  const order: Draft[] = [];
  const list = (draft: Draft) => {
    order.push(draft);
    draft.children.forEach(list);
  };
  drafts.forEach(list);
  /** The names of some items, in the order of the tree. */
  const namesOf = (places: number[]) => [
    ...new Set(order.filter(({ at, text = at }) => places.includes(at) || places.includes(text)).map((draft) => nameOf(page, draft))),
  ];

  const finish = (draft: Draft): UiNode => {
    const { at, text: textAt = at, role, scroll, children } = draft;
    const element = page.items[at]!;
    const item = page.items[textAt]!;
    const text = textOf(page, draft);
    const state = element.kind === 'element' ? stateOf(element) : undefined;
    const covering = page.coveringOf(textAt);
    const style = styleOf(page, textAt, role);
    return {
      role,
      ...(element.kind === 'element' && element.testId ? { testId: element.testId } : {}),
      ...(text ? { text } : {}),
      // The page itself moves when it scrolls. What shows it stays.
      rect: at === 0 ? screen : item.kind === 'text' ? page.shown[textAt]! : item.rect,
      ...(covering ? { coveredBy: namesOf(covering) } : {}),
      ...(state ? { state } : {}),
      ...(scroll ? { scroll } : {}),
      ...(style ? { style } : {}),
      ...(item.kind === 'text' ? { textMetrics: measure(page, item) } : {}),
      ...(children.length ? { children: children.map(finish) } : {}),
    };
  };
  return { platform: 'web', root: { role: 'group', rect: screen, children: drafts.map(finish) } };
}

/**
 * Puts the items that people can see into a tree. What stays in place while the page scrolls is no part of what
 * scrolls: a fixed element comes after the page, and one that is `sticky` after the view it sticks to.
 */
function arrange(page: Page, screen: Rect): Draft[] {
  const fixed: Draft[] = [];
  /** `view` is what the item scrolls in, if it does, with what sticks to it. */
  const arrangeOne = (at: number, view?: { rect: Rect; stuck: Draft[] }): Draft[] => {
    const item = page.items[at]!;
    const scroll = item.kind === 'element' ? scrollOf(item, at === 0 ? screen : undefined) : undefined;
    const stuck: Draft[] = [];
    const inner = scroll ? { rect: at === 0 ? screen : page.shown[at]!, stuck } : view;
    const parts = page.partsOf(at);
    const children = parts.flatMap((part) => arrangeOne(part, inner));
    // What is in an element that can't be seen can still show, as with `visibility`.
    if (page.hidden[at]) return [...children, ...stuck];
    const role = item.kind === 'text' ? 'text' : roleOf(page, at);
    const only = parts.length === 1 && page.items[parts[0]!]!.kind === 'text' && children.length === 1 && role === 'group' && !scroll ? children[0]! : undefined;
    const draft: Draft = only ? { ...only, at, text: only.at } : { at, role, ...(scroll ? { scroll } : {}), children };
    const { position } = item.kind === 'element' ? item.style : { position: 'static' };
    if (position === 'fixed') fixed.push(draft, ...stuck);
    else if (position === 'sticky' && view && isWithin(page.shown[at]!, view.rect)) view.stuck.push(draft, ...stuck);
    else return [draft, ...stuck];
    return [];
  };
  return [...arrangeOne(0), ...fixed];
}

/** Where an element scrolls, if it does. A page scrolls down, so what makes it wider than the screen is past the side. */
function scrollOf(element: RawElement, screen?: Rect): UiScrollArea | undefined {
  const { scroll, style } = element;
  if (!scroll) return undefined;
  const view = screen ?? innerBox(element, 'padding');
  const [across, down] = [isScrolled(style.overflowX), isScrolled(style.overflowY)];
  const [wide, high] = [scroll.width > view.width + 1, scroll.height > view.height + 1];
  if (screen ? !down || !high : !across && !down) return undefined;
  return {
    axis: screen || (down && (high || !wide || !across)) ? 'vertical' : 'horizontal',
    content: { x: view.x - scroll.left, y: view.y - scroll.top, width: scroll.width, height: scroll.height },
  };
}

function stateOf({ disabled, selected, checked, focused }: RawElement): UiState | undefined {
  const state = { ...(disabled ? { disabled } : {}), ...(selected ? { selected } : {}), ...(checked ? { checked } : {}), ...(focused ? { focused } : {}) };
  return Object.keys(state).length ? state : undefined;
}

/** The text in an item, as far as people can see it. */
const readText = (page: Page, at: number): string => {
  const item = page.items[at]!;
  if (item.kind === 'text') return page.hidden[at] ? '' : item.text;
  return page.partsOf(at).map((part) => readText(page, part)).filter(Boolean).join(' ');
};

/** What an item says: a text its own, and a control or an image also what it is called. */
function textOf(page: Page, { at, text, role }: Draft): string | undefined {
  if (role === 'text') return readText(page, text ?? at);
  if (!CONTROLS.has(role) && role !== 'image') return undefined;
  const { ariaLabel, value, placeholder, alt } = page.elementAt(at);
  // A field is known by what is in it.
  if (role === 'text-field') return value ?? placeholder ?? ariaLabel;
  return ariaLabel ?? value ?? alt ?? (readText(page, at) || undefined);
}

/** The name of an item for reports: its test ID, or what it is and says. */
function nameOf(page: Page, draft: Draft): string {
  const { at, role } = draft;
  const item = page.items[at]!;
  if (item.kind === 'element' && item.testId) return item.testId;
  const text = textOf(page, draft) ?? readText(page, at);
  return text ? `${role} "${text.slice(0, 40)}"` : `${role} without a name`;
}

/** The exact style of an item. That of its text only when it has some, and its colour only when nothing changes it. */
function styleOf(page: Page, at: number, role: UiRole): UiStyle | undefined {
  const backgroundColor = page.backgroundOf(at);
  const { color, fontSize, fontWeight } = page.styleOf(at);
  const item = page.items[at]!;
  // The text of a hint has a colour of its own.
  const hasText = role === 'text' || (CONTROLS.has(role) && ((item.kind === 'element' && item.value !== undefined) || readText(page, at) !== ''));
  const textColor = hasText && !page.isBlended(at) ? solid(color) : undefined;
  const style = {
    ...(textColor ? { color: textColor } : {}),
    ...(backgroundColor ? { backgroundColor } : {}),
    ...(hasText && fontSize > 0 ? { fontSize, fontWeight } : {}),
  };
  return Object.keys(style).length ? style : undefined;
}

/** The room that a text needs, and what the nearest box that cuts it has. */
function measure(page: Page, text: RawText): UiTextMetrics {
  const area = areaOf(text);
  const required = { width: area.width, height: area.height };
  for (const place of text.cutBy) {
    const box = page.elementAt(place);
    const { overflowX, overflowY } = box.style;
    const shown = windowOf(box, area, true);
    const wide = isCut(overflowX) && (area.x < shown.x - 1 || right(area) > right(shown) + 1);
    const high = isCut(overflowY) && (area.y < shown.y - 1 || bottom(area) > bottom(shown) + 1);
    if (!wide && !high) continue;
    const { width, height } = innerBox(box, 'content');
    // The text need not start where the box does, as after an icon.
    const seen = common(area, shown);
    return { required, available: { width: wide ? Math.min(width, seen.width) : required.width, height: high ? Math.min(height, seen.height) : required.height } };
  }
  return { required, available: required };
}
