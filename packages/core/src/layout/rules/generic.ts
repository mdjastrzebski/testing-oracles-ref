import { bottom, isEmpty, overlap, right, type Rect } from '../../ui-tree/index.ts';

import { barOf, drawnOn, drawnOnCorner, headerOf, isAncestor, isClear, isControl, isText, nameOf, ROUNDING, tabBarOf, WHOLE, windowOf, type Element, type Screen } from '../screen.ts';
import { DEFAULTS, points, tenth, TOLERANCE, type Finding, type FindingData, type Rule } from './rule.ts';

/** Rules that hold on any screen of any app. They must not name elements of this one. */

/** WCAG 2.2's minimum. Apple's 44 pt is a design choice per control, so it belongs in a spec. */
const MIN_TARGET = 24;
/** Phones round boxes to whole pixels, so a button of 20 pt can measure 19.8. */
const PIXEL = 0.5;

const content = (screen: Screen) =>
  screen.elements.filter((element) => (isControl(element) || isText(element)) && !isEmpty(element.box));

const insideScreen: Rule = {
  name: 'off-screen',
  check: (screen, limits = DEFAULTS) => ({
    findings: screen.elements.flatMap((element): Finding[] => {
      const { box, seen } = element;
      if (!(isControl(element) || isText(element)) || !limits.enabled(element)) return [];
      const limit = limits.limit(TOLERANCE, element);
      // What is completely past an edge counts at any limit. A box that is cut shows that by having no size.
      const over = <Past extends { past?: number }>(edge: Past | undefined, size: number) =>
        edge && (isEmpty(box) || (edge.past ?? Infinity) > limit || edge.past! >= size) ? edge : undefined;
      const [side, below] = [over(seen.offScreen, box.width), over(seen.offBottom, box.height)];
      if (!side && !below) return [];
      const showing = isEmpty(box) ? {} : { ...(side && side.past === undefined ? { width: box.width } : {}), ...(below && below.past === undefined ? { height: box.height } : {}) };
      const past = [...(side?.past === undefined ? [] : [`${points(side.past)} past the side`]), ...(below?.past === undefined ? [] : [`${points(below.past)} past the bottom`])];
      const cut = [...(showing.width === undefined ? [] : ['the side']), ...(showing.height === undefined ? [] : ['the bottom'])];
      const size = [showing.width, showing.height].filter((value) => value !== undefined);
      const message = [
        ...(past.length ? [`${isEmpty(box) ? 'starts' : 'runs'} ${past.join(' and ')} of the screen`] : []),
        ...(cut.length ? [`is cut off at ${cut.join(' and ')}${past.length ? '' : ' of the screen'}, with ${size.length > 1 ? `${tenth(size[0]!)} × ` : ''}${points(size.at(-1)!)} showing`] : []),
      ].join(' and ');
      const data: FindingData = {
        ...(side?.past === undefined ? {} : { past: tenth(side.past) }),
        ...(below?.past === undefined ? {} : { below: tenth(below.past) }),
        ...(isEmpty(box) ? { showing: 0 } : showing.width === undefined ? {} : { showing: tenth(showing.width) }),
        ...(showing.height === undefined ? {} : { showingHeight: tenth(showing.height) }),
      };
      return [{ rule: 'off-screen', elements: { [nameOf(element)]: box }, message: `${nameOf(element)} ${message}`, data }];
    }),
  }),
};

const noOverlap: Rule = {
  name: 'overlap',
  check(screen, limits = DEFAULTS) {
    const elements = content(screen);
    const findings = elements.flatMap((a, i) =>
      elements.slice(i + 1).flatMap((b) => {
        const depth = overlap(a.box, b.box);
        if (depth <= Math.max(limits.limit(TOLERANCE, a, b), ROUNDING) || !limits.enabled(a, b) || a.scroller !== b.scroller || isAncestor(a, b) || isAncestor(b, a)) return [];
        // Titles in two navigation bars are on two screens: a modal sheet and the page behind it.
        const [barA, barB] = [barOf(a), barOf(b)];
        if (barA && barB && barA !== barB) return [];
        // A window lies over the page on purpose. When the source knows what lies on the page, the window either covers this,
        // as it may, or it does not. Without word from the source, it may be one that should not cover this.
        if (a.coveredBy && windowOf(a) !== windowOf(b)) return [];
        if (isBadgeOn(a, b) || isBadgeOn(b, a)) return [];
        return [{
          rule: 'overlap',
          elements: { [nameOf(a)]: a.box, [nameOf(b)]: b.box },
          message: `${nameOf(a)} and ${nameOf(b)} overlap by ${points(depth)}`,
          data: { between: [nameOf(a), nameOf(b)], depth: tenth(depth) },
        }];
      }),
    );
    return { findings };
  },
};

/** A count on the corner of a control, such as the 3 on a cart button. It is meant to lie there. */
function isBadgeOn(badge: Element, control: Element): boolean {
  if (!isText(badge) || !isControl(control) || !/^(\d{1,3}\+?|!)$/.test(badge.label.trim())) return false;
  const [{ box: small }, { box: large }] = [badge, control];
  const [x, y] = [small.x + small.width / 2, small.y + small.height / 2];
  const outer = (at: number, start: number, length: number) => at <= start + length / 3 || at >= start + (length * 2) / 3;
  return small.height <= large.height / 2 && small.width <= large.width * 0.75 && outer(x, large.x, large.width) && outer(y, large.y, large.height);
}

const FIELDS = new Set(['text-field', 'password-field']);

/** The clear button iOS draws inside a text field: no test id, and its size is not the app's to choose. */
const isSystemClearButton = (element: Element) => element.role === 'button' && !element.id && !!element.parent && FIELDS.has(element.parent.role);

const touchTarget: Rule = {
  name: 'touch-target',
  check: (screen, limits = DEFAULTS) => ({
    findings: content(screen)
      .filter((element) => {
        const { box, seen } = element;
        const width = seen.trusted.left && seen.trusted.right;
        const height = seen.trusted.top && seen.trusted.bottom;
        const min = limits.limit(MIN_TARGET, element);
        return isControl(element) && !isSystemClearButton(element) && limits.enabled(element) && ((width && box.width < min - PIXEL) || (height && box.height < min - PIXEL));
      })
      .map((element) => ({
        rule: 'touch-target',
        elements: { [nameOf(element)]: element.box },
        message: `${nameOf(element)} is ${points(element.box.width)} × ${points(element.box.height)}, under ${points(limits.limit(MIN_TARGET, element))}`,
        data: { width: tenth(element.box.width), height: tenth(element.box.height), min: limits.limit(MIN_TARGET, element) },
      })),
  }),
};

const keyboardClear: Rule = {
  name: 'under-keyboard',
  check(screen, limits = DEFAULTS) {
    const { keyboard } = screen;
    const field = screen.elements.find((element) => element.focused && isControl(element));
    if (!field) return { findings: [], notChecked: 'no field was being typed in' };
    if (!keyboard) return { findings: [], notChecked: 'a field had the focus, but no keyboard was on the screen' };
    const subject = nameOf(field);
    if (!limits.enabled(field)) return { findings: [], subject, notChecked: `turned off for ${subject}` };
    // The field may have been in full view while it was typed in, or just as well covered.
    if (screen.scrolled === undefined) return { findings: [], subject, notChecked: `the capture does not say if the test scrolled after typing in ${subject}` };
    if (screen.scrolled) return { findings: [], subject, notChecked: `the test scrolled after typing in ${subject}` };
    if (bottom(field.box) <= keyboard.y + TOLERANCE) return { findings: [], subject };
    return {
      subject,
      findings: [{
        rule: 'under-keyboard',
        elements: { [subject]: field.box, $keyboard: keyboard },
        message: `the keyboard covers ${points(Math.min(field.box.height, bottom(field.box) - keyboard.y))} of ${subject} while it is being typed in`,
        data: { covered: tenth(Math.min(field.box.height, bottom(field.box) - keyboard.y)), height: tenth(field.box.height) },
      }],
    };
  },
};

/**
 * Content passes under bars while it scrolls, which is fine. It is a bug when
 * no scrolling can bring it out: at the top when the content is too short to
 * scroll, and at the bottom when the content has already ended. There a button
 * that floats over the content counts too, when it lies over the middle of
 * something, where people tap, and scrolling back doesn't free that either.
 */
const reachable: Rule = {
  name: 'stuck-under-bar',
  check(screen, limits = DEFAULTS) {
    // With the keyboard up, a screen may be scrolled further than its content needs.
    if (screen.keyboard) return { findings: [], notChecked: 'the keyboard was on the screen' };
    const findings: Finding[] = [];
    let checked = false;
    for (const scroller of screen.elements.filter((element) => element.scrolls && !element.scrolls.sideways)) {
      const bar = bottomBar(screen, scroller);
      const header = headerOf(screen, scroller);
      const headerBar = screen.elements.find(({ role, box }) => role === 'header' && box === header);
      const floats = floatingOver(screen, scroller, bar);
      // The header's own content can be in a scroll view too, when the whole screen is one.
      for (const element of content(screen).filter((e) => e.scroller === scroller && !barOf(e))) {
        const { box, seen } = contentOf(scroller, element);
        const covers: [string, Rect][] = [];
        // How far the content can scroll back down. A box that is cut doesn't say how much there is above.
        const start = Math.max(scroller.box.y, header ? bottom(header) : -Infinity);
        const back = seen.trusted.top ? Math.max(0, start - box.y) : Infinity;
        const end = Math.min(bottom(scroller.box), bar?.box.y ?? Infinity, tabBarOf(screen, scroller)?.y ?? Infinity);
        const canScrollFrom = (float: Element, { box: covered }: Element) => {
          const down = bottom(float.box) - (covered.y + covered.height / 2);
          return down <= back && bottom(covered) + down <= end;
        };
        // The content's start and end are only known where its box has real edges.
        if (header && limits.enabled(element, headerBar!) && seen.trusted.top && seen.trusted.bottom && box.height + bottom(header) <= bottom(scroller.box)) covers.push(['the header', header]);
        const atEnd = seen.trusted.bottom && bottom(box) <= bottom(scroller.box) + TOLERANCE;
        if (bar && atEnd && limits.enabled(element, bar)) covers.push([nameOf(bar), bar.box]);
        if (covers.length || (floats.length && atEnd)) checked = true;
        const floating = atEnd && floats.find((float) => float !== bar && limits.enabled(element, float) && coversMiddle(float, element) && !canScrollFrom(float, element));
        if (floating) covers.push([nameOf(floating), floating.box]);
        if (isClear(element)) continue;
        for (const [name, cover] of covers) {
          const depth = overlap(element.box, cover);
          if (depth <= TOLERANCE) continue;
          findings.push({
            rule: 'stuck-under-bar',
            elements: { [nameOf(element)]: element.box, [name]: cover },
            message: `${name} covers ${points(depth)} of ${nameOf(element)}, and scrolling can't bring it out`,
            data: { bar: name, depth: tenth(depth) },
          });
        }
      }
    }
    return checked ? { findings } : { findings, notChecked: 'no content was at its start or end next to a bar' };
  },
};

/** What moves when a scroll view scrolls: all its content, or without it the view right inside it that holds the element. */
function contentOf(scroller: Element, element: Element): Pick<Element, 'box' | 'seen'> {
  if (scroller.scrolls?.content) return { box: scroller.scrolls.content, seen: WHOLE };
  let view = element;
  while (view.parent && view.parent !== scroller) view = view.parent;
  return view;
}

/** A bar drawn over the end of a scroll view, such as a sticky "Add to cart". */
function bottomBar(screen: Screen, scroller: Element): Element | undefined {
  const { elements } = screen;
  const window = windowOf(scroller);
  return elements
    .slice(elements.indexOf(scroller) + 1)
    .filter(
      (element) =>
        windowOf(element) === window &&
        !isAncestor(scroller, element) &&
        element.box.width >= scroller.box.width * 0.9 &&
        element.box.height < scroller.box.height / 2 &&
        bottom(element.box) >= bottom(scroller.box) - TOLERANCE &&
        overlap(element.box, scroller.box) > TOLERANCE,
    )
    .sort((a, b) => b.box.height - a.box.height)[0];
}

/** Buttons that float over a scroll view, such as a round "+". They are next to it in the tree; those of a sheet over the page are not. */
function floatingOver(screen: Screen, scroller: Element, bar: Element | undefined): Element[] {
  const tabBar = tabBarOf(screen, scroller);
  const outside = screen.elements.slice(screen.elements.indexOf(scroller) + 1).filter((element) => !isAncestor(scroller, element));
  return outside.filter(
    (element) =>
      isControl(element) && !isEmpty(element.box) && !barOf(element) &&
      // What is taller is a backdrop.
      element.box.height < scroller.box.height / 2 &&
      [element.parent, element.parent?.parent].some((near) => near && isAncestor(near, scroller)) &&
      !(bar && overlap(element.box, bar.box) > 0) && !(tabBar && overlap(element.box, tabBar) > 0) &&
      overlap(element.box, scroller.box) > TOLERANCE &&
      !inPanel(screen, outside, element),
  );
}

/**
 * Whether a control is part of a bigger view over the page, such as a dialog or a menu. A floating button has at most
 * a wrapper that fits closely around it. What is in a view may be listed next to it.
 */
function inPanel(screen: Screen, views: Element[], control: Element): boolean {
  const { width, height } = control.box;
  return views.some(
    (view) =>
      (view.box.width > width * 2 || view.box.height > height * 2) &&
      (isAncestor(view, control) || drawnOn(screen, view).includes(control) || drawnOnCorner(screen, view).includes(control)),
  );
}

function coversMiddle({ box: cover }: Element, { box }: Element): boolean {
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  return x > cover.x && x < right(cover) && y > cover.y && y < bottom(cover);
}

/** How many rows of a label and a value make a table, where a reader compares the values. */
const TABLE_ROWS = 3;

/** Units of money that are neither a symbol nor a code. */
const CURRENCY = /\d\s*(zł|kr|Kč|Ft|lei)(?!\p{L})/u;

/** The codes of currencies, such as PLN. */
const CODES = new Set(Intl.supportedValuesOf('currency'));

/** Whether a text has the code of a currency right before or after a number. Other capitals, as in "12 MAR 2026", are no money. */
const hasCode = (label: string) => [...label.matchAll(/\b([A-Z]{3})\s?[-−]?\d|\d\s?([A-Z]{3})\b/g)].some(([, before, after]) => CODES.has((before ?? after)!));

/** An amount of money, such as "$12.50", "PLN 7" or "1.234,50 zł". Values of other kinds, such as a name after "Name:", need not line up. */
const isAmount = ({ label }: Element) => /\d/.test(label) && (CURRENCY.test(label) || /\p{Sc}/u.test(label) || hasCode(label) || /\d[.,]\d{2}(?![.,]?\d)/.test(label));

const alignedValues: Rule = {
  name: 'ragged-values',
  check(screen, limits = DEFAULTS) {
    const findings: Finding[] = [];
    let checked = false;
    const parents = new Map<Element | undefined, Element[]>();
    for (const text of content(screen).filter(isText)) parents.set(text.parent, [...(parents.get(text.parent) ?? []), text]);
    for (const texts of parents.values()) {
      const values = texts.flatMap((label) => {
        const others = texts.filter((other) => other !== label && sameLine(label, other));
        return others.length === 1 && others[0]!.box.x >= right(label.box) - TOLERANCE && limits.enabled(label, others[0]!) ? [{ label, value: others[0]! }] : [];
      });
      const left = values[0]?.label.box.x;
      // A total can have a row such as "Shipping: Free", but most rows are amounts.
      if (values.length < TABLE_ROWS || values.filter(({ value }) => isAmount(value)).length <= values.length / 2 || values.some(({ label }) => Math.abs(label.box.x - left!) > TOLERANCE)) continue;
      checked = true;
      const spread = (edge: (box: Rect) => number) => {
        const edges = values.map(({ value }) => edge(value.box));
        return Math.max(...edges) - Math.min(...edges);
      };
      const ragged = Math.min(spread((box) => box.x), spread(right));
      if (ragged <= TOLERANCE) continue;
      const names = values.map(({ label }) => nameOf(label));
      findings.push({
        rule: 'ragged-values',
        elements: Object.fromEntries(values.map(({ label, value }) => [nameOf(label), value.box])),
        message: `the values of ${names.join(', ')} line up on neither side: they are ${points(ragged)} apart`,
        data: { labels: names, apart: tenth(ragged) },
      });
    }
    return checked ? { findings } : { findings, notChecked: 'no table of labels and amounts was on the screen' };
  },
};

/** Whether two texts share a line: they overlap by more than half of the smaller one's height. */
function sameLine({ box: a }: Element, { box: b }: Element): boolean {
  return Math.min(bottom(a), bottom(b)) - Math.max(a.y, b.y) > Math.min(a.height, b.height) / 2;
}

export const genericRules: Rule[] = [insideScreen, noOverlap, touchTarget, keyboardClear, reachable, alignedValues];
