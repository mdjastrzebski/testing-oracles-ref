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
export function pageOf({ items, darkCanvas }: RawPage) {
  const elementAt = (at: number) => items[at] as RawElement;
  const parts = new Map<number, number[]>();
  items.forEach(({ parent }, at) => parent !== undefined && parts.set(parent, [...(parts.get(parent) ?? []), at]));
  const partsOf = (at: number) => parts.get(at) ?? [];
  /** Whether an item is in another one, or is that one. */
  const isIn = (inner: number | undefined, outer: number): boolean => inner !== undefined && (inner === outer || isIn(items[inner]!.parent, outer));
  /** Whether something around an item, or itself, changes the colours of what is in it. */
  const isBlended = (at: number | undefined): boolean => at !== undefined && ((items[at]!.kind === 'element' && elementAt(at).style.blended) || isBlended(items[at]!.parent));

  /** Where an item can be seen when all is scrolled to it: without what the boxes around it cut off. */
  const shown = items.map((item) =>
    item.cutBy.reduce((rect, box) => common(rect, windowOf(elementAt(box), rect, item.kind === 'text')), item.kind === 'text' ? areaOf(item) : item.rect),
  );

  /** Whether nobody can see an item: it is not drawn, or only a pixel of it is left, as with a text for screen readers. */
  const isHidden = (item: RawItem, at: number): boolean => {
    const whole = item.kind === 'text' ? areaOf(item) : item.rect;
    const { width, height } = shown[at]!;
    if ((width <= 1 && whole.width > 1) || (height <= 1 && whole.height > 1)) return true;
    return item.kind === 'element' && (!item.drawn || (isCut(item.style.overflowX) && whole.width <= 1 && whole.height <= 1));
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

  /** The points of an item where the browser says that it is there, with what is above and below it. Rounded corners are not. */
  const pointsOf = (at: number) => {
    const element = elementOf(at);
    return (items[at]!.hits ?? []).flatMap(({ x, y, on }) => {
      const place = on.indexOf(element);
      return place < 0 ? [] : [{ x, y, above: on.slice(0, place), below: on.slice(place) }];
    });
  };

  /**
   * The items that lie on an item, or nothing when the browser does not say. Not its own content, nor what it is in.
   * Of an overlay and what is in it, only the overlay counts.
   */
  function coveringOf(at: number): number[] | undefined {
    const points = pointsOf(at);
    if (!points.length || hasUnseen(at)) return undefined;
    const covering = new Set<number>();
    for (const { x, y, above } of points) {
      for (const other of above) {
        if (hidden[other] || isIn(other, at) || isIn(at, other)) continue;
        const text = textAt(other, x, y);
        // Something that is no element, such as a ::before, answers for the one it belongs to.
        if (!text && !contains(elementAt(other).rect, x, y)) return undefined;
        if (text || fills(other)) covering.add(other);
      }
    }
    return [...covering].filter((one) => ![...covering].some((other) => other !== one && isIn(one, other)));
  }

  /** The one solid colour behind an item, as `#RRGGBB`, or nothing when there are more, or a picture, or one that is see-through. */
  function backgroundOf(at: number): string | undefined {
    const points = pointsOf(at);
    if (!points.length || hasUnseen(at)) return undefined;
    // Behind everything is the colour of the page, which can be set on `body` too.
    const body = items.findIndex((item) => item.kind === 'element' && item.tag === 'body');
    const colors = new Set(points.map(({ below }) => {
      const place = [...below, ...(body < 0 ? [] : [body])].find(fills);
      if (place === undefined) return darkCanvas ? undefined : '#FFFFFF';
      const { tag, style } = elementAt(place);
      return !PICTURES.has(tag) && style.backgroundImage === 'none' && !isBlended(place) ? solid(style.backgroundColor) : undefined;
    }));
    return colors.size === 1 ? [...colors][0] : undefined;
  }

  return { items, elementAt, partsOf, isIn, isBlended, shown, hidden, elementOf, styleOf, coveringOf, backgroundOf };
}

export type Page = ReturnType<typeof pageOf>;

/** A colour without its alpha, when it is not see-through. */
export const solid = (color: string) => (color.endsWith('FF') && color.length === 9 ? color.slice(0, 7) : undefined);

/** Whether a rect lies in another, give or take a rounding difference. */
export const isWithin = (inner: Rect, outer: Rect) =>
  !isEmpty(inner) && overlap(inner, outer) > 0 && inner.x >= outer.x - 1 && inner.y >= outer.y - 1 && right(inner) <= right(outer) + 1 && bottom(inner) <= bottom(outer) + 1;
