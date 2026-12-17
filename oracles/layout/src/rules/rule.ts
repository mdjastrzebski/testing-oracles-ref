import type { Rect } from '../capture/format.ts';
import type { Screen } from '../screen.ts';

/** Rounding differences smaller than this, in points, are not layout bugs. */
export const TOLERANCE = 1;

/** One broken rule on one screen. */
export interface Finding {
  /** The rule's name, such as `overlap` or `cart/summary-column`. */
  rule: string;
  /** The elements involved, by name, with their boxes as evidence. */
  elements: Record<string, Rect>;
  message: string;
}

export interface Result {
  findings: Finding[];
  /** Why a rule could not be checked here, such as an element that is missing. */
  notChecked?: string;
  /** The element this was about, when a run should tell for each one whether it was ever checked. */
  subject?: string;
  /** For a rule about repeated elements: each one it was about, with why it could not be checked, or undefined when it was. */
  each?: Record<string, string | undefined>;
}

/** A rule looks at one screen and nothing else, so saved screens give the same answer every time. */
export interface Rule {
  name: string;
  check(screen: Screen): Result;
}

export const points = (value: number) => `${Math.round(value * 10) / 10} pt`;
