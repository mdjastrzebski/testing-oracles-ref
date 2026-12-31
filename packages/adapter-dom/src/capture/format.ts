import { readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import type { RawRun, Rect } from '@layout-oracle/core';

/** What run.json calls these captures, so that a reader knows which adapter they need. */
export const SOURCE = 'dom';

/** Bump when the meaning of a capture changes. Captures keep what the browser said, so a better translation can be run on old ones. */
export const CAPTURE_VERSION = 1;

/**
 * What a page showed, in CSS px from the top left of the viewport. The items are in document order: a parent comes before
 * what is in it. Where one names another, it is by its place in this list. The first is the `html` element.
 */
export interface RawPage {
  /** Without scroll bars. On a phone, also without what a page that is too wide adds. */
  viewport: { width: number; height: number };
  /** Whether the browser fills what no element paints with a dark colour, as the page asks for with `color-scheme`. */
  darkCanvas?: true;
  /** Whether a modal dialog is open. It is over all else, with a backdrop that is no element. */
  modal?: true;
  items: RawItem[];
}

export type RawItem = RawElement | RawText;

interface Placed {
  parent?: number;
  /** The boxes around it that cut off what does not fit, the nearest first. Up to the first one that scrolls. */
  cutBy: number[];
  /** What the browser draws at some points of it. Only for one that is completely in the viewport. */
  hits?: RawHit[];
}

export interface RawElement extends Placed {
  kind: 'element';
  tag: string;
  testId?: string;
  /** Its `role` attribute. */
  role?: string;
  /** The type of an `input`. */
  type?: string;
  ariaLabel?: string;
  alt?: string;
  /** What is in a field, or on an `input` that is a button. Never that of a password. */
  value?: string;
  placeholder?: string;
  /** False when it takes a place but is not drawn, as with `visibility: hidden` or `opacity: 0`. */
  drawn: boolean;
  /** With its border, as all of it is without a cut. */
  rect: Rect;
  /** For one that runs on in the lines of a text: the box of each line that it is in. */
  lines?: Rect[];
  /** Top, right, bottom and left. */
  border: Sides;
  padding: Sides;
  /** How far its view is from the left and the top of its content, and how large all of that is, if it can scroll or cut. */
  scroll?: { left: number; top: number; width: number; height: number };
  disabled?: true;
  selected?: true;
  checked?: true;
  focused?: true;
  /** Whether its `::before` or `::after` is placed freely and has a background, so that it can lie behind or over what is there. */
  pseudo?: true;
  style: RawStyle;
}

export type Sides = [top: number, right: number, bottom: number, left: number];

/** Computed styles. Colours are `#RRGGBBAA`. */
export interface RawStyle {
  position: string;
  /** For `html`, that of the viewport, which a page can also set on `body`. */
  overflowX: string;
  overflowY: string;
  textOverflow: string;
  /** Also `none` for what is `inert`. */
  pointerEvents: string;
  color: string;
  backgroundColor: string;
  backgroundImage: string;
  /** As drawn, with a zoom or a scale. 0 when that is not one number, as when it is turned. */
  fontSize: number;
  fontWeight: number;
  opacity: number;
  filter: string;
  blendMode: string;
}

/**
 * Text that runs on in lines, with that of the inline elements in it. Those are its children, also with a text of their
 * own, and so are the boxes that stand in its lines, such as an icon or a field. What those say is not in this text.
 */
export interface RawText extends Placed {
  kind: 'text';
  /** The element that it is in. */
  parent: number;
  text: string;
  /** The box of each line, as high as the line is, also where it is cut off. */
  lines: Rect[];
}

/** The elements at one point, the top one first. The browser leaves out those that take no taps. */
export interface RawHit {
  x: number;
  y: number;
  on: number[];
}

export interface Capture {
  version: number;
  attemptId: string;
  /** Order within the attempt, from 0. */
  step: number;
  /** What was about to happen, such as `scroll` or `end`. */
  before: string;
  /** False when the page was still moving when the capture gave up waiting. */
  settled: boolean;
  page: RawPage;
  /** The picture of the viewport, a file next to the capture. */
  screenshot?: string;
}

/** A capture that could not be taken. Kept, so a gap never looks like a pass. */
export interface CaptureFailure {
  version: number;
  attemptId: string;
  step: number;
  before: string;
  error: string;
}

export type CaptureRecord = Capture | CaptureFailure;

/** Reads every capture of a run directory, one `<attempt id>.jsonl` per test attempt. */
export function readCaptures({ dir, info }: RawRun): CaptureRecord[] {
  const records = readdirSync(dir)
    .filter((file) => file.endsWith('.jsonl') && info.tests[basename(file, '.jsonl')])
    .sort()
    .flatMap((file) => readFileSync(join(dir, file), 'utf8').split('\n').filter(Boolean))
    .map((line) => JSON.parse(line) as CaptureRecord);
  for (const { version } of records) if (version !== CAPTURE_VERSION) throw new Error(`${dir}: capture version ${version}, expected ${CAPTURE_VERSION}`);
  return records;
}
