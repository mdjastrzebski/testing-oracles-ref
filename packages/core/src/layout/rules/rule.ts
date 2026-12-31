import type { Rect } from '../../ui-tree/index.ts';
import type { Element, Screen } from '../screen.ts';

/** Rounding differences smaller than this, in points, are not layout bugs. */
export const TOLERANCE = 1;

/**
 * What a rule measured, for tools to read: planted bugs are matched on it, so a
 * reworded message changes nothing. Lengths are in points, rounded to a tenth.
 * Each rule documents its own fields.
 */
export type FindingData = { [field: string]: FindingValue };
export type FindingValue = string | number | boolean | FindingValue[] | { [field: string]: FindingValue };

/** One broken rule on one screen. */
export interface Finding {
  /** The rule's name, such as `overlap` or `cart/summary-column`. */
  rule: string;
  /** The elements involved, by name, with their boxes as evidence. */
  elements: Record<string, Rect>;
  /** For people. */
  message: string;
  data: FindingData;
}

export interface Result {
  findings: Finding[];
  /** Why a rule could not be checked here, such as an element that is missing. */
  notChecked?: string;
  /** What hid the elements it needed, when that is why: a scroll view, a bar, the screen. Reports group by it. */
  causes?: string[];
  /** The element this was about, when a run should tell for each one whether it was ever checked. */
  subject?: string;
  /** For a rule about repeated elements: each one it was about, with why it could not be checked, or undefined when it was. */
  each?: Record<string, string | undefined>;
  /** What the screen shows that the spec cannot be right about, such as a part inside another repeated element. */
  specErrors?: string[];
}

/** What a rule that compares screens found. Each finding names the screen it was seen on. */
export interface RunResult extends Omit<Result, 'findings' | 'subject'> {
  findings: (Finding & { on: Screen })[];
}

/** What the specs of a screen changed about an automatic check. A pair of elements is asked about together. */
export interface Limits {
  enabled(...elements: Element[]): boolean;
  /** The limit for these elements, or the check's own. */
  limit(fallback: number, ...elements: Element[]): number;
}

/** How the checks run where no spec changes them. */
export const DEFAULTS: Limits = { enabled: () => true, limit: (fallback) => fallback };

/** What makes two findings the same: the rule and the elements, not where they were. */
export const fingerprint = ({ rule, elements }: Pick<Finding, 'rule' | 'elements'>) => [rule, ...Object.keys(elements)].join('|');

/**
 * A rule looks at one screen and nothing else, so saved screens give the same answer every time.
 * A rule with `conclude` compares screens instead: `check` only takes notes, and `conclude` gives
 * the result once every screen of the run was checked.
 */
export interface Rule {
  name: string;
  /** `limits` is only for the automatic checks. */
  check(screen: Screen, limits?: Limits): Result;
  conclude?(): RunResult;
}

/** A length rounded to a tenth of a point, as findings report it. */
export const tenth = (value: number) => Math.round(value * 10) / 10;
export const points = (value: number) => `${tenth(value)} pt`;
