import { fingerprint, type Finding, type Limits, type Result, type Rule } from './rules/rule.ts';
import { drawnOn, drawnOnCorner, nameOf, type Element, type Screen } from './screen.ts';
import { appliesTo, elementsNamed } from './spec-rules.ts';
import type { AutomaticSetting, Spec } from './spec.ts';

/** A setting of a spec that applies to a screen, with the elements there it is about and how deep they are in the ones it names. Without `on`, it is about them all. */
interface Active {
  spec: Spec;
  setting: AutomaticSetting;
  on?: Map<Element, number>;
}

/** What a setting did in a run, so that a report shows every check that was loosened. */
export interface Adjustment {
  spec: string;
  check: string;
  /** What it changed, such as `off for $pin` or `min 20`. */
  change: string;
  why: string;
  screens: number;
  /** The findings there would be without it, each once, as on the first screen that had it. */
  heldBack: Finding[];
}

/** The settings for the automatic checks that the specs of a screen make, and the specs that contradict each other. */
export function settingsOn(screen: Screen, specs: Spec[]): { active: Active[]; errors: string[] } {
  const applied = specs.filter((spec) => spec.automatic.length && appliesTo(spec, screen));
  // The spec of a state knows more than the one of the whole screen.
  const ordered = [...applied].sort((a, b) => Number(Boolean(b.stateOf)) - Number(Boolean(a.stateOf)));
  const active = ordered.flatMap((spec) => spec.automatic.map((setting): Active => ({ spec, setting, ...(setting.on ? { on: covered(spec, screen, setting.on) } : {}) })));
  const errors = active.flatMap((a, i) =>
    active.slice(i + 1).flatMap((b) => {
      const same = a.setting.enabled === b.setting.enabled && a.setting.limit === b.setting.limit;
      if (a.spec === b.spec || a.setting.check !== b.setting.check || a.spec.stateOf === b.spec.name || same) return [];
      const about = !a.on && !b.on ? 'the whole screen' : [...(a.on ?? [])].find(([element, depth]) => b.on?.get(element) === depth && isClosest(active, a, element, depth))?.[0];
      if (!about) return [];
      return [`${a.setting.check} is set differently for ${typeof about === 'string' ? about : nameOf(about)} by ${a.spec.name} and ${b.spec.name}; keep one of them`];
    }),
  );
  return { active, errors };
}

/** Whether no setting for the same check is closer to an element, so that this one decides. */
const isClosest = (active: Active[], { setting }: Active, element: Element, depth: number) =>
  !active.some((other) => other.setting.check === setting.check && (other.on?.get(element) ?? Infinity) < depth);

/**
 * How far something is from an element that is listed next to it and that it is drawn on: less than from their parent,
 * so between 0 and 1. The smallest one is the closest, as it is the inner one. Of two with the same size, it is the
 * one on top, which comes last.
 */
function depthBeside(screen: Screen, element: Element): number {
  const area = ({ box }: Element) => box.width * box.height;
  const siblings = screen.elements.filter(({ parent }) => parent === element.parent).reverse().sort((a, b) => area(a) - area(b));
  return (siblings.indexOf(element) + 1) / (siblings.length + 1);
}

/**
 * The elements with these names, and what is in them or on them, such as the label of a map pin, with how deep it is.
 * iOS can list what is in a plain view next to it, so that counts too. What is in a container of its own, such as a
 * dialog over a photo, does not.
 */
function covered(spec: Spec, screen: Screen, names: string[]): Map<Element, number> {
  const depths = new Map<Element, number>();
  const add = (element: Element, depth: number) => depths.set(element, Math.min(depth, depths.get(element) ?? Infinity));
  for (const element of names.flatMap((name) => elementsNamed(spec, screen, name))) {
    const onIt = element.kind === 'scroll-area' ? [] : [...drawnOnCorner(screen, element), ...drawnOn(screen, element)];
    const beside = onIt.filter(({ parent }) => parent === element.parent);
    const besideDepth = beside.length ? depthBeside(screen, element) : 0;
    add(element, 0);
    for (const other of screen.elements) {
      const depth = depthIn(element, other);
      const on = depth ? undefined : beside.find((one) => one === other || depthIn(one, other));
      if (depth) add(other, depth);
      else if (on) add(other, (depthIn(on, other) ?? 0) + besideDepth);
    }
  }
  return depths;
}

function depthIn(ancestor: Element, element: Element): number | undefined {
  let depth = 1;
  for (let e = element.parent; e; e = e.parent, depth++) if (e === ancestor) return depth;
  return undefined;
}

/**
 * The setting that decides for these elements. For each it is the one that names it, or else the closest element around
 * it; of two that are as close, the one of a state's spec, which comes first. A setting for the whole screen is last.
 * A pair can have a setting for each. Then the check is off when one says so, and else the largest limit counts.
 */
function decides(active: Active[], elements: Element[]): Active | undefined {
  const own = elements.flatMap((element) => active.filter(({ on }) => on?.has(element)).sort((a, b) => a.on!.get(element)! - b.on!.get(element)!)[0] ?? []);
  return own.find(({ setting }) => !setting.enabled) ?? own.sort((a, b) => (b.setting.limit ?? 0) - (a.setting.limit ?? 0))[0] ?? active.find(({ on }) => !on);
}

const limitsOf = (active: Active[]): Limits => ({
  enabled: (...elements) => decides(active, elements)?.setting.enabled ?? true,
  limit: (fallback, ...elements) => decides(active, elements)?.setting.limit ?? fallback,
});

/** Runs an automatic check on a screen with the settings of its specs. `held` are the findings each setting took away. */
export function runWithSettings(rule: Rule, screen: Screen, all: Active[]): { result: Result; held: { active: Active; findings: Finding[] }[] } {
  const active = all.filter(({ setting }) => setting.check === rule.name);
  const usual = rule.check(screen);
  if (!active.length) return { result: usual, held: [] };
  const whole = active.find(({ on }) => !on);
  const off = whole && !whole.setting.enabled && !active.some(({ on, setting }) => on?.size && setting.enabled);
  const result = off ? { findings: [], notChecked: `turned off in ${whole.spec.name}: ${whole.setting.why}` } : rule.check(screen, limitsOf(active));
  // Two elements can go by one name, such as buttons without a test id. The boxes in a finding are those of its elements.
  const same = (a: Finding, b: Finding) => fingerprint(a) === fingerprint(b) && Object.values(b.elements).every((box, i) => box === Object.values(a.elements)[i]);
  const lost = usual.findings
    .filter((finding) => !result.findings.some((other) => same(finding, other)))
    .map((finding) => {
      const about = Object.entries(finding.elements).flatMap(([name, box]) => {
        const own = screen.elements.filter((element) => element.box === box);
        // A row of a table goes by the name of its label, with the box of its value.
        return [...own, ...screen.elements.filter((element) => nameOf(element) === name && own.some(({ parent }) => parent === element.parent) && !own.some((one) => nameOf(one) === name))];
      });
      return { finding, by: decides(active, about) ?? active[0]! };
    });
  return { result, held: active.map((one) => ({ active: one, findings: lost.filter(({ by }) => by === one).map(({ finding }) => finding) })) };
}

/** Collects what settings did over a run. */
export function adjustments() {
  const seen = new Map<AutomaticSetting, { spec: Spec; screens: number; held: Map<string, Finding> }>();
  return {
    add({ active: { spec, setting }, findings }: { active: Active; findings: Finding[] }) {
      const entry = seen.get(setting) ?? { spec, screens: 0, held: new Map<string, Finding>() };
      entry.screens++;
      for (const finding of findings) {
        const key = fingerprint(finding);
        if (!entry.held.has(key)) entry.held.set(key, finding);
      }
      seen.set(setting, entry);
    },
    list: (): Adjustment[] =>
      [...seen].map(([{ check, why, ...setting }, { spec, screens, held }]) => ({ spec: spec.name, check, change: describe(setting), why, screens, heldBack: [...held.values()] })),
  };
}

const describe = ({ enabled, limit, limitName, on }: Omit<AutomaticSetting, 'check' | 'why'>) =>
  `${!enabled ? 'off' : limit === undefined ? 'on' : `${limitName} ${limit}`}${on ? ` for ${on.join(', ')}` : ''}`;
