import { existsSync, readFileSync } from 'node:fs';
import { parse } from 'yaml';

import type { ReportedFinding } from './check.ts';

/** How far ahead a waiver may end. A waiver is a debt with a date, not a way to turn a rule off. */
export const MAX_DAYS = 180;

/** Findings of a rule on some elements that the team accepts for now. See waivers.yaml for the fields. */
export interface Waiver {
  /** A rule's name, such as `cart/summary-column`, or one check of it, such as `cart/summary-column (gap)`. */
  rule: string;
  /** An element the finding is about. `*` is any text. */
  on: string;
  why: string;
  /** The last day it waives, as YYYY-MM-DD. */
  until: string;
}

export interface Waived {
  finding: ReportedFinding;
  waiver: Waiver;
}

/** Findings with the waivers applied. */
export interface Waivers {
  /** What still counts. */
  findings: ReportedFinding[];
  waived: Waived[];
  /** Waivers past their date. What they covered counts again. */
  expired: Waiver[];
  /** Waivers in date that matched no finding. */
  unused: Waiver[];
}

export const WAIVERS_FILE = new URL('../waivers.yaml', import.meta.url).pathname;

/** The day as YYYY-MM-DD, in UTC like CI. */
export const dayOf = (date: Date) => date.toISOString().slice(0, 10);

/** The waivers of a file, checked. A missing or empty file has none. */
export function loadWaivers(file = WAIVERS_FILE, today = new Date()): Waiver[] {
  return existsSync(file) ? parseWaivers(readFileSync(file, 'utf8'), file, today) : [];
}

export function parseWaivers(text: string, file: string, today: Date): Waiver[] {
  const fail = (message: string): never => {
    throw new Error(`${file}: ${message}`);
  };
  let list: unknown;
  try {
    list = parse(text);
  } catch (error) {
    return fail((error as Error).message);
  }
  if (list === null) return [];
  if (!Array.isArray(list)) return fail('must be a list of waivers');
  const latest = dayOf(new Date(today.getTime() + MAX_DAYS * 86_400_000));
  return list.map((item: unknown, i) => {
    const at = (message: string) => fail(`waiver ${i + 1}: ${message}`);
    if (typeof item !== 'object' || item === null || Array.isArray(item)) return at('must be a map of rule, on, why and until');
    const waiver = item as Record<string, unknown>;
    const unknown = Object.keys(waiver).filter((key) => !['rule', 'on', 'why', 'until'].includes(key));
    if (unknown.length) at(`does not know "${unknown.join('", "')}", only rule, on, why, until`);
    for (const key of ['rule', 'on', 'why', 'until']) {
      if (typeof waiver[key] !== 'string' || !(waiver[key] as string).trim()) at(`needs "${key}"`);
    }
    const { rule, on, why, until } = waiver as unknown as Waiver;
    if (/^\*+$/.test(on)) at('"on" must name elements: a bare * would waive the rule everywhere');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(until) || dayOf(new Date(`${until}T00:00:00Z`)) !== until) at(`"until" must be a day as YYYY-MM-DD, got "${until}"`);
    if (until > latest) at(`"until" is ${until}, more than ${MAX_DAYS} days ahead; the latest is ${latest}`);
    return { rule, on, why, until };
  });
}

export const isExpired = ({ until }: Waiver, today: Date) => until < dayOf(today);

/** Whether a rule name is the waiver's rule, or one check of it. */
export const namesRule = (waiver: Waiver, rule: string) => rule === waiver.rule || rule.startsWith(`${waiver.rule} (`);

const covers = (waiver: Waiver, finding: ReportedFinding) =>
  namesRule(waiver, finding.rule) && Object.keys(finding.elements).some((name) => glob(waiver.on).test(name));

/** Takes out the findings that a waiver in date covers. The rules still ran; the waived findings are kept, to be listed. */
export function applyWaivers(findings: ReportedFinding[], waivers: Waiver[], today: Date): Waivers {
  const active = waivers.filter((waiver) => !isExpired(waiver, today));
  const used = new Set<Waiver>();
  const waived: Waived[] = [];
  const left = findings.filter((finding) => {
    const waiver = active.find((w) => covers(w, finding));
    if (!waiver) return true;
    used.add(waiver);
    waived.push({ finding, waiver });
    return false;
  });
  // A waiver can cover several findings; every waiver that covers one counts as used.
  for (const finding of findings) for (const waiver of active) if (covers(waiver, finding)) used.add(waiver);
  return { findings: left, waived, expired: waivers.filter((waiver) => isExpired(waiver, today)), unused: active.filter((waiver) => !used.has(waiver)) };
}

export const describeWaiver = ({ rule, on, until }: Waiver) => `${rule} on ${on} (until ${until})`;

const glob = (pattern: string) => new RegExp(`^${pattern.split('*').map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`, 's');
