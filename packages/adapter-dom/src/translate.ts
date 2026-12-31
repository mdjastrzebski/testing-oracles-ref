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
      rect: at === 0 ? screen : item.kind === 'text' ? page.shown[textAt]! : page.boxOf(at),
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
    const scroll = item.kind === 'element' ? scrollOf(item, at === 0 ? { rect: screen, hasOverlay: page.hasOverlay } : undefined) : undefined;
    const stuck: Draft[] = [];
    // What stays in place in this one comes after it.
    const [fixedAt, stuckAt] = [fixed.length, view?.stuck.length];
    const inner = scroll ? { rect: at === 0 ? screen : page.shown[at]!, stuck } : view;
    const parts = page.partsOf(at);
    const children = parts.flatMap((part) => arrangeOne(part, inner));
    // What is in an element that can't be seen can still show, as with `visibility`.
    if (page.hidden[at]) return [...children, ...stuck];
    const role = item.kind === 'text' ? 'text' : roleOf(page, at);
    const { position } = item.kind === 'element' ? item.style : { position: 'static' };
    // A bar is more than its text, and so is an element with an icon or a field in the line.
    const isText = parts.length === 1 && page.items[parts[0]!]!.kind === 'text' && page.partsOf(parts[0]!).every((part) => page.elementAt(part).lines);
    const only = isText && children.length === 1 && role === 'group' && !scroll && !page.isBar(page.elementAt(at)) ? children[0]! : undefined;
    const draft: Draft = only ? { ...only, at, text: only.at } : { at, role, ...(scroll ? { scroll } : {}), children };
    if (position === 'fixed') fixed.splice(fixedAt, 0, draft, ...stuck);
    else if (position === 'sticky' && view && isWithin(page.shown[at]!, view.rect)) view.stuck.splice(stuckAt!, 0, draft, ...stuck);
    else return [draft, ...stuck];
    return [];
  };
  return [...arrangeOne(0), ...fixed];
}

/**
 * Where an element scrolls, if it does. A page scrolls down, so what makes it wider than the screen is past the side.
 * Under what covers all of it, it is a scroll area also when it can't scroll now, as that is no part of its layout.
 */
function scrollOf(element: RawElement, page?: { rect: Rect; hasOverlay: boolean }): UiScrollArea | undefined {
  const { scroll, style } = element;
  if (!scroll) return undefined;
  const view = page?.rect ?? innerBox(element, 'padding');
  const [across, down] = [isScrolled(style.overflowX), isScrolled(style.overflowY)];
  const [wide, high] = [scroll.width > view.width + 1, scroll.height > view.height + 1];
  if (page ? !page.hasOverlay && (!down || !high) : !across && !down) return undefined;
  return {
    axis: page || (down && (high || !wide || !across)) ? 'vertical' : 'horizontal',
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
  // What is in the line is said in the text already, except by a box.
  const parts = page.partsOf(at).filter((part) => item.kind === 'element' || !page.elementAt(part).lines);
  const own = item.kind === 'text' && !page.hidden[at] ? item.text : '';
  return [own, ...parts.map((part) => readText(page, part))].filter(Boolean).join(' ');
};

/** What an item says: a text its own, and a control or an image also what it is called. */
function textOf(page: Page, { at, text, role }: Draft): string | undefined {
  if (role === 'text') return (page.items[text ?? at] as RawText).text;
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
  const item = page.items[at]!;
  // What is in a field is its own. The text of a hint is not: that has a colour of its own.
  const inside = item.kind === 'text' || item.value !== undefined ? [at] : CONTROLS.has(role) ? page.textsIn(at) : [];
  /** What all of its text has, or nothing when it differs. */
  const shared = <T>(of: (one: number) => T): T | undefined => (new Set(inside.map(of)).size === 1 ? of(inside[0]!) : undefined);
  const color = shared((one) => (page.isBlended(one) ? undefined : solid(page.styleOf(one).color)));
  const fontSize = shared((one) => page.styleOf(one).fontSize);
  const fontWeight = shared((one) => page.styleOf(one).fontWeight);
  const style = {
    ...(color ? { color } : {}),
    ...(backgroundColor ? { backgroundColor } : {}),
    ...(fontSize ? { fontSize } : {}),
    ...(item.kind === 'text' ? { lineHeight: item.lines[0]!.height } : {}),
    ...(fontWeight ? { fontWeight } : {}),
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
