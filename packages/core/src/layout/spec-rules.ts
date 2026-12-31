import { bottom, EDGES, isEmpty, overlap, right, type Edge, type Rect } from '../ui-tree/index.ts';

import { colorsIn, exactColors, exactSchemeOf, hex, schemeOf, toldApart, withoutEdges, type Color } from './colors.ts';
import type { Design } from './design.ts';
import { aligned, aspectRatio, checkColor, checkGap, inOrder, inside, minSize, same, type AlignEdge, type Arrangement, type Check, type ColorPart, type Named } from './rules/relations.ts';
import { points, tenth, TOLERANCE, type Finding, type Result, type Rule, type RunResult } from './rules/rule.ts';
import { drawnOn, isAncestor, isControl, isDisabled, scrollsSideways, untrusted, whyNot, type Element, type Screen } from './screen.ts';
import { isRepeated, repeatedOf, type ColorByState, type Declared, type Expectation, type Spec, type SpecRule, type State } from './spec.ts';

/** Whether a screen is one the spec is about: every element its precondition needs is visible, and none it rules out. */
export function appliesTo(spec: Spec, screen: Screen): boolean {
  const visible = (name: string) => {
    const { testId } = spec.elements.get(name)!;
    return screen.elements.some(({ id, box }) => id === testId && !isEmpty(box) && overlap(box, screen.box) > 0);
  };
  return spec.visible.every(visible) && !spec.absent.some(visible);
}

/** Where a screen showed an element in a container that scrolls: the test ids of the elements above it there, and of those below it. */
interface Placement {
  before: string[];
  after: string[];
}

/**
 * The elements of a spec that these screens show inside a container with `scrolls`, by name, with where they were.
 * One that is missing elsewhere may be scrolled away, unless elements that were above and below it are in full view.
 */
export type Scrolled = Map<string, Placement[]>;

export function scrolledIn(spec: Spec, screens: Screen[]): Scrolled {
  const containers = new Set([...spec.elements.values()].filter(({ scrolls }) => scrolls).map(({ testId }) => testId));
  const found: Scrolled = new Map();
  if (!containers.size) return found;
  const fixed = [...spec.elements.values()].filter((declared) => !isRepeated(declared));
  for (const screen of screens.filter((candidate) => appliesTo(spec, candidate))) {
    const around = screen.elements.filter(({ id }) => id && containers.has(id));
    const inside = (element: Element) => around.some((container) => isAncestor(container, element));
    const shown = (testId: string) => screen.elements.filter((element) => element.id === testId && inside(element));
    for (const declared of spec.elements.values()) {
      const ids = isRepeated(declared) ? keysOf(spec, screen, declared).map((key) => fill(declared, key)) : [declared.testId];
      const seen = screen.elements.filter((element) => element.id && ids.includes(element.id) && inside(element));
      if (!seen.length) continue;
      const placements = found.get(declared.name) ?? [];
      found.set(declared.name, placements);
      // Content that scrolls sideways can be away while what is above and below it is in view.
      const [element, ...more] = seen;
      if (isRepeated(declared) || more.length || isEmpty(element!.box) || scrollsSideways(element!)) continue;
      const others = fixed.flatMap((other) => {
        const [match, ...extra] = other === declared ? [] : shown(other.testId);
        return match && !extra.length && !isEmpty(match.box) ? [match] : [];
      });
      const at = screen.elements.indexOf(element!);
      // Allows a point of rounding, so the other ends of a row of controls count.
      const before = others.filter((other) => screen.elements.indexOf(other) < at && other.box.y <= element!.box.y + 1);
      const after = others.filter((other) => screen.elements.indexOf(other) > at && bottom(other.box) >= bottom(element!.box) - 1);
      if (before.length && after.length) placements.push({ before: before.map(({ id }) => id!), after: after.map(({ id }) => id!) });
    }
  }
  return found;
}

/** The rules of a spec, ready to check like the generic ones. `scrolled` are the elements that can be scrolled out of view. */
export function specRules(spec: Spec, design: Design, scrolled: Scrolled = new Map()): Rule[] {
  return [
    // What the precondition rules out is never on a screen the spec applies to.
    ...[...spec.elements.values()].filter(({ name }) => !spec.absent.includes(name)).map((element) => presence(spec, element, scrolled)),
    ...spec.rules.flatMap((rule) =>
      rule.expectations.map((expectation) => {
        // An assertion keeps its name when others are added, removed or reordered.
        const name = `${spec.name}/${rule.id} (${labelOf(expectation)})`;
        if (expectation.check === 'presence') return toPresenceRule(spec, rule, name, expectation.mode, scrolled);
        if (expectation.check === 'scales-with-text') return toScaleRule(spec, rule, name);
        if (expectation.check === 'differs') return toDiffersRule(spec, rule, name, expectation);
        return expectation.check === 'color' ? toColorRule(spec, rule, name, expectation, design) : toLayoutRule(spec, rule, name, expectation, scrolled);
      }),
    ),
  ];
}

function labelOf(expectation: Expectation) {
  if (expectation.check === 'order') return expectation.arrangement;
  if (expectation.check === 'color' || expectation.check === 'differs') return expectation.part === 'text' ? 'text-color' : 'background';
  return expectation.check;
}

const fill = ({ testId }: Declared, key: string) => testId.replace('{key}', () => key);

const keyIn = ({ testId }: Declared, id: string): string | undefined => {
  const [before, after] = testId.split('{key}') as [string, string];
  return id.length > before.length + after.length && id.startsWith(before) && id.endsWith(after) ? id.slice(before.length, id.length - after.length) : undefined;
};

/**
 * How the ids on a screen that fit a repeated element divide into the elements and their parts. `cart-line-p13-remove`
 * fits `cart-line-{key}` too, and keys can have dashes, such as `p01-M`. An id is a part when it is an element's id on
 * the screen, a dash and a declared suffix. An id that is the start of a part on the screen is an element. Otherwise an
 * id that ends in a dash and a suffix is a part of an element that is not on the screen, and any other id is an element.
 * Ids declared as elements of their own, or that fit a narrower repeated element, such as `card-promo-{key}` in
 * `card-{key}`, are neither.
 */
function partsOf(spec: Spec, screen: Screen, repeated: Declared): { keys: string[]; errors: string[] } {
  const suffixes = [...spec.elements.values()].flatMap(({ owner, suffix }) => (owner === repeated.name ? [suffix!] : []));
  const isNarrower = (other: Declared) => keyIn(repeated, other.testId) !== undefined;
  const others = [...spec.elements.values()].filter((other) => other !== repeated && other.owner !== repeated.name && (!isRepeated(other) || isNarrower(other)));
  const isOther = (id: string) => others.some((other) => (isRepeated(other) ? keyIn(other, id) !== undefined : other.testId === id));
  const ids = new Set(screen.elements.flatMap(({ id }) => (id && keyIn(repeated, id) !== undefined && !isOther(id) ? [id] : [])));
  /** The element an id would be a part of, by its suffix. Suffixes never end in one another, so there is one at most. */
  const baseOf = (id: string) => {
    const suffix = suffixes.find((suffix) => id.endsWith(`-${suffix}`));
    const base = suffix && id.slice(0, -suffix.length - 1);
    return base && keyIn(repeated, base) !== undefined ? base : undefined;
  };
  const parts = new Map<string, string>();
  for (const id of ids) {
    const base = baseOf(id);
    if (!base) continue;
    if (ids.has(base) || !suffixes.some((suffix) => ids.has(`${id}-${suffix}`))) parts.set(id, base);
  }
  const owners = [...ids].filter((id) => !parts.has(id));
  // The tree does not decide what is a part, but a part inside another element says the spec has the ids wrong.
  const errors = screen.elements.flatMap((element) => {
    const base = element.id && parts.get(element.id);
    if (!base) return [];
    for (let e = element.parent; e; e = e.parent) {
      if (e.id && e.id !== base && owners.includes(e.id)) return [`${element.id} is inside ${e.id}, but its id makes it a part of ${base}`];
    }
    return [];
  });
  return { keys: owners.map((id) => keyIn(repeated, id)!), errors };
}

/** The keys of the repeated elements on a screen, such as `p13` for `cart-line-p13`. */
const keysOf = (spec: Spec, screen: Screen, declared: Declared) => partsOf(spec, screen, spec.elements.get(repeatedOf(declared)!)!).keys;

/** The elements on a screen that have a name in the spec. Of a repeated one there can be many. */
export function elementsNamed(spec: Spec, screen: Screen, name: string): Element[] {
  const declared = spec.elements.get(name)!;
  const ids = new Set(repeatedOf(declared) ? keysOf(spec, screen, declared).map((key) => fill(declared, key)) : [declared.testId]);
  return screen.elements.filter(({ id }) => id !== undefined && ids.has(id));
}

const missingBox: Rect = { x: 0, y: 0, width: 0, height: 0 };

type Found = { state: 'found'; target: Named & { element?: Element } } | { state: 'absent' | 'hidden' | 'unclear'; why: string; cause?: string | undefined };

/** Finds an element by its name in the spec, or says why it can't. `key` is the repeated element the rule is checked for. */
function find(spec: Spec, screen: Screen, name: string, key: string): Found {
  if (name.startsWith('$system.')) {
    const regions: Record<string, Rect | undefined> = {
      '$system.screen': screen.box,
      '$system.header': screen.header,
      '$system.tab-bar': screen.tabBar,
      '$system.keyboard': screen.keyboard,
    };
    const box = regions[name];
    return box && !isEmpty(box) ? { state: 'found', target: { name, box } } : { state: 'unclear', why: `no ${name}` };
  }
  const id = fill(spec.elements.get(name)!, key);
  const [element, ...more] = screen.elements.filter((candidate) => candidate.id === id);
  if (!element) return { state: 'absent', why: `no ${id}` };
  if (more.length) return { state: 'unclear', why: `${more.length + 1} elements are called ${id}` };
  if (element.seen.state === 'scrolled-away') return { state: 'hidden', why: `${id} is ${whyNot(element.seen)}`, cause: element.seen.cause };
  return { state: 'found', target: { name: id, box: element.box, element } };
}

/** Whether the whole element is on the screen and in its scroll views, so that nothing is scrolled away right next to it. */
function inFullView(screen: Screen, testId: string): boolean {
  const [element, ...more] = screen.elements.filter(({ id }) => id === testId);
  if (!element || more.length) return false;
  const { state, trusted } = element.seen;
  return (state === 'whole' || state === 'covered') && EDGES.every((side) => trusted[side]);
}

/**
 * Whether a missing element may only be scrolled out of view. That is when another screen showed it in a container
 * that scrolls, and no element that was above it there and none that was below it are both in full view now.
 */
function mayBeAway(spec: Spec, screen: Screen, declared: Declared, key: string, scrolled: Scrolled): boolean {
  if (!declared.owner) {
    const placements = scrolled.get(declared.name);
    return Boolean(placements && !placements.some(({ before, after }) => before.some((id) => inFullView(screen, id)) && after.some((id) => inFullView(screen, id))));
  }
  const owner = find(spec, screen, declared.owner, key);
  if (owner.state !== 'found') return true;
  const trusted = owner.target.element?.seen.trusted;
  return Boolean(trusted && EDGES.some((side) => !trusted[side]));
}

/** An element without `?` must be on the screen, unless it may be scrolled out of view. */
function presence(spec: Spec, declared: Declared, scrolled: Scrolled): Rule {
  const name = `${spec.name}: ${declared.name}`;
  return {
    name,
    check(screen) {
      const exists = (id: string) => screen.elements.some((element) => element.id === id);
      // Of repeated elements there can be none. The parts of each one that is there must be there too.
      if (isRepeated(declared) && !declared.owner) {
        const { keys, errors } = partsOf(spec, screen, declared);
        return { findings: [], ...(keys.length ? {} : { notChecked: `no ${declared.testId} was on the screen` }), ...(errors.length ? { specErrors: errors } : {}) };
      }
      const keys = declared.owner ? keysOf(spec, screen, declared) : [''];
      const missing = keys.filter((key) => !exists(fill(declared, key)));
      if (declared.optional) return { findings: [], ...(missing.length < keys.length ? {} : { notChecked: `no ${declared.testId} was on the screen` }) };
      if (!keys.length) return { findings: [], notChecked: `no ${spec.elements.get(declared.owner!)!.testId} was on the screen` };

      const away = missing.filter((key) => mayBeAway(spec, screen, declared, key, scrolled));
      const lost = missing.filter((key) => !away.includes(key));
      const each = keys.map((key) => [fill(spec.elements.get(declared.owner ?? declared.name)!, key), away.includes(key) ? `${fill(declared, key)} may be scrolled away` : undefined]);
      return {
        findings: lost.map((key) => ({ rule: name, elements: { [fill(declared, key)]: missingBox }, message: `${fill(declared, key)} is missing`, data: { missing: fill(declared, key) } })),
        ...(away.length && away.length === keys.length ? { notChecked: `${declared.testId} may be scrolled away` } : {}),
        ...(declared.owner ? { each: Object.fromEntries(each) } : {}),
      };
    },
  };
}

/** What checking a rule for one key gave. Without reasons and not complete, the rule has nothing to say about it. */
interface Outcome {
  findings: Finding[];
  complete: boolean;
  /** Why some of it could not be checked. */
  reasons: Set<string>;
  /** What hid the elements behind those reasons, such as `the header`, so a report can group them. */
  causes?: Set<string>;
  /** For a rule that needs `needs` elements but found only `seen`, when that is why nothing was checked. */
  short?: { seen: number; needs: number };
}

const shortOf = (outcomes: Outcome[]) => {
  const [most] = outcomes.flatMap(({ short }) => short ?? []).sort((a, b) => b.seen - a.seen);
  return most ? `only ${most.seen} of its elements ${most.seen === 1 ? 'was' : 'were'} on the screen, it needs ${most.needs}` : 'none of its elements were on the screen';
};

/** Checks a rule for each repeated element it is about, or once when there is none, and tells which of them could not be checked. */
function checkEach(spec: Spec, screen: Screen, names: string[], check: (key: string) => Outcome): Result {
  const declared = names.map((name) => spec.elements.get(name)).find(repeatedOf);
  const repeated = declared && spec.elements.get(repeatedOf(declared)!)!;
  const outcomes = (repeated ? keysOf(spec, screen, repeated) : ['']).map((key) => ({ key, ...check(key) }));
  const why = (reasons: Iterable<string>) => [...reasons].join(', ');
  const causes = [...new Set(outcomes.flatMap(({ causes = new Set() }) => [...causes]))];
  return {
    findings: outcomes.flatMap(({ findings }) => findings),
    ...(outcomes.some(({ complete }) => complete)
      ? {}
      : { notChecked: why(new Set(outcomes.flatMap(({ reasons }) => [...reasons]))) || shortOf(outcomes), ...(causes.length ? { causes } : {}) }),
    ...(repeated
      ? {
          each: Object.fromEntries(
            outcomes.filter(({ complete, reasons }) => complete || reasons.size).map(({ key, complete, reasons }) => [fill(repeated, key), complete ? undefined : why(reasons)]),
          ),
        }
      : {}),
  };
}

/** Presence counts missing elements, even optional ones. Unknowns prevent a verdict. */
function toPresenceRule(spec: Spec, rule: SpecRule, name: string, mode: 'one' | 'together', scrolled: Scrolled): Rule {
  return {
    name,
    check(screen) {
      return checkEach(spec, screen, rule.elements, (key) => {
        const reasons = new Set<string>();
        const present: Named[] = [];
        const missing: string[] = [];
        for (const written of rule.elements) {
          const result = find(spec, screen, written, key);
          if (result.state === 'found') present.push(result.target);
          else if (result.state === 'absent') {
            const declared = spec.elements.get(written)!;
            const id = fill(declared, key);
            if (mayBeAway(spec, screen, declared, key, scrolled)) reasons.add(`${id} may be scrolled away`);
            else missing.push(id);
          } else reasons.add(result.why);
        }
        if (reasons.size) return { findings: [], complete: false, reasons };
        const passes = mode === 'one' ? present.length === 1 : !present.length || !missing.length;
        if (passes) return { findings: [], complete: true, reasons };

        const elements = Object.fromEntries([...present, ...missing.map((name) => ({ name, box: missingBox }))].map(({ name, box }) => [name, box]));
        const expected = mode === 'one' ? 'exactly one' : 'all or none';
        const message = `expected ${expected} of ${Object.keys(elements).join(', ')}, found ${present.length}`;
        const data = { expected: mode, present: present.map(({ name }) => name), missing };
        return { findings: [{ rule: name, elements, message: rule.why ? `${message} (${rule.why})` : message, data }], complete: true, reasons };
      });
    },
  };
}

/**
 * Each element grows with the phone's text size: its height differs between the smallest and the largest
 * text size the run saw it at. One that keeps its height cuts its text off at the larger size. It is judged
 * once every screen was checked, and not at all when the run had one text size.
 */
function toScaleRule(spec: Spec, rule: SpecRule, name: string): Rule {
  /** By test id: the height at each text scale, in the first screen that showed the element whole at it. */
  const seen = new Map<string, Map<number, { height: number; screen: Screen; box: Rect }>>();
  return {
    name,
    check(screen) {
      const scale = screen.textScale;
      return checkEach(spec, screen, rule.elements, (key) => {
        for (const written of rule.elements) {
          const found = find(spec, screen, written, key);
          if (scale === undefined || found.state !== 'found') continue;
          const { name: id, box, element } = found.target;
          if (element && untrusted(element, ['top', 'bottom'])) continue;
          if (!within(box, screen.box)) continue;
          const sizes = seen.get(id) ?? new Map();
          seen.set(id, sizes);
          if (!sizes.has(scale)) sizes.set(scale, { height: box.height, screen, box });
        }
        // Only `conclude` can tell.
        return { findings: [], complete: true, reasons: new Set() };
      });
    },
    conclude(): RunResult {
      const findings: RunResult['findings'] = [];
      const each: Record<string, string | undefined> = {};
      for (const [id, sizes] of seen) {
        const [small, ...rest] = [...sizes].sort(([a], [b]) => a - b);
        const large = rest.at(-1);
        if (!large) {
          each[id] = `${id} was only seen at the text size ${small![0]}`;
          continue;
        }
        each[id] = undefined;
        const [[smallSize, low], [largeSize, high]] = [small!, large];
        if (Math.abs(high.height - low.height) > TOLERANCE) continue;
        const message = `${id} is ${points(high.height)} high at the text size ${largeSize}, and ${points(low.height)} at ${smallSize}`;
        findings.push({
          rule: name,
          elements: { [id]: high.box },
          message: rule.why ? `${message} (${rule.why})` : message,
          data: { sizes: [smallSize, largeSize], heights: [tenth(low.height), tenth(high.height)] },
          on: high.screen,
        });
      }
      const compared = Object.values(each).some((why) => why === undefined);
      return {
        findings,
        ...(compared ? {} : { notChecked: seen.size ? 'the run saw its elements at one text size only' : 'no screen showed its elements whole, with a known text size' }),
        each,
      };
    },
  };
}

const within = (box: Rect, outer: Rect) => box.x >= outer.x - 1 && box.y >= outer.y - 1 && right(box) <= right(outer) + 1 && bottom(box) <= bottom(outer) + 1;

type LayoutExpectation = Exclude<Expectation, { check: 'color' | 'differs' | 'presence' | 'scales-with-text' }>;

interface LayoutCheck {
  check: Check;
  /** Looks at each element alone, so the others don't matter. */
  each?: true;
  /** How many elements it takes to compare. */
  least: number;
  /**
   * The sides of its box that it reads, for the element at this place in the list. The container of `inside`
   * comes last. A side that is not a real edge leaves the element out, as not checked.
   */
  needs(at: number, of: number): readonly Edge[];
  /**
   * Whether what is seen of an element with cut sides can already be wrong: the part that is in view of an
   * element inside a container, or an edge cut sideways that lies beyond the others. A finding then stands,
   * and a pass is not complete. Only for elements that are not the container.
   */
  partial?: boolean;
}

const ALL = EDGES;
/** Along a column the bottom of each element meets the top of the next. */
const along = (arrangement: Arrangement) => (at: number, of: number): Edge[] => {
  const [start, end]: [Edge, Edge] = arrangement === 'column' ? ['top', 'bottom'] : ['left', 'right'];
  return [...(at > 0 ? [start] : []), ...(at < of - 1 ? [end] : [])];
};
const EDGES_READ: Record<AlignEdge, readonly Edge[]> = {
  start: ['left'],
  end: ['right'],
  'center-x': ['left', 'right'],
  top: ['top'],
  bottom: ['bottom'],
  'center-y': ['top', 'bottom'],
};

function layoutCheck(expectation: LayoutExpectation): LayoutCheck {
  switch (expectation.check) {
    case 'order':
      return { check: inOrder(expectation.arrangement), least: 2, needs: along(expectation.arrangement) };
    case 'gap': {
      const { gap, arrangement } = expectation;
      return { check: checkGap(arrangement, gap), least: gap.equal && gap.min === undefined && gap.max === undefined ? 3 : 2, needs: along(arrangement) };
    }
    case 'align': {
      const sides = EDGES_READ[expectation.edge];
      return { check: aligned(expectation.edge), least: 2, needs: () => sides, partial: sides.length === 1 && (sides[0] === 'left' || sides[0] === 'right') };
    }
    case 'inside':
      return { check: inside, each: true, least: 1, needs: () => ALL, partial: true };
    case 'same':
      return { check: same[expectation.what], least: 2, needs: () => ALL };
    case 'min-size':
      return { check: minSize(expectation.width, expectation.height), each: true, least: 1, needs: () => ALL };
    case 'aspect-ratio':
      return { check: aspectRatio(expectation.ratio), each: true, least: 1, needs: () => ALL };
  }
}

function toLayoutRule(spec: Spec, rule: SpecRule, name: string, expectation: LayoutExpectation, scrolled: Scrolled): Rule {
  const { check, each, least, needs, partial } = layoutCheck(expectation);
  const container = expectation.check === 'inside' ? expectation.container : undefined;
  return {
    name,
    check(screen) {
      return checkEach(spec, screen, [...rule.elements, ...(container ? [container] : [])], (key) => {
        const reasons = new Set<string>();
        const causes = new Set<string>();
        const usable = (element: string, at: number, of: number, isContainer = false): Named | undefined => {
          const found = find(spec, screen, element, key);
          if (found.state === 'found') {
            const { name: id, box, element: shown } = found.target;
            const cut = shown && untrusted(shown, needs(at, of));
            if (!cut) return { name: id, box };
            reasons.add(`${id}: ${cut}`);
            if (shown.seen.cause) causes.add(shown.seen.cause);
            // The box is judged as seen, but a pass cannot cover what lies behind the cut.
            if (partial && !isContainer) return { name: id, box };
          } else if (found.state === 'absent') {
            const declared = spec.elements.get(element)!;
            if (!declared.optional) reasons.add(found.why);
            else if (expectation.check === 'gap' && mayBeAway(spec, screen, declared, key, scrolled)) reasons.add(`${fill(declared, key)} may be scrolled away`);
          } else {
            reasons.add(found.why);
            if (found.state === 'hidden' && found.cause) causes.add(found.cause);
          }
          return undefined;
        };
        const outer = container && usable(container, 0, 1, true);
        const targets = rule.elements.flatMap((element, at) => usable(element, container ? 0 : at, container ? 1 : rule.elements.length) ?? []);
        if (container ? !outer || !targets.length : targets.length < least) {
          return { findings: [], complete: false, reasons, causes, ...(!container && targets.length ? { short: { seen: targets.length, needs: least } } : {}) };
        }
        // Gaps can only be judged with nothing left out in between.
        if (expectation.check === 'gap' && reasons.size) return { findings: [], complete: false, reasons, causes };
        const groups = each ? targets.map((target) => [target, ...(outer ? [outer] : [])]) : [targets];
        const findings = groups.flatMap((group) =>
          check(group).map(({ message, data }) => ({
            rule: name,
            elements: Object.fromEntries(group.map((element) => [element.name, element.box])),
            message: rule.why ? `${message} (${rule.why})` : message,
            data,
          })),
        );
        return { findings, complete: !reasons.size, reasons, causes };
      });
    },
  };
}

/** The colour a spec wants in the state an element is in, if any. What is disabled is often faded, so it needs a colour of its own. */
function colorFor(is: ColorByState, element: Element): { token: string; state?: string } | undefined {
  if (isDisabled(element)) return is.disabled ? { token: is.disabled, state: 'disabled' } : undefined;
  for (const state of ['checked', 'selected'] as const) if (element[state] && is[state]) return { token: is[state], state };
  return { token: is.default };
}

/** A colour of an element: the exact one if its source gives it, and else that of the screenshot. Or why there is none. */
function colorOf(screen: Screen, element: Element, part: ColorPart): { color: Color } | { why: string } {
  const exact = exactColors(element.style)[part];
  if (exact !== undefined) return { color: exact };
  if (!screen.pixels) return { why: 'the capture has no screenshot' };
  // A button can fill more of a bar than the bar itself does.
  const onTop = part === 'background' ? drawnOn(screen, element).map((other) => other.box) : [];
  const color = colorsIn(screen.pixels, isControl(element) ? withoutEdges(element.box) : element.box, onTop)?.[part];
  return color === undefined ? { why: 'it has no plain background' } : { color };
}

/** Whether anything says the colours of a screen. */
const hasColors = ({ pixels, elements }: Screen) => pixels !== undefined || elements.some(({ style }) => style?.color || style?.backgroundColor);

function toColorRule(spec: Spec, rule: SpecRule, name: string, { part, is }: Extract<Expectation, { check: 'color' }>, { colors }: Design): Rule {
  return {
    name,
    check(screen) {
      const known = hasColors(screen);
      const palette = known ? colors[screen.pixels ? schemeOf(screen.pixels, screen.box, colors) : exactSchemeOf(screen, colors)]! : {};
      return checkEach(spec, screen, rule.elements, (key) => {
        const reasons = new Set<string>();
        const causes = new Set<string>();
        let checked = 0;
        const skip = (why: string) => {
          reasons.add(why);
          return [];
        };
        const findings = rule.elements.flatMap((written) => {
          const result = find(spec, screen, written, key);
          if (result.state === 'absent' && spec.elements.get(written)!.optional) return [];
          if (!known) return skip('the capture has no screenshot');
          if (result.state !== 'found') return skip(result.why);
          const { name: id, box } = result.target;
          const element = result.target.element!;
          const wanted = colorFor(is, element);
          if (!wanted) return skip(`${id} is disabled`);
          if (element.seen.state !== 'whole') {
            if (element.seen.cause) causes.add(element.seen.cause);
            return skip(`${id} is ${whyNot(element.seen)}`);
          }
          const actual = colorOf(screen, element, part);
          if ('why' in actual) return skip(`${id}: ${actual.why}`);
          checked++;
          const problem = checkColor(id, part, actual.color, palette[wanted.token]!, wanted.token, wanted.state);
          return problem ? [{ rule: name, elements: { [id]: box }, message: rule.why ? `${problem.message} (${rule.why})` : problem.message, data: problem.data }] : [];
        });
        return { findings, complete: checked > 0 && !reasons.size, reasons, causes };
      });
    },
  };
}

/** The state an element is in, of those a colour can depend on. */
function stateOf(element: Element): State {
  if (isDisabled(element)) return 'disabled';
  return element.checked ? 'checked' : element.selected ? 'selected' : 'default';
}

/**
 * Elements in one state look different from those in the other, whatever the colours are: a selected chip and
 * the others. It needs an element of each state on the screen. Data: `between` the two, their `colors` and `states`.
 */
function toDiffersRule(spec: Spec, rule: SpecRule, name: string, { part, states }: Extract<Expectation, { check: 'differs' }>): Rule {
  return {
    name,
    check(screen) {
      if (!hasColors(screen)) return { findings: [], notChecked: 'the capture has no screenshot' };
      const seen: { id: string; state: State; color: number; box: Rect }[] = [];
      const reasons = new Set<string>();
      const causes = new Set<string>();
      for (const written of rule.elements) {
        const declared = spec.elements.get(written)!;
        const keys = repeatedOf(declared) ? keysOf(spec, screen, declared) : [''];
        for (const key of keys) {
          const found = find(spec, screen, written, key);
          if (found.state !== 'found') continue;
          const element = found.target.element!;
          const state = stateOf(element);
          if (!states.includes(state)) continue;
          if (element.seen.state !== 'whole') {
            if (element.seen.cause) causes.add(element.seen.cause);
            reasons.add(`${found.target.name} is ${whyNot(element.seen)}`);
            continue;
          }
          const read = colorOf(screen, element, part);
          if ('why' in read) reasons.add(`${found.target.name}: ${read.why}`);
          else seen.push({ id: found.target.name, state, color: read.color, box: element.box });
        }
      }
      const [a, b] = states.map((state) => seen.filter((entry) => entry.state === state)) as [typeof seen, typeof seen];
      if (!a.length || !b.length) {
        const missing = states.filter((_, i) => ![a, b][i]!.length).join(' and ');
        return { findings: [], notChecked: [...reasons, `nothing ${missing === 'default' ? 'in the default state' : missing} was in view`].join(', '), ...(causes.size ? { causes: [...causes] } : {}) };
      }
      const findings = b.flatMap((other) => {
        const alike = a.find((one) => !toldApart(one.color, other.color));
        if (!alike) return [];
        const message = `the ${part} of ${other.id} (${other.state}) is ${hex(other.color)}, too close to ${hex(alike.color)} of ${alike.id} (${alike.state}) to tell them apart`;
        return [{
          rule: name,
          elements: { [other.id]: other.box, [alike.id]: alike.box },
          message: rule.why ? `${message} (${rule.why})` : message,
          data: { part, between: [other.id, alike.id], states: [other.state, alike.state], colors: [hex(other.color), hex(alike.color)] },
        }];
      });
      return { findings };
    },
  };
}
