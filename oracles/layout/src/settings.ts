import { fingerprint, type Finding, type Limits, type Result, type Rule } from './rules/rule.ts';
import { drawnOn, isAncestor, type Element, type Screen } from './screen.ts';
import { appliesTo, elementsNamed } from './spec-rules.ts';
import type { AutomaticSetting, Spec } from './spec.ts';

/** A setting of a spec that applies to a screen, with the elements there it is about. Without `on`, it is about them all. */
interface Active {
  spec: Spec;
  setting: AutomaticSetting;
  on?: Set<Element>;
}

/** What a setting did in a run, so that a report shows every check that was loosened. */
export interface Adjustment {
  spec: string;
  check: string;
  /** What it changed, such as `off for $pin` or `min 20`. */
  change: string;
  why: string;
  screens: number;
  /** How many findings there would be without it. */
  heldBack: number;
}

/** The settings for the automatic checks that the specs of a screen make, and the specs that contradict each other. */
export function settingsOn(screen: Screen, specs: Spec[]): { active: Active[]; errors: string[] } {
  const applied = specs.filter((spec) => spec.automatic.length && appliesTo(spec, screen));
  // The spec of a state knows more than the one of the whole screen.
  const ordered = [...applied].sort((a, b) => Number(Boolean(b.stateOf)) - Number(Boolean(a.stateOf)));
  const active = ordered.flatMap((spec) => spec.automatic.map((setting): Active => ({ spec, setting, ...(setting.on ? { on: covered(spec, screen, setting.on) } : {}) })));
  const errors = active.flatMap((a, i) =>
    active.slice(i + 1).flatMap((b) =>
      a.spec !== b.spec && !a.on && !b.on && a.setting.check === b.setting.check && a.spec.stateOf !== b.spec.name
        ? [`${a.setting.check} is set by both ${a.spec.name} and ${b.spec.name} on one screen; keep one of them, or say "on" which elements each is about`]
        : [],
    ),
  );
  return { active, errors };
}

/** The elements with these names, and what is in them or drawn on them, such as the label of a map pin. */
function covered(spec: Spec, screen: Screen, names: string[]): Set<Element> {
  const named = names.flatMap((name) => elementsNamed(spec, screen, name));
  return new Set(
    named.flatMap((element) => [
      element,
      ...screen.elements.filter((other) => isAncestor(element, other)),
      ...(element.kind === 'scroll-area' ? [] : drawnOn(screen, element).filter(({ scroller }) => scroller === element.scroller)),
    ]),
  );
}

/** The setting that decides for these elements: one that is about one of them, before one for the whole screen. */
function decides(active: Active[], elements: Element[]): AutomaticSetting | undefined {
  const own = active.filter(({ on }) => on && elements.some((element) => on.has(element)));
  // Two elements can have a setting each. Turning a check off then says the most.
  return (own.find(({ setting }) => !setting.enabled) ?? own[0] ?? active.find(({ on }) => !on))?.setting;
}

const limitsOf = (active: Active[]): Limits => ({
  enabled: (...elements) => decides(active, elements)?.enabled ?? true,
  limit: (fallback, ...elements) => decides(active, elements)?.limit ?? fallback,
});

/** Runs an automatic check on a screen with the settings of its specs. `held` are the findings each setting took away. */
export function runWithSettings(rule: Rule, screen: Screen, all: Active[]): { result: Result; held: { active: Active; findings: Finding[] }[] } {
  const active = all.filter(({ setting }) => setting.check === rule.name);
  if (!active.length) return { result: rule.check(screen), held: [] };
  const checkWith = (settings: Active[]): Result => {
    const whole = settings.find(({ on }) => !on);
    const off = whole && !whole.setting.enabled && !settings.some(({ on, setting }) => on && setting.enabled);
    return off ? { findings: [], notChecked: `turned off in ${whole.spec.name}: ${whole.setting.why}` } : rule.check(screen, limitsOf(settings));
  };
  const result = checkWith(active);
  const left = new Set(result.findings.map(fingerprint));
  return {
    result,
    held: active.map((one) => ({ active: one, findings: checkWith(active.filter((other) => other !== one)).findings.filter((finding) => !left.has(fingerprint(finding))) })),
  };
}

/** Collects what settings did over a run. */
export function adjustments() {
  const seen = new Map<AutomaticSetting, { spec: Spec; screens: number; held: Set<string> }>();
  return {
    add({ active: { spec, setting }, findings }: { active: Active; findings: Finding[] }) {
      const entry = seen.get(setting) ?? { spec, screens: 0, held: new Set<string>() };
      entry.screens++;
      for (const finding of findings) entry.held.add(fingerprint(finding));
      seen.set(setting, entry);
    },
    list: (): Adjustment[] =>
      [...seen].map(([{ check, why, ...setting }, { spec, screens, held }]) => ({ spec: spec.name, check, change: describe(setting), why, screens, heldBack: held.size })),
  };
}

const describe = ({ enabled, limit, limitName, on }: Omit<AutomaticSetting, 'check' | 'why'>) =>
  `${!enabled ? 'off' : limit === undefined ? 'on' : `${limitName} ${limit}`}${on ? ` for ${on.join(', ')}` : ''}`;
