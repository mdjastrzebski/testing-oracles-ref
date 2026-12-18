import { join } from 'node:path';

import { isAndroid } from './android.ts';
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

/** A finding, and where it was first seen. The same one on later screens only adds to `seenOn` and `messages`. */
export interface ReportedFinding extends Finding {
  layer: 'generic' | 'spec';
  test: string;
  step: number;
  before: string;
  /** The message of every screen that has it, each once. The first is `message`. A later screen can say it with other numbers. */
  messages: string[];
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
  /** Rules that no screen of this run could check, with the reasons. Also `rule (element)`, for one element a rule could never check, such as one line of a list. */
  unchecked: Record<string, string[]>;
  /** Screens and tests this run says nothing about. */
  gaps: string[];
}

/** Checks every saved screen of a run. The same captures and rules always give the same report. */
export function checkRun(dir: string, specs: Spec[], design: Design): RunReport {
  const { info, records } = readRun(dir);
  const everywhere = [...genericRules, textFit(design), readable];
  // Where an element usually is tells whether it may be scrolled away when it is missing, so all screens are read first.
  const screensFor = new Map(records.flatMap((record) => ('snapshot' in record && !unusable(record, design) ? [[record, toScreen(record.snapshot, record.scrolled)] as const] : [])));
  const specified = specs.map((spec) => ({ spec, rules: specRules(spec, design, scrolledIn(spec, [...screensFor.values()])) }));
  const appeared = new Set<Spec>();
  const findings = new Map<string, ReportedFinding>();
  const reasons = new Map<string, Set<string>>(
    [...everywhere, ...specified.flatMap(({ rules }) => rules)].map((rule) => [rule.name, new Set()]),
  );
  const checked = new Set<string>();
  /** The rule that each `rule (repeated element)` belongs to. */
  const ruleOf = new Map<string, string>();
  const gaps: string[] = [];
  let screens = 0;
  const screensOf: Record<string, number> = {};

  for (const [id, test] of Object.entries(info.tests)) {
    if (!records.some((record) => record.attemptId === id)) gaps.push(`${test.title}: nothing was captured`);
    if (test.status !== 'passed') gaps.push(`${test.title}: the test ${test.status}, so its later screens were not reached`);
  }

  for (const record of records) {
    const test = info.tests[record.attemptId]!.title;
    const problem = unusable(record, design);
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
      const note = (name: string, notChecked: string | undefined) => {
        if (notChecked) reasons.set(name, (reasons.get(name) ?? new Set()).add(notChecked));
        else checked.add(name);
      };
      note(rule.name, result.notChecked);
      if (result.subject) note(`${rule.name} (${result.subject})`, result.notChecked);
      for (const [id, notChecked] of Object.entries(result.each ?? {})) {
        ruleOf.set(`${rule.name} (${id})`, rule.name);
        note(`${rule.name} (${id})`, notChecked);
      }
      for (const finding of result.findings) {
        const key = fingerprint(finding);
        const known = findings.get(key);
        const here = { attemptId: record.attemptId, step: record.step };
        if (known) {
          known.seenOn.push(here);
          if (!known.messages.includes(finding.message)) known.messages.push(finding.message);
        } else findings.set(key, { ...finding, layer, test, step: record.step, before: record.before, messages: [finding.message], seenOn: [here] });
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

  // A rule that was never checked already gives the reasons of each repeated element.
  const listed = (name: string) => !checked.has(name) && (!ruleOf.has(name) || checked.has(ruleOf.get(name)!));

  return {
    bugs: info.bugs,
    screens,
    screensOf,
    findings: [...findings.values()],
    unchecked: Object.fromEntries(
      [...reasons].filter(([name]) => listed(name)).map(([name, why]) => [name, why.size ? [...why] : ['no screen was checked']]),
    ),
    gaps,
  };
}

function unusable(record: CaptureRecord, { iosAppLabel }: Design): string | undefined {
  if ('error' in record) return record.error;
  if (!record.settled) return 'the screen never came to rest';
  // On iOS appBundleId still names the target when another app owns the entire capture.
  const { snapshot } = record;
  const root = snapshot.nodes[0];
  if (iosAppLabel && !isAndroid(snapshot) && root?.kind === 'application' && root.label && root.label !== iosAppLabel) {
    return `the screen belongs to ${root.label}, expected ${iosAppLabel}`;
  }
  return transition(snapshot);
}

/** What makes two findings the same: the rule and the elements, not where they were. */
export const fingerprint = ({ rule, elements }: Finding) => [rule, ...Object.keys(elements)].join('|');
