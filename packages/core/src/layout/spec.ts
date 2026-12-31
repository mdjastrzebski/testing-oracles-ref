import { readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { parse } from 'yaml';

import { NO_DESIGN, type Design } from './design.ts';
import { automaticChecks } from './rules/automatic.ts';
import { EDGES_OF, edges, same, type AlignEdge, type Arrangement, type Gap } from './rules/relations.ts';

/** The states of a control that can have a colour of their own. `default` is for all the others. */
const STATES = ['default', 'selected', 'checked', 'disabled'] as const;
export type State = (typeof STATES)[number];
export type ColorByState = { default: string } & Partial<Record<(typeof STATES)[number], string>>;

/** Parts of the phone's own UI. */
export const SYSTEM = ['$system.screen', '$system.header', '$system.tab-bar', '$system.keyboard'] as const;

/** An element of the app, as a spec declares it. */
export interface Declared {
  /** With its `$`, such as `$line.name`. */
  name: string;
  /** `{key}` in it stands for the part that differs between repeated elements. */
  testId: string;
  optional: boolean;
  /** Whether its content can be scrolled out of view. */
  scrolls: boolean;
  /** For a part of a repeated element, such as `$line` for `$line.name`. */
  owner?: string;
  /** For a part: what follows the owner's id and a dash, such as `name` in `cart-line-{key}-name`. */
  suffix?: string;
}

/** One thing that a rule asks for. */
export type Expectation =
  | { check: 'order'; arrangement: Arrangement }
  | { check: 'gap'; arrangement: Arrangement; gap: Gap }
  | { check: 'presence'; mode: 'one' | 'together' }
  | { check: 'align'; edge: AlignEdge }
  | { check: 'inside'; container: string }
  | { check: 'same'; what: keyof typeof same }
  | { check: 'min-size'; width: number; height: number }
  | { check: 'aspect-ratio'; ratio: number }
  | { check: 'color'; part: 'text' | 'background'; is: ColorByState }
  | { check: 'differs'; part: 'text' | 'background'; states: [State, State] }
  | { check: 'scales-with-text' };

export interface SpecRule {
  id: string;
  /** Names of elements, in the order the file lists them. */
  elements: string[];
  expectations: Expectation[];
  why?: string;
}

/** A change to an automatic check, on the screens of a spec. */
export interface AutomaticSetting {
  check: string;
  /** Names of the elements it is about. Without them it is about the whole screen. */
  on?: string[];
  enabled: boolean;
  limit?: number;
  /** What the file calls the limit: `min` or `allow`. */
  limitName?: string;
  why: string;
}

/** The checks with a limit that a spec can change, and what it is called: the least something must be, or the most that is allowed. */
const LIMITS: Record<string, { key: 'min' | 'allow'; of: 'length' | 'ratio' }> = {
  'touch-target': { key: 'min', of: 'length' },
  contrast: { key: 'min', of: 'ratio' },
  overlap: { key: 'allow', of: 'length' },
  'off-screen': { key: 'allow', of: 'length' },
};

/** `*.layout.yaml`, checked. See docs/layout-format.md for what each part means. */
export interface Spec {
  name: string;
  /** The elements that must all be visible for the spec to apply. */
  visible: string[];
  /** The elements of which none may be visible for it to apply. */
  absent: string[];
  /** For a spec of one state of a screen: the spec of the screen, which applies in every state. */
  stateOf?: string;
  elements: Map<string, Declared>;
  /** What it changes about the checks that run without a spec. */
  automatic: AutomaticSetting[];
  rules: SpecRule[];
}

export const isRepeated = ({ testId }: Declared) => testId.includes('{key}');

export function loadSpecs(dir: string, design: Design = NO_DESIGN): Spec[] {
  const specs = specFiles(dir).map((file) => parseSpec(readFileSync(join(dir, file), 'utf8'), basename(file), design));
  const twice = specs.find(({ name }, i) => specs.findIndex((other) => other.name === name) !== i);
  if (twice) throw new Error(`two spec files have the name "${twice.name}"`);
  for (const { name, stateOf } of specs) {
    if (stateOf === undefined) continue;
    const base = specs.find((other) => other.name === stateOf);
    if (!base) throw new Error(`${name}: state-of names "${stateOf}", and no spec has that name`);
    if (base.stateOf) throw new Error(`${name}: state-of names "${stateOf}", which is a state of "${base.stateOf}" itself`);
  }
  return specs;
}

export const specFiles = (dir: string) => readdirSync(dir).filter((file) => file.endsWith('.layout.yaml')).sort();

type Fields = Record<string, unknown>;
const isRecord = (value: unknown): value is Fields => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Parses a spec and refuses anything it does not know, so a typo is an error and not a rule that never runs. */
export function parseSpec(text: string, file: string, design: Design = NO_DESIGN): Spec {
  const failIn = (where: string) => (message: string): never => {
    throw new Error(`${file}: ${where}${message}`);
  };
  const fail = failIn('');

  const only = (value: Fields, known: readonly string[], complain: (message: string) => never) => {
    const unknown = Object.keys(value).filter((key) => !known.includes(key));
    if (unknown.length) complain(`does not know "${unknown.join('", "')}", only ${known.join(', ')}`);
  };

  let spec: unknown;
  try {
    spec = parse(text);
  } catch (error) {
    return fail((error as Error).message);
  }
  if (!isRecord(spec)) return fail('must be a map');
  only(spec, ['version', 'name', 'state-of', 'precondition', 'elements', 'automatic', 'rules'], fail);
  if (spec.version !== 0) fail(`needs "version: 0", got ${JSON.stringify(spec.version)}`);
  if (typeof spec.name !== 'string' || !spec.name) return fail('needs a "name"');
  // A spec is listed as not checked under its name, as the automatic checks are.
  if (automaticChecks(design).some(({ name }) => name === spec.name)) fail(`"${spec.name}" is the name of an automatic check, pick another name`);

  const elements = new Map<string, Declared>();
  if (!isRecord(spec.elements)) return fail('needs "elements"');
  for (const [key, value] of Object.entries(spec.elements)) {
    const complain = failIn(`${key}: `);
    const name = key.replace(/\?$/, '');
    if (!/^\$[a-z][\w-]*(\.[a-z][\w-]*)?$/i.test(name)) complain('an element is written as $name, or $name.part for a part of a repeated one');
    if (name.startsWith('$system.') || name === '$system') complain('$system is for parts of the phone');
    if (elements.has(name)) complain('is declared twice');
    const owner = name.includes('.') ? name.split('.')[0]! : undefined;
    if (owner) {
      // A part's test id is its owner's, a dash and the suffix.
      if (!isRecord(value) || 'test-id' in value) return complain('a part is declared by the end of its test id, as { test-id-suffix: "name" } for the owner\'s test id, a dash and "name"');
      only(value, ['test-id-suffix'], complain);
      const { 'test-id-suffix': suffix } = value;
      if (typeof suffix !== 'string' || !/^[\w-]+$/.test(suffix) || suffix.startsWith('-') || suffix.endsWith('-')) return complain('"test-id-suffix" must be letters, digits and dashes, as "quantity-value"');
      elements.set(name, { name, testId: '', optional: key.endsWith('?'), scrolls: false, owner, suffix });
      continue;
    }
    if (!isRecord(value)) return complain('needs { test-id: "…" }');
    only(value, ['test-id', 'scrolls'], complain);
    const { 'test-id': testId, scrolls = false } = value;
    if (typeof testId !== 'string' || !testId) return complain('needs a "test-id"');
    if (typeof scrolls !== 'boolean') return complain('"scrolls" must be true or false');
    if (testId.split('{key}').length > 2) complain('a test-id can have {key} only once');
    if (scrolls && testId.includes('{key}')) complain('"scrolls" is not supported for a repeated element, its test-id has {key}');
    const other = [...elements.values()].find((element) => element.testId === testId);
    if (other) complain(`has the same test-id as ${other.name}`);
    elements.set(name, { name, testId, optional: key.endsWith('?'), scrolls });
  }
  for (const part of elements.values()) {
    const { name, owner, suffix } = part;
    if (!owner || suffix === undefined) continue;
    const parent = elements.get(owner);
    if (!parent || parent.owner || !isRepeated(parent)) failIn(`${name}: `)(`needs ${owner} to be declared, with {key} in its test-id`);
    part.testId = `${parent!.testId}-${suffix}`;
    const other = [...elements.values()].find((element) => element !== part && element.testId === part.testId);
    if (other) failIn(`${name}: `)(`has the same test-id as ${other.name}`);
    // Otherwise "cart-line-p01-quantity-value" could be the part "value" of a line "p01-quantity".
    const clash = [...elements.values()].find((sibling) => sibling !== part && sibling.owner === owner && sibling.suffix!.endsWith(suffix));
    if (clash) failIn(`${name}: `)(`the test-id-suffix "${suffix}" ends the test-id-suffix "${clash.suffix}" of ${clash.name}, so an id could be a part of either`);
  }

  const stateOf = spec['state-of'];
  if (stateOf !== undefined && (typeof stateOf !== 'string' || !stateOf || stateOf === spec.name)) fail('"state-of" must be the name of another spec');

  const { precondition } = spec;
  if (!isRecord(precondition) || !('visible' in precondition)) return fail('needs "precondition: { visible: $element }"');
  only(precondition, ['visible', 'absent'], failIn('precondition: '));
  const markers = (key: 'visible' | 'absent') => {
    const listed = [precondition[key] ?? []].flat();
    if (key === 'visible' && !listed.length) fail('precondition: visible needs at least one element');
    return listed.map((name) => {
      if (typeof name !== 'string') return fail(`precondition: ${key} takes an element or a list of them`);
      const marker = elements.get(name) ?? fail(`precondition: ${name} is not declared under elements`);
      if (isRepeated(marker)) fail(`precondition: ${marker.name} is a repeated element`);
      return marker.name;
    });
  };
  const visible = markers('visible');
  const absent = markers('absent');
  const both = visible.find((name) => absent.includes(name));
  if (both) fail(`precondition: ${both} can't be both visible and absent`);

  const automatic = parseAutomatic(spec.automatic, elements, design, failIn('automatic: '), only);
  // A file can be there for its settings only.
  if (!isRecord(spec.rules ?? (automatic.length ? {} : undefined))) return fail('"rules" must be a map of ids to rules');
  const rules = Object.entries((spec.rules ?? {}) as Fields).map(([id, value]) => parseRule(id, value, elements, design, failIn(`${id}: `), only));
  return { name: spec.name, visible, absent, ...(typeof stateOf === 'string' ? { stateOf } : {}), elements, automatic, rules };
}

type Only = (value: Fields, known: readonly string[], complain: (message: string) => never) => void;

function parseAutomatic(value: unknown, elements: Map<string, Declared>, design: Design, fail: (message: string) => never, only: Only): AutomaticSetting[] {
  if (value === undefined) return [];
  if (!isRecord(value)) return fail('must be a map of checks to settings, such as { overlap: { enabled: false, why: "…" } }');
  const checks = automaticChecks(design).map(({ name }) => name);
  only(value, checks, fail);
  return Object.entries(value).flatMap(([check, asked]) => {
    const complain = (message: string) => fail(`${check}: ${message}`);
    const limit = LIMITS[check];
    const list = [asked].flat();
    if (!list.length) complain('needs a setting');
    const settings = list.map((item): AutomaticSetting => {
      if (!isRecord(item)) return complain(`must look like { enabled: false, why: "…" }`);
      only(item, ['on', 'enabled', ...(limit ? [limit.key] : []), 'why'], complain);
      const { enabled, why } = item;
      if (typeof why !== 'string' || !why.trim()) return complain('needs "why", which the report shows');
      if (enabled !== undefined && typeof enabled !== 'boolean') return complain('"enabled" must be true or false');
      const limited = limit !== undefined && limit.key in item;
      if (enabled === undefined && !limited) complain(`needs "enabled"${limit ? ` or "${limit.key}"` : ''}`);
      if (enabled === false && limited) complain(`can't be off and have "${limit.key}"`);
      const on = 'on' in item ? [item.on].flat() : undefined;
      if (on && !on.length) complain('"on" needs at least one element');
      for (const name of on ?? []) if (typeof name !== 'string' || !elements.has(name)) complain(`${typeof name === 'string' ? name : JSON.stringify(name)} is not declared under elements`);
      return {
        check,
        enabled: enabled !== false,
        ...(on ? { on: on as string[] } : {}),
        ...(limited ? { limit: limit.of === 'ratio' ? ratio(item[limit.key], complain) : lengthOf(item[limit.key], limit.key, design, complain), limitName: limit.key } : {}),
        why,
      };
    });
    if (settings.filter(({ on }) => !on).length > 1) complain('has two settings for the whole screen');
    const named = settings.flatMap(({ on = [] }) => on);
    const twice = named.find((name, i) => named.indexOf(name) !== i);
    if (twice) complain(`lists ${twice} twice`);
    return settings;
  });
}

function ratio(value: unknown, fail: (message: string) => never): number {
  return typeof value === 'number' && value >= 1 && value <= 21 ? value : fail('min must be a contrast from 1 to 21, such as 4.5');
}

function lengthOf(length: unknown, what: string, design: Design, fail: (message: string) => never): number {
  if (typeof length === 'number' && Number.isFinite(length) && length >= 0) return length;
  if (typeof length === 'string') return (Object.hasOwn(design.sizes, length) ? design.sizes[length] : undefined) ?? fail(`the design has no size "${length}"${Object.keys(design.sizes).length ? `, only ${Object.keys(design.sizes).join(', ')}` : ', as it has no size tokens at all'}`);
  return fail(`${what} must be a number of points or a size such as space.sm`);
}

const EXPECTS = ['align', 'inside', 'same', 'min-size', 'aspect-ratio', 'background', 'text-color', 'presence', 'scales-with-text'] as const;

function parseRule(
  id: string,
  value: unknown,
  elements: Map<string, Declared>,
  design: Design,
  fail: (message: string) => never,
  only: Only,
): SpecRule {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) fail('a rule id is written as words-with-dashes');
  if (!isRecord(value)) return fail('must look like { expect: $element, inside: $other }');
  const { why } = value;
  if (why !== undefined && typeof why !== 'string') fail('"why" must be text');

  const subjects = ['expect', 'column', 'row'].filter((key) => key in value);
  if (subjects.length !== 1) fail('needs exactly one of expect, column, row');
  const subject = subjects[0] as 'expect' | Arrangement;

  const reference = (name: unknown): string => {
    if (typeof name !== 'string' || !name.startsWith('$')) return fail(`${JSON.stringify(name)} is not an element; those start with $`);
    if (name.startsWith('$system.')) return (SYSTEM as readonly string[]).includes(name) ? name : fail(`there is no ${name}, only ${SYSTEM.join(', ')}`);
    return elements.has(name) ? name : fail(`${name} is not declared under elements`);
  };
  const list = [value[subject]].flat().map(reference);
  if (!list.length) fail(`${subject} needs at least one element`);
  if (new Set(list).size < list.length) fail('lists an element twice');
  const atLeast = (count: number, what: string) => {
    if (list.length < count) fail(`${what} needs at least ${count} elements`);
  };

  const size = (length: unknown, what: string) => lengthOf(length, what, design, fail);
  const gap = (asked: unknown): Gap => {
    if (asked === 'equal') asked = { equal: true };
    if (!isRecord(asked)) {
      const exact = size(asked, 'gap');
      return { min: exact, max: exact };
    }
    only(asked, ['min', 'max', 'equal'], fail);
    if (!Object.keys(asked).length) fail('gap needs min, max or equal');
    const result: Gap = {};
    if ('min' in asked) result.min = size(asked.min, 'gap.min');
    if ('max' in asked) result.max = size(asked.max, 'gap.max');
    if (result.min !== undefined && result.max !== undefined && result.min > result.max) fail('gap.min cannot exceed gap.max');
    if ('equal' in asked) {
      if (asked.equal !== true) fail('gap.equal must be true');
      atLeast(3, 'equal gap');
      result.equal = true;
    }
    return result;
  };
  const edge = (allowed: readonly string[]): AlignEdge => {
    const { align } = value;
    if (align === 'baseline') fail('"align: baseline" is not supported yet');
    return allowed.includes(align as string) ? (align as AlignEdge) : fail(`align must be ${allowed.join(', ')}, got ${JSON.stringify(align)}`);
  };
  const color = (is: unknown, what: string): ColorByState => {
    const states = isRecord(is) ? is : { default: is };
    const unknown = Object.keys(states).filter((state) => !(STATES as readonly string[]).includes(state));
    if (unknown.length) fail(`${what} does not know the state "${unknown.join('", "')}", only ${STATES.join(', ')}`);
    if (states.default === undefined) fail(`${what} needs a "default" colour`);
    return Object.fromEntries(
      Object.entries(states).map(([state, token]) => {
        if (typeof token !== 'string' || !token.startsWith('color.')) return fail(`${what} must be a colour such as color.primary, got ${JSON.stringify(token)}`);
        const name = token.slice('color.'.length);
        if (!Object.keys(design.colors).length) fail(`the design has no colour "${name}", as it has no colour tokens at all`);
        for (const [scheme, colors] of Object.entries(design.colors)) if (!Object.hasOwn(colors, name)) fail(`${scheme} has no colour "${name}"`);
        return [state, name];
      }),
    ) as ColorByState;
  };

  const expectations: Expectation[] = [];
  if (subject !== 'expect') {
    only(value, [subject, 'align', 'gap', 'why'], fail);
    atLeast(2, subject);
    expectations.push({ check: 'order', arrangement: subject });
    if ('align' in value) expectations.push({ check: 'align', edge: edge(EDGES_OF[subject]) });
    if ('gap' in value) expectations.push({ check: 'gap', arrangement: subject, gap: gap(value.gap) });
  } else {
    only(value, ['expect', ...EXPECTS, 'why'], fail);
    const asked = EXPECTS.filter((key) => key in value);
    if (!asked.length) fail(`needs at least one of ${EXPECTS.join(', ')}`);
    for (const what of asked) {
      const asks = value[what];
      switch (what) {
        case 'presence':
          atLeast(2, what);
          if (asks !== 'one' && asks !== 'together') return fail('presence must be one or together');
          expectations.push({ check: what, mode: asks });
          break;
        case 'align':
          atLeast(2, what);
          expectations.push({ check: what, edge: edge(Object.keys(edges)) });
          break;
        case 'inside': {
          const container = reference(asks);
          if (list.includes(container)) fail(`${container} can't be inside itself`);
          expectations.push({ check: what, container });
          break;
        }
        case 'same':
          atLeast(2, what);
          if (!Object.hasOwn(same, asks as string)) fail(`same must be ${Object.keys(same).join(' or ')}`);
          expectations.push({ check: what, what: asks as keyof typeof same });
          break;
        case 'min-size': {
          const sides = isRecord(asks) ? asks : { width: asks, height: asks };
          only(sides, ['width', 'height'], fail);
          if (!('width' in sides || 'height' in sides)) fail('min-size needs a width or a height, or one size for both');
          // A side that is left out has no minimum; one that is written must be a real length, so `null` is an error.
          const side = (key: 'width' | 'height') => (key in sides ? size(sides[key], key) : 0);
          expectations.push({ check: what, width: side('width'), height: side('height') });
          break;
        }
        case 'scales-with-text':
          if (asks !== true) return fail('scales-with-text must be true');
          if (list.some((name) => name.startsWith('$system.'))) fail(`${what} can't be checked on parts of the phone`);
          expectations.push({ check: what });
          break;
        case 'aspect-ratio':
          if (typeof asks !== 'number' || !Number.isFinite(asks) || asks <= 0) return fail('aspect-ratio must be width divided by height, such as 1');
          expectations.push({ check: what, ratio: asks });
          break;
        default: {
          const part = what === 'background' ? what : 'text';
          if (isRecord(asks) && 'differs-by-state' in asks) {
            only(asks, ['differs-by-state'], fail);
            const states = asks['differs-by-state'];
            if (!Array.isArray(states) || states.length !== 2 || states[0] === states[1] || !states.every((state) => (STATES as readonly unknown[]).includes(state))) {
              fail(`${what}: differs-by-state needs two of ${STATES.join(', ')}`);
            }
            expectations.push({ check: 'differs', part, states: states as [State, State] });
          } else expectations.push({ check: 'color', part, is: color(asks, what) });
          if (list.some((name) => name.startsWith('$system.'))) fail(`${what} can't be checked on parts of the phone`);
        }
      }
    }
  }

  const container = expectations.flatMap((expectation) => (expectation.check === 'inside' ? [expectation.container] : []));
  const repeated = new Set([...list, ...container].flatMap((name) => repeatedOf(elements.get(name)) ?? []));
  if (repeated.size > 1) fail(`can't mix the repeated elements ${[...repeated].join(' and ')}`);
  return { id, elements: list, expectations, ...(why ? { why } : {}) };
}

/** The repeated element that a name is about: itself, or the one it is a part of. */
export const repeatedOf = (element: Declared | undefined) => element?.owner ?? (element && isRepeated(element) ? element.name : undefined);
