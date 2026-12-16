import type { Rect } from '../capture/format.ts';
import { bottom, right } from '../screen.ts';
import { hex, sameColor, type Color } from '../colors.ts';
import { points, TOLERANCE } from './rule.ts';

/** A box with the name the spec gave it. */
export interface Named {
  name: string;
  box: Rect;
}

/**
 * What a spec file can say about elements. Each relation gets the elements in
 * the order the file lists them and returns what is wrong, if anything.
 * To add one, write it here: the loader and the schema check follow.
 */
export interface Relation {
  /** How many elements it takes. */
  elements: 'two' | 'two or more' | 'one or more';
  /** Extra settings it needs, as numbers. */
  settings?: readonly string[];
  optional?: readonly string[];
  /** Whether it compares sizes, which an element that is partly scrolled away does not show on Android. */
  sizes?: true;
  check(elements: Named[], settings: Record<string, number>): string[];
}

/** Checks each element against the next one. */
const pairs = (elements: Named[], check: (a: Named, b: Named) => string | undefined) =>
  elements.slice(1).flatMap((b, i) => check(elements[i]!, b) ?? []);

const edges = (side: string, edge: (box: Rect) => number): Relation => ({
  elements: 'two or more',
  check: (elements) =>
    pairs(elements, (a, b) => {
      const off = Math.abs(edge(a.box) - edge(b.box));
      return off > TOLERANCE ? `the ${side} edges of ${a.name} and ${b.name} are ${points(off)} apart` : undefined;
    }),
});

/** What a spec says about the colours of elements. They are read from the screenshot. */
export interface ColorRelation {
  elements: 'one or more';
  /** Which colour it is about. */
  color: 'text' | 'background';
}

/** Each takes `is`, the name of a colour in the design tokens, so that one rule holds in light and dark mode. */
export const colorRelations: Record<string, ColorRelation> = {
  /** The text or icon inside the box. */
  'text-color': { elements: 'one or more', color: 'text' },
  /** What fills most of the box. */
  background: { elements: 'one or more', color: 'background' },
};

/** What is wrong with a colour, if anything. */
export function checkColor(name: string, part: ColorRelation['color'], actual: Color, expected: Color, token: string): string | undefined {
  if (sameColor(actual, expected)) return undefined;
  return `the ${part === 'text' ? 'text' : 'background'} of ${name} is ${hex(actual)}, expected ${token}, ${hex(expected)}`;
}

export const relations: Record<string, Relation> = {
  /** Each is below the one before, without overlapping. */
  stacked: {
    elements: 'two or more',
    optional: ['gap'],
    check: (elements, { gap = 0 }) =>
      pairs(elements, (a, b) => {
        const space = b.box.y - bottom(a.box);
        return space < gap - TOLERANCE ? `${b.name} starts ${points(space)} below ${a.name}, expected at least ${points(gap)}` : undefined;
      }),
  },
  /** Each is to the right of the one before, without overlapping. */
  'in-row': {
    elements: 'two or more',
    optional: ['gap'],
    check: (elements, { gap = 0 }) =>
      pairs(elements, (a, b) => {
        const space = b.box.x - right(a.box);
        return space < gap - TOLERANCE ? `${b.name} starts ${points(space)} right of ${a.name}, expected at least ${points(gap)}` : undefined;
      }),
  },
  'align-left': edges('left', (box) => box.x),
  'align-right': edges('right', right),
  /** The first is completely inside the second. */
  inside: {
    elements: 'two',
    check([inner, outer]) {
      const over = Math.max(
        outer!.box.x - inner!.box.x,
        outer!.box.y - inner!.box.y,
        right(inner!.box) - right(outer!.box),
        bottom(inner!.box) - bottom(outer!.box),
      );
      return over > TOLERANCE ? [`${inner!.name} sticks out of ${outer!.name} by ${points(over)}`] : [];
    },
  },
  'same-size': {
    elements: 'two or more',
    sizes: true,
    check: (elements) =>
      pairs(elements, (a, b) =>
        Math.abs(a.box.width - b.box.width) > TOLERANCE || Math.abs(a.box.height - b.box.height) > TOLERANCE
          ? `${a.name} is ${points(a.box.width)} × ${points(a.box.height)}, but ${b.name} is ${points(b.box.width)} × ${points(b.box.height)}`
          : undefined,
      ),
  },
  /** The same height, whatever the width: for one-line texts, the same text size with nothing cut. */
  'same-height': {
    elements: 'two or more',
    sizes: true,
    check: (elements) =>
      pairs(elements, (a, b) =>
        Math.abs(a.box.height - b.box.height) > TOLERANCE
          ? `${a.name} is ${points(a.box.height)} high, but ${b.name} is ${points(b.box.height)}`
          : undefined,
      ),
  },
  /** Width divided by height, such as 1 for a square. A picture whose box is another shape is stretched or cropped. */
  'aspect-ratio': {
    elements: 'one or more',
    sizes: true,
    settings: ['ratio'],
    check: (elements, { ratio = 1 }) =>
      elements
        // The height that goes with the width may be off by a rounding difference, however large the box is.
        .filter(({ box }) => Math.abs(box.height - box.width / ratio) > TOLERANCE)
        .map(({ name, box }) => `${name} is ${points(box.width)} × ${points(box.height)}, a ratio of ${(box.width / box.height).toFixed(2)}, expected ${ratio}`),
  },
  'min-size': {
    elements: 'one or more',
    sizes: true,
    settings: ['width', 'height'],
    check: (elements, { width = 0, height = 0 }) =>
      elements
        .filter(({ box }) => box.width < width - TOLERANCE || box.height < height - TOLERANCE)
        .map(({ name, box }) => `${name} is ${points(box.width)} × ${points(box.height)}, expected at least ${width} × ${height}`),
  },
};
