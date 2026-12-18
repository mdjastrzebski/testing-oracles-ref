import type { Rect } from '../capture/format.ts';
import { bottom, right } from '../screen.ts';
import { hex, sameColor, type Color } from '../colors.ts';
import { points, tenth, TOLERANCE, type FindingData } from './rule.ts';

/** A box with the test id of its element. */
export interface Named {
  name: string;
  box: Rect;
}

/** What is wrong, for people and as measured data. */
export interface Problem {
  message: string;
  data: FindingData;
}

/** What is wrong with the boxes of these elements, if anything. They come in the order the spec lists them. */
export type Check = (elements: Named[]) => Problem[];

/** Checks each element against the next one. */
const pairs = <T>(elements: Named[], check: (a: Named, b: Named) => T | undefined) =>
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
/**
 * A row shares a vertical span, a column a horizontal one. A staircase of overlapping neighbours can still wrap.
 * Data: `backwards`, each neighbour that starts before the end of the one it follows, with the space between them;
 * `apart`, the two that share no span.
 */
export const inOrder = (arrangement: Arrangement): Check => (elements) => {
  const column = arrangement === 'column';
  const backwards = pairs(elements, (a, b) => {
    const space = gaps[arrangement](a.box, b.box);
    const side = column ? 'below' : 'right of';
    return space < -TOLERANCE - EPSILON ? { message: `${b.name} starts ${points(space)} ${side} ${a.name}, expected at least 0 pt`, data: { between: [a.name, b.name], space: tenth(space) } } : undefined;
  });
  const messages = backwards.map(({ message }) => message);
  const data: FindingData = backwards.length ? { backwards: backwards.map(({ data }) => data) } : {};
  const start = ({ box }: Named) => column ? box.x : box.y;
  const end = ({ box }: Named) => column ? right(box) : bottom(box);
  const [, lastStart] = extremes(elements, start);
  const [firstEnd] = extremes(elements, end);
  if (end(firstEnd) - start(lastStart) <= EPSILON) {
    messages.push(`${firstEnd.name} and ${lastStart.name} do not overlap ${column ? 'horizontally' : 'vertically'}`);
    data.apart = [firstEnd.name, lastStart.name];
  }
  // One assertion on one group gets a single entry in the run report.
  return messages.length ? [{ message: messages.join('; '), data }] : [];
};

export interface Gap {
  min?: number;
  max?: number;
  equal?: true;
}

/**
 * Data: `smallest` and `largest`, each `{ between: [a, b], measured }`, and `broken`, the bounds that do not hold:
 * `min`, `max` or `equal`. `expected` has the bounds the spec asks for.
 */
export const checkGap = (arrangement: Arrangement, { min, max, equal }: Gap): Check => (elements) => {
  const spaces = elements.slice(1).map((b, i) => ({ pair: [elements[i]!.name, b.name], space: gaps[arrangement](elements[i]!.box, b.box) }));
  const [least, most] = extremes(spaces, ({ space }) => space);
  const between = ({ pair }: (typeof spaces)[number]) => `${pair[0]} and ${pair[1]}`;
  const problems: string[] = [];
  const broken: string[] = [];
  if (min !== undefined && least.space < min - TOLERANCE - EPSILON) {
    problems.push(`gap of ${points(least.space)} between ${between(least)}, expected ${min === max ? '' : 'at least '}${points(min)}`);
    broken.push('min');
  }
  if (max !== undefined && most.space > max + TOLERANCE + EPSILON) {
    problems.push(`gap of ${points(most.space)} between ${between(most)}, expected ${min === max ? '' : 'at most '}${points(max)}`);
    broken.push('max');
  }
  if (equal && most.space - least.space > TOLERANCE + EPSILON) {
    problems.push(`the gaps are not equal: ${points(least.space)} between ${between(least)}, ${points(most.space)} between ${between(most)}`);
    broken.push('equal');
  }
  if (!problems.length) return [];
  const expected: FindingData = { ...(min !== undefined ? { min } : {}), ...(max !== undefined ? { max } : {}), ...(equal ? { equal } : {}) };
  const data = {
    smallest: { between: least.pair, measured: tenth(least.space) },
    largest: { between: most.pair, measured: tenth(most.space) },
    broken,
    expected,
  };
  // The run groups findings by assertion and elements. Keep every broken bound in that finding.
  return [{ message: problems.join('; '), data }];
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

/** All share one line. The two that are furthest apart are reported, so small steps can't add up unseen. Data: `edge`, `between` those two, and how far `apart` they are. */
export const aligned = (edge: Edge): Check => (elements) => {
  const { of, called } = edges[edge];
  const [least, most] = extremes(elements, ({ box }) => of(box));
  const off = of(most.box) - of(least.box);
  return off > TOLERANCE ? [{ message: `the ${called} of ${least.name} and ${most.name} are ${points(off)} apart`, data: { edge, between: [least.name, most.name], apart: tenth(off) } }] : [];
};

const extremes = <T>(items: T[], value: (item: T) => number): [T, T] => {
  const sorted = [...items].sort((a, b) => value(a) - value(b));
  return [sorted[0]!, sorted.at(-1)!];
};

/** The first is completely inside the second. Data: the `inner` and `outer` element, and how far it sticks `out`. */
export const inside: Check = ([inner, outer]) => {
  const over = Math.max(
    outer!.box.x - inner!.box.x,
    outer!.box.y - inner!.box.y,
    right(inner!.box) - right(outer!.box),
    bottom(inner!.box) - bottom(outer!.box),
  );
  return over > TOLERANCE ? [{ message: `${inner!.name} sticks out of ${outer!.name} by ${points(over)}`, data: { inner: inner!.name, outer: outer!.name, out: tenth(over) } }] : [];
};

/**
 * All are the same in this dimension. The two that are furthest apart are reported, so small steps can't add up unseen.
 * Data: `between` those two, and their `sizes`, each `[width, height]`.
 */
const sameIn = (dimension: 'width' | 'height', called: string): Check => (elements) => {
  const [least, most] = extremes(elements, ({ box }) => box[dimension]);
  return most.box[dimension] - least.box[dimension] > TOLERANCE
    ? [{ message: `${least.name} is ${points(least.box[dimension])} ${called}, but ${most.name} is ${points(most.box[dimension])} ${called}`, data: sizes(least, most) }]
    : [];
};

const sizes = (a: Named, b: Named): FindingData => ({ between: [a.name, b.name], sizes: [a, b].map(({ box }) => [tenth(box.width), tenth(box.height)]) });

export const same = {
  size: (elements) => {
    const [narrowest, widest] = extremes(elements, ({ box }) => box.width);
    const [shortest, tallest] = extremes(elements, ({ box }) => box.height);
    if (widest.box.width - narrowest.box.width <= TOLERANCE && tallest.box.height - shortest.box.height <= TOLERANCE) return [];
    const [a, b] = widest.box.width - narrowest.box.width > TOLERANCE ? [narrowest, widest] : [shortest, tallest];
    return [{ message: `${a.name} is ${size(a.box)}, but ${b.name} is ${size(b.box)}`, data: sizes(a, b) }];
  },
  /** For one-line texts this means: the same text size, with nothing cut. */
  height: sameIn('height', 'high'),
} satisfies Record<string, Check>;

/** Data: the measured `width` and `height`, and the `expected` ones. */
export const minSize = (width: number, height: number): Check => (elements) =>
  elements
    .filter(({ box }) => box.width < width - TOLERANCE || box.height < height - TOLERANCE)
    .map(({ name, box }) => ({ message: `${name} is ${size(box)}, expected at least ${width} × ${height}`, data: { width: tenth(box.width), height: tenth(box.height), expected: { width, height } } }));

/** Width divided by height, such as 1 for a square. A picture whose box is another shape is stretched or cropped. */
/** Data: the measured `ratio` and the `expected` one. */
export const aspectRatio = (ratio: number): Check => (elements) =>
  elements
    // The height that goes with the width may be off by a rounding difference, however large the box is.
    .filter(({ box }) => Math.abs(box.height - box.width / ratio) > TOLERANCE)
    .map(({ name, box }) => ({ message: `${name} is ${size(box)}, a ratio of ${(box.width / box.height).toFixed(2)}, expected ${ratio}`, data: { ratio: Math.round((box.width / box.height) * 100) / 100, expected: ratio } }));

const size = ({ width, height }: Rect) => `${points(width)} × ${points(height)}`;

/** `text` is the text or icon inside the box, `background` what fills most of it. */
export type ColorPart = 'text' | 'background';

/** What is wrong with a colour, if anything. Data: the `part`, the `measured` colour, and the `expected` token and its `hex`. */
export function checkColor(name: string, part: ColorPart, actual: Color, expected: Color, token: string, state?: string): Problem | undefined {
  if (sameColor(actual, expected)) return undefined;
  return {
    message: `the ${part} of ${state ? `${name} (${state})` : name} is ${hex(actual)}, expected ${token}, ${hex(expected)}`,
    data: { part, measured: hex(actual), expected: token, hex: hex(expected), ...(state ? { state } : {}) },
  };
}
