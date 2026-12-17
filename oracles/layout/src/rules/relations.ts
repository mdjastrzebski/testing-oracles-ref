import type { Rect } from '../capture/format.ts';
import { bottom, right } from '../screen.ts';
import { hex, sameColor, type Color } from '../colors.ts';
import { points, TOLERANCE } from './rule.ts';

/** A box with the test id of its element. */
export interface Named {
  name: string;
  box: Rect;
}

/** What is wrong with the boxes of these elements, if anything. They come in the order the spec lists them. */
export type Check = (elements: Named[]) => string[];

/** Checks each element against the next one. */
const pairs = (elements: Named[], check: (a: Named, b: Named) => string | undefined) =>
  elements.slice(1).flatMap((b, i) => check(elements[i]!, b) ?? []);

/** The space between two elements that follow each other. */
const gaps = {
  column: (a: Rect, b: Rect) => b.y - bottom(a),
  row: (a: Rect, b: Rect) => b.x - right(a),
};
export type Arrangement = keyof typeof gaps;

// Dividing Android pixels by density can move coincident edges a few trillionths of a point apart.
const EPSILON = 1e-9;

/** A row shares a vertical span, a column a horizontal one. A staircase of overlapping neighbours can still wrap. */
export const inOrder = (arrangement: Arrangement): Check => (elements) => {
  const column = arrangement === 'column';
  const findings = pairs(elements, (a, b) => {
    const space = gaps[arrangement](a.box, b.box);
    const side = column ? 'below' : 'right of';
    return space < -TOLERANCE - EPSILON ? `${b.name} starts ${points(space)} ${side} ${a.name}, expected at least 0 pt` : undefined;
  });
  const start = ({ box }: Named) => column ? box.x : box.y;
  const end = ({ box }: Named) => column ? right(box) : bottom(box);
  const [, lastStart] = extremes(elements, start);
  const [firstEnd] = extremes(elements, end);
  if (end(firstEnd) - start(lastStart) <= EPSILON) findings.push(`${firstEnd.name} and ${lastStart.name} do not overlap ${column ? 'horizontally' : 'vertically'}`);
  // One assertion on one group gets a single entry in the run report.
  return findings.length ? [findings.join('; ')] : [];
};

export interface Gap {
  min?: number;
  max?: number;
  equal?: true;
}

export const checkGap = (arrangement: Arrangement, { min, max, equal }: Gap): Check => (elements) => {
  const spaces = elements.slice(1).map((b, i) => ({ between: `${elements[i]!.name} and ${b.name}`, space: gaps[arrangement](elements[i]!.box, b.box) }));
  const [least, most] = extremes(spaces, ({ space }) => space);
  const problems: string[] = [];
  if (min !== undefined && least.space < min - TOLERANCE - EPSILON) {
    problems.push(`gap of ${points(least.space)} between ${least.between}, expected ${min === max ? '' : 'at least '}${points(min)}`);
  }
  if (max !== undefined && most.space > max + TOLERANCE + EPSILON) {
    problems.push(`gap of ${points(most.space)} between ${most.between}, expected ${min === max ? '' : 'at most '}${points(max)}`);
  }
  if (equal && most.space - least.space > TOLERANCE + EPSILON) {
    problems.push(`the gaps are not equal: ${points(least.space)} between ${least.between}, ${points(most.space)} between ${most.between}`);
  }
  // The run groups findings by assertion and elements. Keep every broken bound in that finding.
  return problems.length ? [problems.join('; ')] : [];
};

/** The lines elements can share. `sizes` marks those that a partly hidden element does not show on Android. */
export const edges = {
  start: { of: (box: Rect) => box.x, called: 'start edges' },
  end: { of: right, called: 'end edges' },
  'center-x': { of: (box: Rect) => box.x + box.width / 2, called: 'horizontal centres', sizes: true },
  top: { of: (box: Rect) => box.y, called: 'top edges', sizes: true },
  bottom: { of: bottom, called: 'bottom edges', sizes: true },
  'center-y': { of: (box: Rect) => box.y + box.height / 2, called: 'vertical centres', sizes: true },
} as const;
export type Edge = keyof typeof edges;
export const EDGES_OF = { column: ['start', 'end', 'center-x'], row: ['top', 'bottom', 'center-y'] } as const;

/** All share one line. The two that are furthest apart are reported, so small steps can't add up unseen. */
export const aligned = (edge: Edge): Check => (elements) => {
  const { of, called } = edges[edge];
  const [least, most] = extremes(elements, ({ box }) => of(box));
  const off = of(most.box) - of(least.box);
  return off > TOLERANCE ? [`the ${called} of ${least.name} and ${most.name} are ${points(off)} apart`] : [];
};

const extremes = <T>(items: T[], value: (item: T) => number): [T, T] => {
  const sorted = [...items].sort((a, b) => value(a) - value(b));
  return [sorted[0]!, sorted.at(-1)!];
};

/** The first is completely inside the second. */
export const inside: Check = ([inner, outer]) => {
  const over = Math.max(
    outer!.box.x - inner!.box.x,
    outer!.box.y - inner!.box.y,
    right(inner!.box) - right(outer!.box),
    bottom(inner!.box) - bottom(outer!.box),
  );
  return over > TOLERANCE ? [`${inner!.name} sticks out of ${outer!.name} by ${points(over)}`] : [];
};

/** All are the same in this dimension. The two that are furthest apart are reported, so small steps can't add up unseen. */
const sameIn = (dimension: 'width' | 'height', called: string): Check => (elements) => {
  const [least, most] = extremes(elements, ({ box }) => box[dimension]);
  return most.box[dimension] - least.box[dimension] > TOLERANCE ? [`${least.name} is ${points(least.box[dimension])} ${called}, but ${most.name} is ${points(most.box[dimension])} ${called}`] : [];
};

export const same = {
  size: (elements) => {
    const [narrowest, widest] = extremes(elements, ({ box }) => box.width);
    const [shortest, tallest] = extremes(elements, ({ box }) => box.height);
    if (widest.box.width - narrowest.box.width <= TOLERANCE && tallest.box.height - shortest.box.height <= TOLERANCE) return [];
    const [a, b] = widest.box.width - narrowest.box.width > TOLERANCE ? [narrowest, widest] : [shortest, tallest];
    return [`${a.name} is ${size(a.box)}, but ${b.name} is ${size(b.box)}`];
  },
  /** For one-line texts this means: the same text size, with nothing cut. */
  height: sameIn('height', 'high'),
} satisfies Record<string, Check>;

export const minSize = (width: number, height: number): Check => (elements) =>
  elements
    .filter(({ box }) => box.width < width - TOLERANCE || box.height < height - TOLERANCE)
    .map(({ name, box }) => `${name} is ${size(box)}, expected at least ${width} × ${height}`);

/** Width divided by height, such as 1 for a square. A picture whose box is another shape is stretched or cropped. */
export const aspectRatio = (ratio: number): Check => (elements) =>
  elements
    // The height that goes with the width may be off by a rounding difference, however large the box is.
    .filter(({ box }) => Math.abs(box.height - box.width / ratio) > TOLERANCE)
    .map(({ name, box }) => `${name} is ${size(box)}, a ratio of ${(box.width / box.height).toFixed(2)}, expected ${ratio}`);

const size = ({ width, height }: Rect) => `${points(width)} × ${points(height)}`;

/** `text` is the text or icon inside the box, `background` what fills most of it. */
export type ColorPart = 'text' | 'background';

/** What is wrong with a colour, if anything. */
export function checkColor(name: string, part: ColorPart, actual: Color, expected: Color, token: string): string | undefined {
  if (sameColor(actual, expected)) return undefined;
  return `the ${part} of ${name} is ${hex(actual)}, expected ${token}, ${hex(expected)}`;
}
