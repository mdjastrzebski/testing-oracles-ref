import { join } from 'node:path';

import { readTrees, translateRun, UI_TREE_VERSION, type AdapterOptions, type RunInfo, type UiAdapter, type UiRecord } from '../run/index.ts';
import { validateTree, type UiTree } from '../ui-tree/index.ts';
import { automaticChecks } from './rules/automatic.ts';
import { fingerprint, type Finding, type FindingData, type Result, type Rule } from './rules/rule.ts';
import { adjustments, runWithSettings, settingsOn, type Adjustment } from './settings.ts';
import { readPixels } from './colors.ts';
import { toScreen } from './screen.ts';
import { appliesTo, scrolledIn, specRules } from './spec-rules.ts';
import type { Spec } from './spec.ts';
import { NO_DESIGN, type Design } from './design.ts';
import type { Waivers } from './waivers.ts';

/** A finding, and where it was first seen. The same one on later screens only adds to `seenOn` and `variants`. */
export interface ReportedFinding extends Finding {
  layer: 'generic' | 'spec';
  test: string;
  step: number;
  before: string;
  /** What every screen that has it said and measured, each once. The first is `message` and `data`. A later screen can have other numbers. */
  variants: { message: string; data: FindingData }[];
  /** Every screen that has it, the first one included. */
  seenOn: ScreenId[];
}

export interface ScreenId {
  attemptId: string;
  step: number;
}

/** A screen, and the test and action it was saved in. */
interface Where extends ScreenId {
  test: string;
  before: string;
}

export interface RunReport {
  bugs: string[];
  screens: number;
  /** Screens checked in each test, by attempt id. A test that is missing had none. */
  screensOf: Record<string, number>;
  findings: ReportedFinding[];
  /** Rules that no screen of this run could check, with the reasons. Also `rule (element)`, for one element a rule could never check, such as one line of a list. */
  unchecked: Record<string, string[]>;
  /** The same rules by what hid the elements they need, such as `the header` or `scroll view cart-list`. Rules without such a cause are left out. Old reports do not have it. */
  uncheckedBy?: Record<string, string[]>;
  /** Screens and tests this run says nothing about. */
  gaps: string[];
  /** What the screens show that a spec cannot be right about. Fix the spec; old reports do not have it. */
  specErrors?: string[];
  /** What the specs changed about the automatic checks. Old reports do not have it. */
  adjusted?: Adjustment[];
  /** What the waivers took out of `findings`, once applied. `detection` does not apply them. */
  waivers?: Omit<Waivers, 'findings'>;
}

export interface CheckOptions {
  /** Without it, `text-fit` only checks texts that their source measured, and a spec can't name a token. */
  readonly design?: Design;
  /** The rules for the screens of this app. Without them, only the automatic checks run. */
  readonly specs?: readonly Spec[];
}

/** What a check of one tree gives. */
export interface TreeReport {
  readonly findings: readonly Finding[];
  /** Rules that this screen could not check, and what is wrong with the specs. None of it is a pass. */
  readonly notChecked: readonly { readonly rule: string; readonly reason: string }[];
  /** What the specs changed about the automatic checks, with the findings that this held back. Missing when it is nothing. */
  readonly adjusted?: readonly Adjustment[];
}

/**
 * Translates a run through the adapter, then checks every screen of it. The same run and rules always give the same
 * report. Without `appName`, the app is the one that the design names.
 */
export function checkRun(dir: string, adapter: UiAdapter, { design = NO_DESIGN, specs = [], appName = design.iosAppLabel }: CheckOptions & AdapterOptions = {}): RunReport {
  // Always again, so a change to the adapter never meets old trees.
  translateRun(dir, adapter, appName === undefined ? {} : { appName });
  const { info, records } = readTrees(dir);
  return checkRecords(info, records, specs, design, (screenshot) => join(dir, screenshot)).report;
}

/**
 * Checks one tree, with no run and no adapter. A rule that compares several screens is not checked. Without
 * `scrolledSinceFocus`, neither is a field under the keyboard.
 */
export function checkTree(
  tree: UiTree,
  { design = NO_DESIGN, specs = [], screenshot, scrolledSinceFocus }: CheckOptions & {
    /** The path of a PNG of the screen, for the colours. */
    readonly screenshot?: string;
    /** Whether the test scrolled since the focused field got the focus or text. */
    readonly scrolledSinceFocus?: boolean;
  } = {},
): TreeReport {
  validateTree(tree);
  const title = 'the tree';
  const info: RunInfo = { bugs: [], tests: { [title]: { title, file: '', status: 'passed', durationMs: 0 } } };
  const record: UiRecord = {
    version: UI_TREE_VERSION,
    attemptId: title,
    step: 0,
    before: 'end',
    tree,
    ...(screenshot !== undefined ? { screenshot } : {}),
    ...(scrolledSinceFocus !== undefined ? { scrolledSinceFocus } : {}),
  };
  const { report, undescribed } = checkRecords(info, [record], specs, design, (path) => path);
  const { findings, unchecked, specErrors = [], adjusted } = report;
  return {
    findings: findings.map(({ rule, elements, message, data }) => ({ rule, elements, message, data })),
    notChecked: [
      ...Object.entries(unchecked).flatMap(([rule, reasons]) => reasons.map((reason) => ({ rule, reason }))),
      ...undescribed.map((rule) => ({ rule, reason: 'the screen is in a state that no spec describes' })),
      ...specErrors.map((error) => ({ rule: 'spec error', reason: error })),
    ],
    ...(adjusted ? { adjusted } : {}),
  };
}

/** Checks screens, of a run or on their own. `undescribed` are the specs of which a screen was in a state that no spec describes. */
function checkRecords(
  info: RunInfo,
  records: readonly UiRecord[],
  specs: readonly Spec[],
  design: Design,
  pathOf: (screenshot: string) => string,
): { report: RunReport; undescribed: string[] } {
  const everywhere = automaticChecks(design);
  // Where an element usually is tells whether it may be scrolled away when it is missing, so all screens are read first.
  const screensFor = new Map(records.flatMap((record) => ('tree' in record ? [[record, toScreen(record.tree, record.scrolledSinceFocus)] as const] : [])));
  const specified = specs.map((spec) => ({ spec, rules: specRules(spec, design, scrolledIn(spec, [...screensFor.values()])) }));
  const appeared = new Set<Spec>();
  const findings = new Map<string, ReportedFinding>();
  const reasons = new Map<string, Set<string>>(
    [...everywhere, ...specified.flatMap(({ rules }) => rules)].map((rule) => [rule.name, new Set()]),
  );
  const checked = new Set<string>();
  const causesOf = new Map<string, Set<string>>();
  /** The rule that each `rule (repeated element)` belongs to. */
  const ruleOf = new Map<string, string>();
  const gaps: string[] = [];
  const specErrors = new Set<string>();
  const adjusted = adjustments();
  let screens = 0;
  /** The state specs of each spec that has them. */
  const states = new Map<string, Spec[]>();
  for (const spec of specs) if (spec.stateOf) states.set(spec.stateOf, [...(states.get(spec.stateOf) ?? []), spec]);
  const undescribed = new Map<string, { first: string; screens: number }>();
  const screensOf: Record<string, number> = {};

  for (const [id, test] of Object.entries(info.tests)) {
    if (!records.some((record) => record.attemptId === id)) gaps.push(`${test.title}: nothing was captured`);
    if (test.status !== 'passed') gaps.push(`${test.title}: the test ${test.status}, so its later screens were not reached`);
  }

  /** Adds what a rule said about one screen, or about the whole run when it compares screens. */
  const noteResult = (name: string, result: Omit<Result, 'findings'> & { findings: Finding[] }, at: Where | undefined, layer: ReportedFinding['layer']) => {
    const note = (label: string, notChecked: string | undefined) => {
      if (notChecked) reasons.set(label, (reasons.get(label) ?? new Set()).add(notChecked));
      else checked.add(label);
    };
    note(name, result.notChecked);
    for (const error of result.specErrors ?? []) specErrors.add(`${name}: ${error}`);
    if (result.notChecked) for (const cause of result.causes ?? []) causesOf.set(name, (causesOf.get(name) ?? new Set()).add(cause));
    if (result.subject) note(`${name} (${result.subject})`, result.notChecked);
    for (const [id, notChecked] of Object.entries(result.each ?? {})) {
      ruleOf.set(`${name} (${id})`, name);
      note(`${name} (${id})`, notChecked);
    }
    for (const finding of result.findings) {
      const key = fingerprint(finding);
      const known = findings.get(key);
      const here = { attemptId: at!.attemptId, step: at!.step };
      const variant = { message: finding.message, data: finding.data };
      if (known) {
        known.seenOn.push(here);
        if (!known.variants.some((other) => other.message === variant.message && JSON.stringify(other.data) === JSON.stringify(variant.data))) known.variants.push(variant);
      } else findings.set(key, { ...finding, layer, test: at!.test, step: at!.step, before: at!.before, variants: [variant], seenOn: [here] });
    }
  };

  for (const record of records) {
    const test = info.tests[record.attemptId]!.title;
    if ('gap' in record) {
      gaps.push(`${test}, step ${record.step} (${record.before}): ${record.gap}`);
      continue;
    }
    const screen = screensFor.get(record)!;
    if (record.screenshot) screen.pixels = readPixels(pathOf(record.screenshot), screen.box.width);
    screens++;
    screensOf[record.attemptId] = (screensOf[record.attemptId] ?? 0) + 1;

    const where = { attemptId: record.attemptId, step: record.step, test, before: record.before };
    const run = (rule: Rule, layer: ReportedFinding['layer']) => noteResult(rule.name, rule.check(screen), where, layer);
    const { active, errors } = settingsOn(screen, specs);
    for (const error of errors) specErrors.add(error);
    for (const rule of everywhere) {
      const { result, held } = runWithSettings(rule, screen, active);
      noteResult(rule.name, result, where, 'generic');
      for (const one of held) adjusted.add(one);
    }
    for (const { spec } of specified.filter(({ spec }) => states.has(spec.name) && appliesTo(spec, screen))) {
      // A screen with a state that no spec describes is a gap: what differs in it is checked by nothing.
      if (!states.get(spec.name)!.some((state) => appliesTo(state, screen))) {
        const gap = undescribed.get(spec.name) ?? { first: `${test}, step ${record.step}`, screens: 0 };
        gap.screens++;
        undescribed.set(spec.name, gap);
      }
    }
    for (const { spec, rules } of specified) {
      if (!appliesTo(spec, screen)) continue;
      appeared.add(spec);
      for (const rule of rules) {
        // A rule that compares screens only takes notes here.
        if (rule.conclude) rule.check(screen);
        else run(rule, 'spec');
      }
    }
    // Screenshots are large, and a run has hundreds.
    delete screen.pixels;
  }
  const recordOf = new Map([...screensFor].map(([record, screen]) => [screen, record]));
  for (const { spec, rules } of specified) {
    if (!appeared.has(spec)) continue;
    for (const rule of rules) {
      if (!rule.conclude) continue;
      const { findings: found, ...rest } = rule.conclude();
      for (const { on, ...finding } of found) {
        const record = recordOf.get(on)!;
        noteResult(rule.name, { ...rest, findings: [finding] }, { attemptId: record.attemptId, step: record.step, test: info.tests[record.attemptId]!.title, before: record.before }, 'spec');
      }
      if (!found.length) noteResult(rule.name, { ...rest, findings: [] }, undefined, 'spec');
    }
  }

  for (const [name, { first, screens: count }] of undescribed) {
    gaps.push(`${name} is in a state that no spec describes, on ${count} ${count === 1 ? 'screen' : 'screens'}, first in ${first}`);
  }

  // One line for a spec that never applied says more than one for each of its rules.
  for (const { spec, rules } of specified) {
    if (appeared.has(spec)) continue;
    for (const { name } of rules) reasons.delete(name);
    const ids = (names: string[]) => names.map((name) => spec.elements.get(name)!.testId).join(', ');
    const absent = spec.absent.length ? `, without ${ids(spec.absent)}` : '';
    reasons.set(spec.name, new Set([`its screen never appeared: no screen showed ${ids(spec.visible)}${absent}`]));
  }

  // A rule that was never checked already gives the reasons of each repeated element.
  const listed = (name: string) => !checked.has(name) && (!ruleOf.has(name) || checked.has(ruleOf.get(name)!));

  const unchecked = Object.fromEntries(
    [...reasons].filter(([name]) => listed(name)).map(([name, why]) => [name, why.size ? [...why] : ['no screen was checked']]),
  );
  const uncheckedBy: Record<string, string[]> = {};
  for (const name of Object.keys(unchecked)) for (const cause of causesOf.get(name) ?? []) (uncheckedBy[cause] ??= []).push(name);
  const report: RunReport = {
    bugs: info.bugs,
    screens,
    screensOf,
    findings: [...findings.values()],
    unchecked,
    uncheckedBy,
    gaps,
    ...(adjusted.list().length ? { adjusted: adjusted.list() } : {}),
    ...(specErrors.size ? { specErrors: [...specErrors] } : {}),
  };
  return { report, undescribed: [...undescribed.keys()] };
}
