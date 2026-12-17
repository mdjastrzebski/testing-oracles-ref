import { join } from 'node:path';

import { readRun, type Capture, type CaptureRecord } from './capture/format.ts';
import { genericRules } from './rules/generic.ts';
import { readable } from './rules/contrast.ts';
import { textFit } from './rules/text-fit.ts';
import type { Finding, Rule } from './rules/rule.ts';
import { readPixels } from './colors.ts';
import { toScreen, transition } from './screen.ts';
import { appliesTo, scrolledIn, specRules } from './spec-rules.ts';
import type { Spec } from './spec.ts';
import type { Design } from './design.ts';

/** A finding, and where it was first seen. The same one on later screens only adds to `seenOn`. */
export interface ReportedFinding extends Finding {
  layer: 'generic' | 'spec';
  test: string;
  step: number;
  before: string;
  /** Every screen that has it, the first one included. */
  seenOn: ScreenId[];
}

export interface ScreenId {
  attemptId: string;
  step: number;
}

export interface RunReport {
  bugs: string[];
  screens: number;
  /** Screens checked in each test, by attempt id. A test that is missing had none. */
  screensOf: Record<string, number>;
  findings: ReportedFinding[];
  /** Rules that no screen of this run could check, with the reasons. Also `rule (element)`, for one element a rule could never check. */
  unchecked: Record<string, string[]>;
  /** Screens and tests this run says nothing about. */
  gaps: string[];
}

/** Checks every saved screen of a run. The same captures and rules always give the same report. */
export function checkRun(dir: string, specs: Spec[], design: Design): RunReport {
  const { info, records } = readRun(dir);
  const everywhere = [...genericRules, textFit(design), readable];
  // Where an element usually is tells whether it may be scrolled away when it is missing, so all screens are read first.
  const screensFor = new Map(records.flatMap((record) => ('snapshot' in record && !unusable(record) ? [[record, toScreen(record.snapshot, record.scrolled)] as const] : [])));
  const specified = specs.map((spec) => ({ spec, rules: specRules(spec, design, scrolledIn(spec, [...screensFor.values()])) }));
  const appeared = new Set<Spec>();
  const findings = new Map<string, ReportedFinding>();
  const reasons = new Map<string, Set<string>>(
    [...everywhere, ...specified.flatMap(({ rules }) => rules)].map((rule) => [rule.name, new Set()]),
  );
  const checked = new Set<string>();
  const gaps: string[] = [];
  let screens = 0;
  const screensOf: Record<string, number> = {};

  for (const [id, test] of Object.entries(info.tests)) {
    if (!records.some((record) => record.attemptId === id)) gaps.push(`${test.title}: nothing was captured`);
    if (test.status !== 'passed') gaps.push(`${test.title}: the test ${test.status}, so its later screens were not reached`);
  }

  for (const record of records) {
    const test = info.tests[record.attemptId]!.title;
    const problem = unusable(record);
    if (problem) {
      gaps.push(`${test}, step ${record.step} (${record.before}): ${problem}`);
      continue;
    }
    const screen = screensFor.get(record as Capture);
    if (!screen || !('snapshot' in record)) continue;
    if (record.screenshot) screen.pixels = readPixels(join(dir, record.screenshot), screen.box.width);
    screens++;
    screensOf[record.attemptId] = (screensOf[record.attemptId] ?? 0) + 1;

    const run = (rule: Rule, layer: ReportedFinding['layer']) => {
      const result = rule.check(screen);
      for (const name of [rule.name, ...(result.subject ? [`${rule.name} (${result.subject})`] : [])]) {
        if (result.notChecked) reasons.set(name, (reasons.get(name) ?? new Set()).add(result.notChecked));
        else checked.add(name);
      }
      for (const finding of result.findings) {
        const key = fingerprint(finding);
        const known = findings.get(key);
        const here = { attemptId: record.attemptId, step: record.step };
        if (known) known.seenOn.push(here);
        else findings.set(key, { ...finding, layer, test, step: record.step, before: record.before, seenOn: [here] });
      }
    };
    for (const rule of everywhere) run(rule, 'generic');
    for (const { spec, rules } of specified) {
      if (!appliesTo(spec, screen)) continue;
      appeared.add(spec);
      for (const rule of rules) run(rule, 'spec');
    }
    // Screenshots are large, and a run has hundreds.
    delete screen.pixels;
  }
  // One line for a spec that never applied says more than one for each of its rules.
  for (const { spec, rules } of specified) {
    if (appeared.has(spec)) continue;
    for (const { name } of rules) reasons.delete(name);
    reasons.set(spec.name, new Set([`its screen never appeared: no ${spec.elements.get(spec.visible)!.testId} was visible`]));
  }

  return {
    bugs: info.bugs,
    screens,
    screensOf,
    findings: [...findings.values()],
    unchecked: Object.fromEntries(
      [...reasons].filter(([name]) => !checked.has(name)).map(([name, why]) => [name, why.size ? [...why] : ['no screen was checked']]),
    ),
    gaps,
  };
}

function unusable(record: CaptureRecord): string | undefined {
  if ('error' in record) return record.error;
  return record.settled ? transition(record.snapshot) : `the screen never came to rest`;
}

/** What makes two findings the same: the rule and the elements, not where they were. */
export const fingerprint = ({ rule, elements }: Finding) => [rule, ...Object.keys(elements)].join('|');
