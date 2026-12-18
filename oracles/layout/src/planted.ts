import { readFileSync } from 'node:fs';
import { parse } from 'yaml';

import { fingerprint, type ReportedFinding, type RunReport } from './check.ts';

/** Findings of a rule on an element. `rule` is the start of its name, and `*` in `on` is any text. */
interface Match {
  rule: string;
  on: string;
  /** A part of the message. */
  saying?: string;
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

export const loadPlanted = (file = new URL('../planted.yaml', import.meta.url).pathname) => parse(readFileSync(file, 'utf8')) as PlantedBugs;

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
        if (said !== undefined) return { id, bug, proof: { ...finding, message: said } };
      }
      return { id, bug };
    }),
    notShown: on.filter((entry) => !shows(entry)).map(({ id }) => id),
    falseAlarms: withoutBugs.findings,
    unexpected: findings.filter((finding) => !on.some(({ bug }) => matching(finding, [...bug['found-by'], ...(bug.explains ?? [])]) !== undefined)),
  };
}

/** The first message of the finding, on any screen, that one of the matches is about. The order of the screens must not decide whether `saying` is found. */
const matching = (finding: ReportedFinding, any: Match[]) =>
  finding.messages.find((message) =>
    any.some(({ rule, on, saying = '' }) => finding.rule.startsWith(rule) && message.includes(saying) && Object.keys(finding.elements).some((name) => glob(on).test(name))),
  );

const glob = (pattern: string) => new RegExp(`^${pattern.split('*').map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`, 's');
