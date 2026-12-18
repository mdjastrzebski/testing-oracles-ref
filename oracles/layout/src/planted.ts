import { readFileSync } from 'node:fs';
import { parse } from 'yaml';

import { fingerprint, type ReportedFinding, type RunReport } from './check.ts';
import type { FindingValue } from './rules/rule.ts';

/** Findings of a rule on an element. `rule` is the start of its name, and `*` in `on` is any text. */
interface Match {
  rule: string;
  on: string;
  /** Fields of the finding's data that must have these values. A map needs only the fields it lists, a list must be equal, `*` in a text is any text. */
  data?: Record<string, FindingValue>;
}

/** A bug that was planted in the app on purpose. See planted.yaml for the fields. */
export interface PlantedBug {
  what: string;
  kind: string;
  'not-on'?: string[];
  'found-by': Match[];
  explains?: Match[];
}

export type PlantedBugs = Record<string, PlantedBug>;

export function loadPlanted(file = new URL('../planted.yaml', import.meta.url).pathname): PlantedBugs {
  const bugs = parse(readFileSync(file, 'utf8')) as PlantedBugs;
  for (const [id, bug] of Object.entries(bugs)) {
    for (const match of [...bug['found-by'], ...(bug.explains ?? [])]) {
      // A field this does not know, such as the old `saying`, would match every finding.
      const unknown = Object.keys(match).filter((key) => !['rule', 'on', 'data'].includes(key));
      if (unknown.length) throw new Error(`${file}: ${id}: a match does not know "${unknown.join('", "')}", only rule, on, data`);
    }
  }
  return bugs;
}

export interface Detection {
  /** The bugs that can show on this platform, with the first finding that proves each. Without one, the bug was missed. */
  bugs: { id: string; bug: PlantedBug; proof?: ReportedFinding }[];
  /** Bugs that were on, and do not show on this platform. */
  notShown: string[];
  /** Findings on the app without planted bugs. */
  falseAlarms: ReportedFinding[];
  /** Findings with the bugs on that no bug explains, and that are no known false alarm. */
  unexpected: ReportedFinding[];
}

/**
 * Which planted bugs the oracle found. A bug counts only when a finding is
 * about that bug. A finding that is there without the bugs too proves nothing.
 */
export function detect(withBugs: RunReport, withoutBugs: RunReport, planted: PlantedBugs, platform: string | undefined): Detection {
  for (const id of withBugs.bugs) if (!planted[id]) throw new Error(`planted.yaml does not have the bug "${id}"`);
  if (withoutBugs.bugs.length) throw new Error(`the run without bugs had bugs on: ${withoutBugs.bugs.join(', ')}`);

  const alarms = new Set(withoutBugs.findings.map(fingerprint));
  const findings = withBugs.findings.filter((finding) => !alarms.has(fingerprint(finding)));
  const on = withBugs.bugs.map((id) => ({ id, bug: planted[id]! }));
  const shows = ({ bug }: { bug: PlantedBug }) => !platform || !bug['not-on']?.includes(platform);
  return {
    bugs: on.filter(shows).map(({ id, bug }) => {
      for (const finding of findings) {
        const said = matching(finding, bug['found-by']);
        // The proof says what proved it, which may be what a later screen said.
        if (said !== undefined) return { id, bug, proof: { ...finding, ...said } };
      }
      return { id, bug };
    }),
    notShown: on.filter((entry) => !shows(entry)).map(({ id }) => id),
    falseAlarms: withoutBugs.findings,
    unexpected: findings.filter((finding) => !on.some(({ bug }) => matching(finding, [...bug['found-by'], ...(bug.explains ?? [])]) !== undefined)),
  };
}

/** What the finding said and measured on the first screen that one of the matches is about. The order of the screens must not decide whether `data` matches. */
const matching = (finding: ReportedFinding, any: Match[]) =>
  finding.variants.find(({ data }) =>
    any.some((match) => finding.rule.startsWith(match.rule) && Object.keys(finding.elements).some((name) => glob(match.on).test(name)) && fits(data, match.data ?? {})),
  );

/** Whether a value has what a match asks for. */
function fits(value: FindingValue | undefined, asked: FindingValue): boolean {
  if (value === undefined) return false;
  if (typeof asked === 'string') return typeof value === 'string' && glob(asked).test(value);
  if (Array.isArray(asked)) return Array.isArray(value) && value.length === asked.length && asked.every((item, i) => fits(value[i], item));
  if (typeof asked === 'object') {
    if (typeof value !== 'object' || Array.isArray(value)) return false;
    return Object.entries(asked).every(([field, wanted]) => fits(value[field], wanted));
  }
  return value === asked;
}

const glob = (pattern: string) => new RegExp(`^${pattern.split('*').map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`, 's');
