import { readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { parse } from 'yaml';

import type { Rect } from './capture/format.ts';
import { colorsIn, schemeOf, withoutEdges } from './colors.ts';
import type { Design } from './design.ts';
import { checkColor, colorRelations, relations, type Named } from './rules/relations.ts';
import type { Rule } from './rules/rule.ts';
import { drawnOn, isControl, isDisabled, isEmpty, overlap, whyNotSeen, type Element, type Screen } from './screen.ts';

/** The states of a control that can have a colour of their own. `default` is for all the others. */
const STATES = ['default', 'selected', 'checked', 'disabled'] as const;
type ColorByState = Partial<Record<(typeof STATES)[number], string>>;

/** One line of a spec: a relation, the elements it is about, and its settings. */
interface SpecRule {
  relation: string;
  elements: string[];
  settings: Record<string, number>;
  /** For a rule about a colour: its name in the design tokens, or one for each state. */
  is?: string | ColorByState;
  why?: string;
}

/** `*.layout.yaml`, checked. `each` holds the rules for repeated elements, by the pattern of their ids. */
export interface Spec {
  screen: string;
  when: string;
  rules: SpecRule[];
  each: Record<string, SpecRule[]>;
}

export function loadSpecs(dir: string): Spec[] {
  return readdirSync(dir)
    .filter((file) => file.endsWith('.layout.yaml'))
    .sort()
    .map((file) => parseSpec(readFileSync(join(dir, file), 'utf8'), basename(file)));
}

/** Parses a spec and refuses anything it does not know, so a typo is an error and not a rule that never runs. */
export function parseSpec(text: string, file: string): Spec {
  const fail = (message: string): never => {
    throw new Error(`${file}: ${message}`);
  };
  const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

  function rule(value: unknown): SpecRule {
    if (!isRecord(value)) return fail(`a rule must look like "- stacked: [a, b]", got ${JSON.stringify(value)}`);
    const { why, ...rest } = value;
    const known = { ...relations, ...colorRelations };
    const names = Object.keys(rest).filter((key) => Object.hasOwn(known, key));
    const name = names[0];
    if (!name || names.length > 1) {
      return fail(`a rule needs exactly one of ${Object.keys(known).join(', ')}, got ${JSON.stringify(value)}`);
    }
    const { [name]: elements, ...settings } = rest;
    const relation = known[name]!;
    if (!Array.isArray(elements) || !elements.every((element) => typeof element === 'string')) {
      return fail(`${name} needs a list of elements`);
    }
    const least = relation.elements === 'one or more' ? 1 : 2;
    if (elements.length < least || (relation.elements === 'two' && elements.length > 2)) {
      return fail(`${name} takes ${relation.elements} elements, got ${elements.length}`);
    }
    if (why !== undefined && typeof why !== 'string') fail(`why must be text`);
    const reason = why ? { why: why as string } : {};
    if ('color' in relation) {
      const { is, ...others } = settings;
      if (Object.keys(others).length) fail(`${name} does not know "${Object.keys(others).join('", "')}"`);
      if (isRecord(is)) {
        const states = Object.keys(is).filter((state) => !(STATES as readonly string[]).includes(state));
        if (states.length) fail(`${name} does not know the state "${states.join('", "')}", only ${STATES.join(', ')}`);
        if (!is.default) fail(`${name} needs a "default" colour`);
      }
      if (typeof is !== 'string' && !(isRecord(is) && Object.values(is).every((color) => typeof color === 'string'))) {
        return fail(`${name} needs "is", the name of a colour, or one for each state`);
      }
      return { relation: name, elements, settings: {}, is: is as string | ColorByState, ...reason };
    }
    const allowed = [...(relation.settings ?? []), ...(relation.optional ?? [])];
    for (const [key, setting] of Object.entries(settings)) {
      if (!allowed.includes(key)) fail(`${name} does not know "${key}"`);
      if (typeof setting !== 'number') fail(`${key} of ${name} must be a number of points`);
    }
    for (const key of relation.settings ?? []) if (!(key in settings)) fail(`${name} needs "${key}"`);
    return { relation: name, elements, settings: settings as Record<string, number>, ...reason };
  }

  const list = (value: unknown, where: string) => (Array.isArray(value) ? value.map(rule) : fail(`${where} must be a list`));

  const spec: unknown = parse(text);
  if (!isRecord(spec)) return fail('must be a map with screen, when and rules');
  const { screen, when, rules = [], each = {}, ...unknown } = spec;
  if (Object.keys(unknown).length) fail(`does not know "${Object.keys(unknown).join('", "')}"`);
  if (typeof screen !== 'string' || typeof when !== 'string') return fail('needs "screen" and "when"');
  if (!isRecord(each)) return fail('"each" must map id patterns to rules');
  return {
    screen,
    when,
    rules: list(rules, 'rules'),
    each: Object.fromEntries(Object.entries(each).map(([pattern, value]) => [pattern, list(value, pattern)])),
  };
}

/** Whether a screen is the one the spec is about: its `when` element is there, and on-screen. */
export function appliesTo(spec: Spec, screen: Screen): boolean {
  return screen.elements.some(({ id, box }) => id === spec.when && !isEmpty(box) && overlap(box, screen.box) > 0);
}

/** The rules of a spec, ready to check like the generic ones. */
export function specRules(spec: Spec, design: Design): Rule[] {
  const toRule = (scope: string, rule: SpecRule, owners: (screen: Screen) => string[]) =>
    rule.is ? toColorRule(scope, rule, rule.is, owners, design) : toLayoutRule(scope, rule, owners);
  return [
    ...spec.rules.map((rule) => toRule(spec.screen, rule, () => [''])),
    ...Object.entries(spec.each).flatMap(([pattern, rules]) =>
      rules.map((rule) => toRule(`${spec.screen}: ${pattern}`, rule, (screen) => instances(screen, pattern))),
    ),
  ];
}

/**
 * The repeated elements a pattern such as `cart-line-*` stands for. The ids of
 * their parts match it too (`cart-line-p13-name`), so only ids that do not
 * extend another match count.
 */
function instances(screen: Screen, pattern: string): string[] {
  const regex = new RegExp(`^${pattern.split('*').map((part) => part.replace(/[^\w-]/g, '\\$&')).join('.+')}$`);
  const ids = [...new Set(screen.elements.flatMap(({ id }) => (id && regex.test(id) ? [id] : [])))];
  return ids.filter((id) => !ids.some((other) => other !== id && id.startsWith(`${other}-`)));
}

/** The colour a spec wants in the state an element is in, if any. What is disabled is often faded, so it needs a colour of its own. */
function colorFor(is: string | ColorByState, element: Element | undefined): { token: string; state?: string } | undefined {
  const byState = typeof is === 'string' ? { default: is } : is;
  if (element && isDisabled(element)) return byState.disabled ? { token: byState.disabled, state: 'disabled' } : undefined;
  for (const state of ['checked', 'selected'] as const) if (element?.[state] && byState[state]) return { token: byState[state], state };
  return { token: byState.default! };
}

function toColorRule(scope: string, rule: SpecRule, is: string | ColorByState, owners: (screen: Screen) => string[], { colors }: Design): Rule {
  const name = `${scope}: ${rule.relation} [${rule.elements.join(', ')}] is ${typeof is === 'string' ? is : Object.entries(is).map(([state, token]) => `${token} (${state})`).join(', ')}`;
  const { color: part } = colorRelations[rule.relation]!;
  for (const [scheme, tokens] of Object.entries(colors)) {
    for (const token of typeof is === 'string' ? [is] : Object.values(is)) {
      if (tokens[token] === undefined) throw new Error(`${name}: ${scheme} has no colour "${token}"`);
    }
  }
  return {
    name,
    check(screen) {
      const { pixels } = screen;
      if (!pixels) return { findings: [], notChecked: 'the capture has no screenshot' };
      const palette = colors[schemeOf(pixels, screen.box, colors)]!;
      const reasons = new Set<string>();
      let checked = 0;
      const findings = owners(screen).flatMap((owner) =>
        rule.elements.flatMap((written) => {
          const target = resolve(screen, written.replace(/\?$/, ''), owner);
          if (!('box' in target)) {
            if (target.hidden || !written.endsWith('?')) reasons.add(target.missing ?? `${target.hidden} is scrolled away`);
            return [];
          }
          // Only controls have states. `size-*` also finds the text `size-error`, for example.
          if (typeof is !== 'string' && target.element && !isControl(target.element)) return [];
          const wanted = colorFor(is, target.element);
          if (!wanted) {
            reasons.add(`${target.name} is disabled`);
            return [];
          }
          const hidden = target.element && whyNotSeen(screen, target.element);
          const box = target.element && isControl(target.element) ? withoutEdges(target.box) : target.box;
          // A button can fill more of a bar than the bar itself does.
          const onTop = part === 'background' && target.element ? drawnOn(screen, target.element).map((other) => other.box) : [];
          const actual = hidden ? undefined : colorsIn(pixels, box, onTop)?.[part];
          if (actual === undefined) {
            reasons.add(`${target.name}: ${hidden ?? 'it has no plain background'}`);
            return [];
          }
          checked++;
          const called = wanted.state ? `${target.name} (${wanted.state})` : target.name;
          const message = checkColor(called, part, actual, palette[wanted.token]!, wanted.token);
          return message ? [{ rule: name, elements: { [target.name]: target.box }, message: rule.why ? `${message} (${rule.why})` : message }] : [];
        }),
      );
      return checked ? { findings } : { findings, notChecked: [...reasons].join(', ') || 'none of its elements were on the screen' };
    },
  };
}

function toLayoutRule(scope: string, rule: SpecRule, owners: (screen: Screen) => string[]): Rule {
  const name = `${scope}: ${rule.relation} [${rule.elements.join(', ')}]`;
  return {
    name,
    check(screen) {
      const relation = relations[rule.relation]!;
      const missing = new Set<string>();
      const hidden = new Set<string>();
      let checked = 0;
      const findings = owners(screen).flatMap((owner) => {
        const found: Named[] = [];
        let complete = true;
        for (const element of rule.elements) {
          const optional = element.endsWith('?');
          const target = resolve(screen, optional ? element.slice(0, -1) : element, owner);
          if ('box' in target && !(relation.sizes && target.cut)) found.push(target);
          else if ('box' in target || target.hidden) {
            hidden.add(`${'box' in target ? target.name : target.hidden} is scrolled away`);
            complete = false;
          } else if (!optional) {
            missing.add(target.missing!);
            complete = false;
          }
        }
        const least = relation.elements === 'one or more' ? 1 : 2;
        if (!complete || found.length < least) return [];
        checked++;
        return relation.check(found, rule.settings).map((message) => ({
          rule: name,
          elements: Object.fromEntries(found.map((element) => [element.name, element.box])),
          message: rule.why ? `${message} (${rule.why})` : message,
        }));
      });
      if (missing.size) return { findings, notChecked: [...missing].join(', ') };
      // Of a long list, only some rows are in view. The others are checked on another screen, or never existed.
      if (!checked) return { findings, notChecked: [...hidden].join(', ') || 'none of its elements were on the screen' };
      return { findings };
    },
  };
}

/** Finds an element by what the spec calls it, or says why it can't. `owner` is the repeated element, if any. */
function resolve(screen: Screen, name: string, owner: string): (Named & { cut?: boolean; element?: Element }) | { missing?: string; hidden?: string } {
  const regions: Record<string, Rect | undefined> = {
    $screen: screen.box,
    $header: screen.header,
    '$tab-bar': screen.tabBar,
    $keyboard: screen.keyboard,
  };
  if (name.startsWith('$') && name !== '$self') {
    if (!(name in regions)) throw new Error(`there is no area called ${name}; use ${Object.keys(regions).join(', ')} or $self`);
    const box = regions[name];
    return box ? { name, box } : { missing: `no ${name}` };
  }
  // Inside `each`, `/name` is an element of the screen and not a part of the repeated one.
  const id = name.startsWith('/') ? name.slice(1) : name === '$self' ? owner : owner ? `${owner}-${name}` : name;
  const matches = screen.elements.filter((element) => element.id === id);
  if (matches.length > 1) return { missing: `${matches.length} elements are called ${id}` };
  const match = matches[0];
  if (!match) return { missing: `no ${id}` };
  if (isEmpty(match.box)) return { hidden: id };
  return { name: id, box: match.box, cut: Boolean(match.cut?.width || match.cut?.height), element: match };
}
