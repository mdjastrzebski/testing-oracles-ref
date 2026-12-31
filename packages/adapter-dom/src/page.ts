import { bottom, isEmpty, overlap, right, type Rect } from '@layout-oracle/core';

import type { RawElement, RawItem, RawPage, RawText } from './capture/format.ts';

/** The part that two rects share. It has no size, or a negative one, when they are apart. */
export function common(a: Rect, b: Rect): Rect {
  const [x, y] = [Math.max(a.x, b.x), Math.max(a.y, b.y)];
  return { x, y, width: Math.min(right(a), right(b)) - x, height: Math.min(bottom(a), bottom(b)) - y };
}

/** The box around a text, with all of its lines. */
export function areaOf({ lines }: RawText): Rect {
  const [x, y] = [Math.min(...lines.map((line) => line.x)), Math.min(...lines.map((line) => line.y))];
  return { x, y, width: Math.max(...lines.map(right)) - x, height: Math.max(...lines.map(bottom)) - y };
}

/** The box inside the border of an element, which is where it cuts, or the one inside its padding too. */
export function innerBox({ rect, border, padding }: RawElement, part: 'padding' | 'content'): Rect {
  const [top, end, low, start] = border.map((width, side) => width + (part === 'content' ? padding[side]! : 0)) as [number, number, number, number];
  return { x: rect.x + start, y: rect.y + top, width: rect.width - start - end, height: rect.height - top - low };
}

export const isCut = (overflow: string) => overflow === 'hidden' || overflow === 'clip';
export const isScrolled = (overflow: string) => overflow === 'auto' || overflow === 'scroll';

/** The box in which an element shows its content, on each side that it cuts. A text that ends with "…" does so before the padding. */
export function windowOf(element: RawElement, shown: Rect, text = false): Rect {
  const { style } = element;
  const across = innerBox(element, text && style.textOverflow !== 'clip' ? 'content' : 'padding');
  const down = innerBox(element, 'padding');
  return {
    ...shown,
    ...(isCut(style.overflowX) ? { x: across.x, width: across.width } : {}),
    ...(isCut(style.overflowY) ? { y: down.y, height: down.height } : {}),
  };
}

/** A captured page, with what the translation asks of its items. */
export function pageOf({ items, darkCanvas, modal, viewport }: RawPage) {
  const elementAt = (at: number) => items[at] as RawElement;
  const parts = new Map<number, number[]>();
  items.forEach(({ parent }, at) => parent !== undefined && parts.set(parent, [...(parts.get(parent) ?? []), at]));
  const partsOf = (at: number) => parts.get(at) ?? [];
  /** Whether an item is in another one, or is that one. */
  const isIn = (inner: number | undefined, outer: number): boolean => inner !== undefined && (inner === outer || isIn(items[inner]!.parent, outer));
  /** Whether something around an item, or itself, changes the colours of what is in it. */
  const isBlended = (at: number | undefined): boolean => {
    if (at === undefined) return false;
    const { opacity, filter, blendMode } = styleOf(at);
    return opacity < 1 || filter !== 'none' || blendMode !== 'normal' || isBlended(items[at]!.parent);
  };

  /** Whether an item is a phrase, or the text of one: an inline element that shares its lines with something else, such as a link in a paragraph. */
  const isPhrase = (at: number | undefined): boolean => {
    if (at === undefined || !items[at]!.lines) return false;
    const { kind, parent } = items[at]!;
    const isShared = kind === 'element' && parent !== undefined && (items[parent]!.kind === 'text' || partsOf(parent).some((other) => other !== at && items[other]!.lines));
    return isShared || isPhrase(parent);
  };
  /** The box of an item without a cut. That of a phrase is its longest line, as the box around all of them holds other words too. */
  const boxOf = (at: number): Rect => {
    const item = items[at]!;
    if (item.lines?.length && isPhrase(at)) return item.lines.reduce((longest, line) => (line.width > longest.width ? line : longest));
    return item.kind === 'text' ? areaOf(item) : item.rect;
  };

  /** Where an item can be seen when all is scrolled to it: without what the boxes around it cut off. */
  const shown = items.map((item, at) => item.cutBy.reduce((rect, box) => common(rect, windowOf(elementAt(box), rect, item.kind === 'text')), boxOf(at)));

  /**
   * Whether an item is where no scrolling gets to: completely left of the page or above it, or in a fixed element that is
   * completely outside the viewport, such as a menu that is closed. What is past the right side is a bug as often.
   */
  const isAway = (at: number): boolean => {
    const { x, y, width, height } = shown[at]!;
    const origin = items[0]!.kind === 'element' ? items[0]!.scroll : undefined;
    for (let up: number | undefined = at; up; up = items[up]!.parent) {
      const around = items[up]!;
      if (around.kind === 'text') continue;
      if (up !== at && (isScrolled(around.style.overflowX) || isScrolled(around.style.overflowY))) return isAway(up);
      if (around.style.position === 'fixed') return isOutside(shown[at]!) && isOutside(shown[up]!);
    }
    return width > 0 && height > 0 && (x + width <= -(origin?.left ?? 0) || y + height <= -(origin?.top ?? 0));
  };
  const isOutside = ({ x, y, width, height }: Rect) => width > 0 && height > 0 && (x + width <= 0 || y + height <= 0 || x >= viewport.width || y >= viewport.height);

  /** Whether nobody can see an item: it is not drawn, or only a pixel of it is left, as with a text for screen readers. */
  const isHidden = (item: RawItem, at: number): boolean => {
    const whole = boxOf(at);
    const { width, height } = shown[at]!;
    if ((width <= 1 && whole.width > 1) || (height <= 1 && whole.height > 1) || isAway(at)) return true;
    if (item.kind === 'text') return isEmpty(whole);
    return (!item.drawn || (isCut(item.style.overflowX) && whole.width <= 1 && whole.height <= 1));
  };
  const hidden = items.map(isHidden);

  /** The element that takes the taps on an item. */
  const elementOf = (at: number): number => (items[at]!.kind === 'element' ? at : elementOf(items[at]!.parent!));
  const styleOf = (at: number) => elementAt(elementOf(at)).style;

  const contains = ({ x, y, width, height }: Rect, left: number, top: number) => left >= x && left <= x + width && top >= y && top <= y + height;
  const PICTURES = new Set(['img', 'svg', 'video', 'canvas', 'iframe', 'object', 'embed']);
  /** Whether an element fills its box, however faintly. A view that only holds others does not. */
  const fills = (at: number) => {
    const { tag, style } = elementAt(at);
    return !hidden[at] && (PICTURES.has(tag) || style.backgroundImage !== 'none' || !style.backgroundColor.endsWith('00'));
  };
  const textAt = (at: number, x: number, y: number) =>
    partsOf(at).some((part) => {
      const item = items[part]!;
      return item.kind === 'text' && !hidden[part] && item.lines.some((line) => contains(line, x, y));
    });

  /** Whether something overlaps an item that the browser leaves out when it says what is at a point. */
  const hasUnseen = (at: number) =>
    items.some((other, place) => {
      if (hidden[place] || styleOf(place).pointerEvents !== 'none' || isIn(place, at)) return false;
      if (other.kind === 'element' && !fills(place)) return false;
      const both = common(shown[at]!, shown[place]!);
      return both.width > 0.5 && both.height > 0.5;
    });

  /**
   * The points of an item where the browser says that it is there, with what is above and below it. Rounded corners are
   * not. Nothing when that can't be told, as something that is no element, such as a ::before, answers for the one it
   * belongs to.
   */
  const pointsOf = (at: number) => {
    const element = elementOf(at);
    const points = (items[at]!.hits ?? []).flatMap(({ x, y, on }) => {
      const place = on.indexOf(element);
      return place < 0 ? [] : [{ x, y, above: on.slice(0, place).filter((other) => !hidden[other] && !isIn(other, at)), below: on.slice(place) }];
    });
    if (!points.length || (at !== element && elementAt(element).pseudo) || hasUnseen(at)) return undefined;
    const isOther = (other: number, x: number, y: number) =>
      elementAt(other).pseudo || (!isIn(at, other) && !textAt(other, x, y) && !contains(elementAt(other).rect, x, y));
    return points.some(({ x, y, above }) => above.some((other) => isOther(other, x, y))) ? undefined : points;
  };

  /**
   * The items that lie on an item, or nothing when the browser does not say. Not its own content, nor what it is in.
   * Of an overlay and what is in it, only the overlay counts.
   */
  function coveringOf(at: number): number[] | undefined {
    const points = pointsOf(at);
    if (!points) return undefined;
    const covering = new Set(points.flatMap(({ x, y, above }) => above.filter((other) => !isIn(at, other) && (textAt(other, x, y) || fills(other)))));
    return [...covering].filter((one) => ![...covering].some((other) => other !== one && isIn(one, other)));
  }

  /** The one solid colour behind an item, as `#RRGGBB`, or nothing when there are more, or a picture, or one that is see-through. */
  function backgroundOf(at: number): string | undefined {
    const points = pointsOf(at);
    if (!points) return undefined;
    // Behind everything is the colour of the page, which can be set on `body` too. Behind a modal dialog is its backdrop.
    const body = items.findIndex((item) => item.kind === 'element' && item.tag === 'body');
    const colors = new Set(points.map(({ below }) => {
      const place = [...below, ...(body < 0 || modal ? [] : [body])].find((one) => elementAt(one).pseudo || fills(one));
      if (place === undefined) return darkCanvas || modal ? undefined : '#FFFFFF';
      const { tag, style } = elementAt(place);
      return !elementAt(place).pseudo && !PICTURES.has(tag) && style.backgroundImage === 'none' && !isBlended(place) ? solid(style.backgroundColor) : undefined;
    }));
    return colors.size === 1 ? [...colors][0] : undefined;
  }

  /** The texts in an item that people can see, also those in it that are a part of another one. */
  const textsIn = (at: number): number[] => [...(items[at]!.kind === 'text' && !hidden[at] ? [at] : []), ...partsOf(at).flatMap(textsIn)];

  /** Whether an element is a bar that stays in place, or that lies along a side of the page. */
  const isBar = ({ rect: { x, y, width, height }, style: { position } }: RawElement) =>
    position === 'fixed' || position === 'sticky' ||
    (position === 'absolute' &&
      ((width >= viewport.width * 0.9 && height < viewport.height / 2 && (y <= 1 || y + height >= viewport.height - 1)) ||
        (height >= viewport.height * 0.9 && width < viewport.width / 2 && (x <= 1 || x + width >= viewport.width - 1))));
  /**
   * Whether the browser finds a layer on top of the page. A background that stays in place is as large, but under it.
   * What shows decides, and an empty view only where nothing else is.
   */
  const liesOnPage = (layer: number) => {
    const others = items.flatMap(({ hits = [] }) => hits).flatMap(({ x, y, on }) => {
      const place = on.indexOf(layer);
      return on.flatMap((other, at) => (place < 0 || hidden[other] || isIn(other, layer) || isIn(layer, other) ? [] : [{ isUnder: at > place, shows: fills(other) || textAt(other, x, y) }]));
    });
    const shown = others.filter(({ shows }) => shows);
    return (shown.length ? shown : others).some(({ isUnder }) => isUnder);
  };
  /** Whether something lies over all of the page and stays there when it scrolls, such as the backdrop of a dialog. */
  const hasOverlay = modal === true || items.some((item, at) =>
    item.kind === 'element' && item.style.position === 'fixed' && isWithin({ x: 0, y: 0, ...viewport }, item.rect) && (fills(at) || (!hidden[at] && item.pseudo === true)) && liesOnPage(at));

  return { items, elementAt, textsIn, boxOf, isBar, hasOverlay, partsOf, isIn, isBlended, shown, hidden, elementOf, styleOf, coveringOf, backgroundOf };
}

export type Page = ReturnType<typeof pageOf>;

/** A colour without its alpha, when it is not see-through. */
export const solid = (color: string) => (color.endsWith('FF') && color.length === 9 ? color.slice(0, 7) : undefined);

/** Whether a rect lies in another, give or take a rounding difference. */
export const isWithin = (inner: Rect, outer: Rect) =>
  !isEmpty(inner) && overlap(inner, outer) > 0 && inner.x >= outer.x - 1 && inner.y >= outer.y - 1 && right(inner) <= right(outer) + 1 && bottom(inner) <= bottom(outer) + 1;
