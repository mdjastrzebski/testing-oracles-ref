import type { Rect } from '../capture/format.ts';
import { barOf, bottom, headerOf, isAncestor, isControl, isEmpty, isText, nameOf, overlap, right, scrollsSideways, type Element, type Screen } from '../screen.ts';
import { points, tenth, TOLERANCE, type Finding, type FindingData, type Rule } from './rule.ts';

/** Rules that hold on any screen of any app. They must not name elements of this one. */

/** WCAG 2.2's minimum. Apple's 44 pt is a design choice per control, so it belongs in a spec. */
const MIN_TARGET = 24;

const content = (screen: Screen) =>
  screen.elements.filter((element) => (isControl(element) || isText(element)) && !isEmpty(element.box));

const insideScreen: Rule = {
  name: 'off-screen',
  check: (screen) => ({
    findings: screen.elements
      .filter((element) => (isControl(element) || isText(element)) && !scrollsSideways(element))
      .flatMap((element) => {
        const problem = screen.trimmed ? pastTrimmedSide(screen, element) : pastSide(screen, element);
        if (!problem) return [];
        return [{ rule: 'off-screen', elements: { [nameOf(element)]: element.box }, message: `${nameOf(element)} ${problem.message}`, data: problem.data }];
      }),
  }),
};

/** `past` is how far it reaches past the side, `showing` how much of it is left on a trimmed screen. */
type Problem = { message: string; data: FindingData };

function pastSide(screen: Screen, { box }: Element): Problem | undefined {
  if (isEmpty(box)) return undefined;
  const over = Math.max(screen.box.x - box.x, right(box) - right(screen.box));
  return over > TOLERANCE ? { message: `runs ${points(over)} past the side of the screen`, data: { past: tenth(over) } } : undefined;
}

/**
 * Android cuts boxes at the edge of the screen, so this looks for what that
 * leaves behind: no width at all, or an end exactly at the edge. Only the
 * right side is checked, as a box past the left one is reported at 0.
 */
function pastTrimmedSide(screen: Screen, element: Element): Problem | undefined {
  const { box } = element;
  const edge = right(screen.box);
  if (box.width <= 0) return box.x >= edge ? { message: `starts ${points(box.x - edge)} past the side of the screen`, data: { past: tenth(box.x - edge), showing: 0 } } : undefined;
  if (isEmpty(box) || right(box) < edge - 0.5 || box.x <= TOLERANCE) return undefined;
  // Bars have buttons at the very edge, and so do rows of controls that share the whole width.
  const inBar = [screen.header, screen.tabBar].some((bar) => bar && overlap(bar, box) > 0);
  const fillsRow = screen.elements.some(
    (other) => other.parent === element.parent && isControl(other) && Math.abs(right(other.box) - box.x) <= TOLERANCE && overlap(other.box, box) > -TOLERANCE,
  );
  return inBar || fillsRow ? undefined : { message: `is cut off at the side of the screen, with ${points(box.width)} showing`, data: { showing: tenth(box.width) } };
}

const noOverlap: Rule = {
  name: 'overlap',
  check(screen) {
    const elements = content(screen);
    const findings = elements.flatMap((a, i) =>
      elements.slice(i + 1).flatMap((b) => {
        const depth = overlap(a.box, b.box);
        if (depth <= TOLERANCE || a.scroller !== b.scroller || isAncestor(a, b) || isAncestor(b, a)) return [];
        // Titles in two navigation bars are on two screens: a modal sheet and the page behind it.
        const [barA, barB] = [barOf(a), barOf(b)];
        if (barA && barB && barA !== barB) return [];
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

const FIELDS = new Set(['text-field', 'securetextfield', 'search-field']);

/** The clear button iOS draws inside a text field: no test id, and its size is not the app's to choose. */
const isSystemClearButton = (element: Element) => element.kind === 'button' && !element.id && !!element.parent && FIELDS.has(element.parent.kind);

const touchTarget: Rule = {
  name: 'touch-target',
  check: (screen) => ({
    findings: content(screen)
      .filter((element) => {
        const { box, cut } = element;
        return isControl(element) && !isSystemClearButton(element) && ((!cut?.width && box.width < MIN_TARGET) || (!cut?.height && box.height < MIN_TARGET));
      })
      .map((element) => ({
        rule: 'touch-target',
        elements: { [nameOf(element)]: element.box },
        message: `${nameOf(element)} is ${points(element.box.width)} × ${points(element.box.height)}, under ${MIN_TARGET} pt`,
        data: { width: tenth(element.box.width), height: tenth(element.box.height), min: MIN_TARGET },
      })),
  }),
};

const keyboardClear: Rule = {
  name: 'under-keyboard',
  check(screen) {
    const { keyboard } = screen;
    const field = screen.elements.find((element) => element.focused && isControl(element));
    if (!field) return { findings: [], notChecked: 'no field was being typed in' };
    if (!keyboard) return { findings: [], notChecked: 'a field had the focus, but no keyboard was on the screen' };
    const subject = nameOf(field);
    // The field may have been in full view while it was typed in, or just as well covered.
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
 * scroll, and at the bottom when the content has already ended.
 */
const reachable: Rule = {
  name: 'stuck-under-bar',
  check(screen) {
    // With the keyboard up, a screen may be scrolled further than its content needs.
    if (screen.keyboard) return { findings: [], notChecked: 'the keyboard was on the screen' };
    const findings: Finding[] = [];
    let checked = false;
    for (const scroller of screen.elements.filter((element) => element.kind === 'scroll-area' && !element.sideways)) {
      const bar = bottomBar(screen, scroller);
      const header = headerOf(screen, scroller);
      for (const element of content(screen).filter((e) => e.scroller === scroller)) {
        const { box } = contentView(element, scroller);
        const covers: [string, Rect][] = [];
        // On a trimmed screen the content's start and end are only known when they are inside the scroll view.
        if (header && !screen.trimmed && box.height + bottom(header) <= bottom(scroller.box)) covers.push(['the header', header]);
        if (bar && bottom(box) <= bottom(scroller.box) + (screen.trimmed ? -TOLERANCE : TOLERANCE)) covers.push([nameOf(bar), bar.box]);
        if (covers.length) checked = true;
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

/** The view that moves when a scroll view scrolls: the one right inside it that holds the element. */
function contentView(element: Element, scroller: Element): Element {
  let view = element;
  while (view.parent && view.parent !== scroller) view = view.parent;
  return view;
}

/** A bar drawn over the end of a scroll view, such as a sticky "Add to cart". */
function bottomBar(screen: Screen, scroller: Element): Element | undefined {
  const { elements } = screen;
  return elements
    .slice(elements.indexOf(scroller) + 1)
    .filter(
      (element) =>
        !isAncestor(scroller, element) &&
        element.box.width >= scroller.box.width * 0.9 &&
        element.box.height < scroller.box.height / 2 &&
        bottom(element.box) >= bottom(scroller.box) - TOLERANCE &&
        overlap(element.box, scroller.box) > TOLERANCE,
    )
    .sort((a, b) => b.box.height - a.box.height)[0];
}

/** How many rows of a label and a value make a table, where a reader compares the values. */
const TABLE_ROWS = 3;

const alignedValues: Rule = {
  name: 'ragged-values',
  check(screen) {
    const findings: Finding[] = [];
    let checked = false;
    const parents = new Map<Element | undefined, Element[]>();
    for (const text of content(screen).filter(isText)) parents.set(text.parent, [...(parents.get(text.parent) ?? []), text]);
    for (const texts of parents.values()) {
      const values = texts.flatMap((label) => {
        const others = texts.filter((other) => other !== label && sameLine(label, other));
        return others.length === 1 && others[0]!.box.x >= right(label.box) - TOLERANCE ? [{ label, value: others[0]! }] : [];
      });
      const left = values[0]?.label.box.x;
      if (values.length < TABLE_ROWS || values.some(({ label }) => Math.abs(label.box.x - left!) > TOLERANCE)) continue;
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
    return checked ? { findings } : { findings, notChecked: 'no table of labels and values was on the screen' };
  },
};

/** Whether two texts share a line: they overlap by more than half of the smaller one's height. */
function sameLine({ box: a }: Element, { box: b }: Element): boolean {
  return Math.min(bottom(a), bottom(b)) - Math.max(a.y, b.y) > Math.min(a.height, b.height) / 2;
}

export const genericRules: Rule[] = [insideScreen, noOverlap, touchTarget, keyboardClear, reachable, alignedValues];
