/// <reference lib="dom" />
/// <reference lib="dom.iterable" />
import type { Rect } from '@layout-oracle/core';

import type { RawElement, RawItem, RawPage, RawStyle, RawText, Sides } from './format.ts';

/**
 * Reads what a page shows. It runs in the browser, so it can use nothing from
 * outside this function. It changes nothing on the page.
 */
export function readPage(): RawPage {
  /** What is in these is not read. */
  const LEAVES = new Set(['input', 'textarea', 'select', 'img', 'svg', 'video', 'audio', 'canvas', 'iframe', 'object', 'embed']);
  const NO_VALUE = new Set(['password', 'checkbox', 'radio', 'range', 'color', 'file', 'image', 'hidden']);
  const html = document.documentElement;
  const { clientWidth, clientHeight } = (document.compatMode === 'BackCompat' && document.body) || html;
  const viewport = { width: clientWidth, height: clientHeight };
  const items: RawItem[] = [];
  /** The element of each item. For a text, the one it is in. */
  const elements: Element[] = [];
  const placeOf = new Map<Element, number>();

  const toRect = ({ x, y, width, height }: Rect): Rect => ({ x, y, width, height });
  const around = (rects: Rect[]): Rect => {
    const [x, y] = [Math.min(...rects.map((rect) => rect.x)), Math.min(...rects.map((rect) => rect.y))];
    return { x, y, width: Math.max(...rects.map((rect) => rect.x + rect.width)) - x, height: Math.max(...rects.map((rect) => rect.y + rect.height)) - y };
  };
  const common = (a: Rect, b: Rect): Rect => {
    const [x, y] = [Math.max(a.x, b.x), Math.max(a.y, b.y)];
    return { x, y, width: Math.min(a.x + a.width, b.x + b.width) - x, height: Math.min(a.y + a.height, b.y + b.height) - y };
  };

  // Computed colours can be in any notation, such as oklch(). A canvas that is not on the page turns them into sRGB.
  const canvas = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })!;
  const colors = new Map<string, string>();
  const toHex = (css: string) => {
    if (!colors.has(css)) {
      canvas.clearRect(0, 0, 1, 1);
      canvas.fillStyle = css;
      canvas.fillRect(0, 0, 1, 1);
      colors.set(css, `#${[...canvas.getImageData(0, 0, 1, 1).data].map((channel) => channel.toString(16).padStart(2, '0')).join('').toUpperCase()}`);
    }
    return colors.get(css)!;
  };

  /**
   * How much larger a transform or a zoom draws what is in an element. Nothing when it is not the same both ways, or
   * when it is turned.
   */
  const scales = new Map<Element, number | undefined>();
  const scaleOf = (element: Element): number | undefined => {
    if (!scales.has(element)) {
      const { transform, scale, rotate, display } = getComputedStyle(element);
      const { a, b, c, d } = new DOMMatrix(transform === 'none' || display === 'inline' ? '' : transform);
      const [x = 1, y = x] = scale === 'none' ? [] : scale.split(' ').map(Number);
      const own = Math.abs(a * x - d * y) < 0.001 && Math.abs(b) + Math.abs(c) < 0.001 && a * x > 0 && rotate === 'none' ? a * x : undefined;
      const around = element.parentElement ? scaleOf(element.parentElement) : 1;
      scales.set(element, own === undefined || around === undefined ? undefined : own * around);
    }
    return scales.get(element);
  };
  const enlarged = (element: Element) => {
    const scale = scaleOf(element);
    return scale === undefined ? undefined : scale * (element.currentCSSZoom ?? 1);
  };

  /** The overflow that an element has in effect. The viewport takes that of `html`, or else of `body`, which then has none of its own. */
  const overflowOf = (element: Element): [x: string, y: string] => {
    const own = getComputedStyle(element);
    // It does nothing for an element that runs on in lines.
    if (own.display === 'inline') return ['visible', 'visible'];
    const root = getComputedStyle(html);
    const fromBody = root.overflowX === 'visible' && root.overflowY === 'visible' && document.body;
    if (element === document.body && fromBody) return ['visible', 'visible'];
    const { overflowX, overflowY } = element === html && fromBody ? getComputedStyle(fromBody) : own;
    return element === html ? [overflowX, overflowY].map((value) => (value === 'visible' ? 'auto' : value)) as [string, string] : [overflowX, overflowY];
  };
  const isDrawn = (element: Element) => element.checkVisibility({ visibilityProperty: true, opacityProperty: true });

  /** Whether the text right in an element shows. With `display: contents` it has no box itself, and its text does. */
  const showsText = (element: Element): boolean => (getComputedStyle(element).display === 'contents' && element.parentElement ? showsText(element.parentElement) : isDrawn(element));

  /** Whether an element is what a `fixed` one in it is placed in, in place of the viewport. */
  const holdsFixed = ({ transform, translate, scale, rotate, perspective, filter, backdropFilter, contain, willChange }: CSSStyleDeclaration) =>
    [transform, translate, scale, rotate, perspective, filter, backdropFilter].some((value) => value !== 'none') ||
    /paint|layout|strict|content/.test(contain) || /transform|translate|scale|rotate|perspective|filter|contain/.test(willChange);

  /** The boxes that cut what is in an element, from that element outward. What is positioned passes those that it is not placed in. */
  const cutsFrom = (element: Element | null, position: string): number[] => {
    const cuts: number[] = [];
    for (let box = element, held = position; box && box !== html; box = box.parentElement) {
      const own = getComputedStyle(box);
      if ((held === 'fixed' || (held === 'absolute' && own.position === 'static')) && !holdsFixed(own)) continue;
      held = own.position;
      const overflow = overflowOf(box);
      if (overflow.some((value) => value === 'hidden' || value === 'clip')) cuts.push(placeOf.get(box)!);
      if (overflow.some((value) => value === 'auto' || value === 'scroll')) break;
    }
    return cuts;
  };

  const add = (item: RawItem, element: Element) => {
    elements.push(element);
    return items.push(item) - 1;
  };

  function readElement(element: Element, parent?: number) {
    const tag = element.localName;
    const css = getComputedStyle(element);
    const [overflowX, overflowY] = overflowOf(element);
    const size = enlarged(element);
    const px = (value: string) => (Number.parseFloat(value) || 0) * (size ?? 1);
    const sides = (of: 'padding' | 'border'): Sides =>
      (['top', 'right', 'bottom', 'left'] as const).map((side) => px(css.getPropertyValue(of === 'border' ? `border-${side}-width` : `padding-${side}`))) as Sides;
    const is = (attribute: string) => element.getAttribute(`aria-${attribute}`) === 'true';
    const type = element instanceof HTMLInputElement ? element.type : undefined;
    const value =
      element instanceof HTMLSelectElement ? element.selectedOptions[0]?.text
      : element instanceof HTMLTextAreaElement || (element instanceof HTMLInputElement && !NO_VALUE.has(element.type)) ? element.value
      : undefined;
    const [testId, role, ariaLabel, alt, placeholder] = ['data-testid', 'role', 'aria-label', 'alt', 'placeholder'].map((name) => element.getAttribute(name)?.trim());
    const style: RawStyle = {
      position: css.position, overflowX, overflowY, textOverflow: css.textOverflow, pointerEvents: element.closest('[inert]') ? 'none' : css.pointerEvents,
      // That is the one the letters are filled with, and the same as `color` unless a page sets it.
      color: toHex(css.getPropertyValue('-webkit-text-fill-color')), backgroundColor: toHex(css.backgroundColor), backgroundImage: css.backgroundImage,
      fontSize: size === undefined ? 0 : px(css.fontSize), fontWeight: Number(css.fontWeight),
      opacity: Number(css.opacity), filter: css.filter, blendMode: css.mixBlendMode,
    };
    const { scrollLeft, scrollTop, scrollWidth, scrollHeight, clientWidth } = element === html ? (document.scrollingElement ?? html) : element;
    // From right to left, the browser counts from the right end. The page takes its direction from `body`.
    const { direction } = getComputedStyle(element === html ? (document.body ?? html) : element);
    const [left, top, width, height] = [direction === 'rtl' ? scrollLeft + scrollWidth - clientWidth : scrollLeft, scrollTop, scrollWidth, scrollHeight].map((value) => value * (size ?? 1)) as [number, number, number, number];
    const pseudo = ['::before', '::after'].some((name) => {
      const { content, position, display, backgroundColor, backgroundImage } = getComputedStyle(element, name);
      return content !== 'none' && content !== 'normal' && display !== 'none' && (position === 'absolute' || position === 'fixed') && (backgroundImage !== 'none' || !toHex(backgroundColor).endsWith('00'));
    });
    const item: RawElement = {
      kind: 'element',
      tag,
      ...(parent === undefined ? {} : { parent }),
      ...(testId ? { testId } : {}),
      ...(role ? { role } : {}),
      ...(type ? { type } : {}),
      ...(ariaLabel ? { ariaLabel } : {}),
      ...(alt ? { alt } : {}),
      ...(value ? { value } : {}),
      ...(placeholder ? { placeholder } : {}),
      drawn: isDrawn(element),
      rect: toRect(element.getBoundingClientRect()),
      ...(runsOn(element) ? { lines: [...element.getClientRects()].map(toRect) } : {}),
      border: sides('border'),
      padding: sides('padding'),
      ...(overflowX !== 'visible' || overflowY !== 'visible' ? { scroll: { left, top, width, height } } : {}),
      ...(element.matches(':disabled') || is('disabled') ? { disabled: true } : {}),
      ...(is('selected') || is('pressed') || !['false', ''].includes(element.getAttribute('aria-current') ?? '') ? { selected: true } : {}),
      ...((element instanceof HTMLInputElement && element.checked) || is('checked') ? { checked: true } : {}),
      ...(element === document.activeElement && element !== document.body ? { focused: true } : {}),
      ...(pseudo ? { pseudo } : {}),
      style,
      cutBy: cutsFrom(element.parentElement, css.position),
    };
    const place = add(item, element);
    placeOf.set(element, place);
    if (!LEAVES.has(tag)) readContent(element, place);
  }

  const isText = (node: Node): node is Text => node instanceof Text;
  const isElement = (node: Node): node is Element => node instanceof Element && getComputedStyle(node).display !== 'none';
  /** Whether an element only adds to the lines of text that it is in. */
  const runsOn = (element: Element): boolean => getComputedStyle(element).display === 'inline' && !LEAVES.has(element.localName) && contentOf(element).every(isInline);
  /** Whether a node is in the lines of a text, also as a box of its own there, such as an icon. */
  const isInline = (node: Text | Element): boolean => isText(node) || runsOn(node) || (getComputedStyle(node).display.startsWith('inline') && (getComputedStyle(node).display !== 'inline' || LEAVES.has(node.localName)));
  const contentOf = (element: Element) => [...element.childNodes].filter((node) => isText(node) || isElement(node)) as (Text | Element)[];

  /** Reads what is in an element: each run of inline content that has text of its own as one text, and every other element by itself. */
  function readContent(element: Element, place: number) {
    let run: (Text | Element)[] = [];
    const endRun = () => {
      const hasText = showsText(element) && run.some((node) => isText(node) && node.data.trim());
      const parent = (hasText && readText(element, run, place)) || place;
      for (const node of run) if (!isText(node)) readElement(node, parent);
      run = [];
    };
    for (const node of contentOf(element)) {
      if (isInline(node)) run.push(node);
      else {
        endRun();
        readElement(node as Element, place);
      }
    }
    endRun();
  }

  /** Adds the text of some inline nodes, and gives its place. Nothing when no letter of it has a box. */
  function readText(element: Element, run: (Text | Element)[], parent: number): number | undefined {
    const lines: Rect[] = [];
    let text = '';
    const read = (node: Text | Element) => {
      if (node instanceof HTMLBRElement) text += ' ';
      else if (!isText(node)) {
        if (runsOn(node)) contentOf(node).forEach(read);
      } else if (showsText(node.parentElement!)) {
        text += node.data;
        const range = document.createRange();
        range.selectNodeContents(node);
        const lineHeight = Number.parseFloat(getComputedStyle(node.parentElement!).lineHeight) * (enlarged(node.parentElement!) ?? Number.NaN);
        for (const { x, y, width, height } of range.getClientRects()) {
          if (!width) continue;
          // The browser gives the box of the letters. They are in the middle of their line.
          const high = lineHeight || height;
          const box = { x, y: y + (height - high) / 2, width, height: high };
          const at = lines.findIndex((line) => common(line, { ...box, x: line.x, width: line.width }).height > Math.min(line.height, high) / 2);
          if (at < 0) lines.push(box);
          else lines[at] = around([lines[at]!, box]);
        }
      }
    };
    run.forEach(read);
    if (!lines.length) return undefined;
    const item: RawText = { kind: 'text', parent, text: text.replace(/\s+/g, ' ').trim(), lines, cutBy: cutsFrom(element, 'static') };
    return add(item, element);
  }

  /** The part of an item that the boxes around it leave. Scrolling does not count. */
  const shownOf = (item: RawItem): Rect =>
    item.cutBy.reduce((shown, place) => {
      const { rect, border: [top, right, bottom, left], style } = items[place] as RawElement;
      const inner = { x: rect.x + left, y: rect.y + top, width: rect.width - left - right, height: rect.height - top - bottom };
      const cuts = (value: string) => value === 'hidden' || value === 'clip';
      return common(shown, { ...shown, ...(cuts(style.overflowX) ? { x: inner.x, width: inner.width } : {}), ...(cuts(style.overflowY) ? { y: inner.y, height: inner.height } : {}) });
    }, item.kind === 'text' ? around(item.lines) : item.rect);

  readElement(html);
  const shown = items.map(shownOf);
  const isIn = (inner: number | undefined, outer: number): boolean => inner !== undefined && (inner === outer || isIn(items[inner]!.parent, outer));

  items.forEach((item, at) => {
    const area = shown[at]!;
    const { x, y, width, height } = area;
    if (width < 1 || height < 1 || x < -0.5 || y < -0.5 || x + width > viewport.width + 0.5 || y + height > viewport.height + 0.5) return;
    if (item.kind === 'element' && !item.drawn) return;
    const [inX, inY] = [Math.min(2, width / 4), Math.min(2, height / 4)];
    const points = [[x + width / 2, y + height / 2], ...[x + inX, x + width - inX].flatMap((left) => [y + inY, y + height - inY].map((top) => [left, top]))] as [number, number][];
    // A small thing can lie between those.
    shown.forEach((other, place) => {
      const both = common(area, other);
      if (both.width > 0.5 && both.height > 0.5 && !isIn(place, at) && !isIn(at, place)) points.push([both.x + both.width / 2, both.y + both.height / 2]);
    });
    const known = new Set<string>();
    item.hits = points.filter(([left, top]) => !known.has(`${left} ${top}`) && known.add(`${left} ${top}`)).map(([left, top]) => ({
      x: left,
      y: top,
      on: [...new Set(document.elementsFromPoint(left, top).flatMap((hit) => {
        let element: Element | null = hit;
        while (element && !placeOf.has(element)) element = element.parentElement;
        const on = element ? [placeOf.get(element)!] : [];
        // The browser passes over the row and the group that a cell is drawn on.
        if (element?.matches('td, th')) for (let up = element.parentElement; up?.matches('tr, thead, tbody, tfoot'); up = up.parentElement) on.push(placeOf.get(up)!);
        return on;
      }))],
    }));
  });

  const { colorScheme } = getComputedStyle(html);
  const schemes = colorScheme === 'normal' ? (document.querySelector<HTMLMetaElement>('meta[name="color-scheme" i]')?.content ?? '') : colorScheme;
  const dark = schemes.includes('dark') && (!schemes.includes('light') || matchMedia('(prefers-color-scheme: dark)').matches);
  const modal = document.querySelector('dialog:modal') !== null;
  return { viewport, ...(dark ? { darkCanvas: true } : {}), ...(modal ? { modal } : {}), items };
}
