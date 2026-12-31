// e2e typechecks this file too, through the capture code, and would not find the types otherwise.
/// <reference path="./pngjs.d.ts" />
import { readFileSync } from 'node:fs';
import { PNG } from 'pngjs';

import type { Rect, UiStyle } from '../ui-tree/index.ts';

/** `0xRRGGBB`. */
export type Color = number;

/** The picture of a screen. Boxes are in points, like everything else. */
export interface Pixels {
  /** The colours inside a box but outside the `except` boxes, with how many pixels each has, most common first. */
  count(box: Rect, except?: Rect[]): [Color, number][];
}

/** Reads a screenshot of a screen that is this many points wide. */
export function readPixels(file: string, screenWidth: number): Pixels {
  const { width, height, data } = PNG.sync.read(readFileSync(file));
  const scale = width / screenWidth;
  return {
    count(box, except = []) {
      const counts = new Map<Color, number>();
      const clamp = (value: number, most: number) => Math.max(0, Math.min(most, Math.round(value * scale)));
      const holes = except.map((hole) => ({
        left: clamp(hole.x, width),
        top: clamp(hole.y, height),
        right: clamp(hole.x + hole.width, width),
        bottom: clamp(hole.y + hole.height, height),
      }));
      for (let y = clamp(box.y, height); y < clamp(box.y + box.height, height); y++) {
        for (let x = clamp(box.x, width); x < clamp(box.x + box.width, width); x++) {
          if (holes.some((hole) => x >= hole.left && x < hole.right && y >= hole.top && y < hole.bottom)) continue;
          const at = (y * width + x) * 4;
          const color = (data[at]! << 16) | (data[at + 1]! << 8) | data[at + 2]!;
          counts.set(color, (counts.get(color) ?? 0) + 1);
        }
      }
      return [...counts].sort((a, b) => b[1] - a[1]);
    },
  };
}

/** The background of a box must fill at least this much of it. Over a photo or a gradient nothing does. */
const BACKGROUND_SHARE = 0.4;

/**
 * The background and the colour of the text or icon on it. The edges of
 * letters blend into the background in many shades, while their insides all
 * have the one colour, so that is the most common one after the background.
 * `except` are the boxes of what lies on top and has a background of its own.
 */
export function colorsIn(pixels: Pixels, box: Rect, except?: Rect[]): { background: Color; text?: Color } | undefined {
  const counts = pixels.count(box, except);
  const total = counts.reduce((sum, [, count]) => sum + count, 0);
  const [background, ...rest] = counts;
  if (!background || background[1] < total * BACKGROUND_SHARE) return undefined;
  return { background: background[0], ...(rest[0] ? { text: rest[0][0] } : {}) };
}

/** The colours that the source of an element knows. They count before what a screenshot shows. */
export const exactColors = ({ color, backgroundColor }: UiStyle = {}): { background?: Color; text?: Color } => ({
  ...(backgroundColor ? { background: parseHex(backgroundColor) } : {}),
  ...(color ? { text: parseHex(color) } : {}),
});

/** The exact colours of a screen as a picture of it, to tell its scheme without a screenshot. Each one counts for the whole box of its element. */
export const painted = (elements: readonly { box: Rect; style?: UiStyle }[]): Pixels => ({
  count: () => elements.flatMap(({ box, style }) => Object.values(exactColors(style)).map((color): [Color, number] => [color, box.width * box.height])),
});

/**
 * A box without its edges. A button can be round, up to half its height, and
 * then its corners show the page behind it. This is what fits inside the round
 * shape, and it leaves out the border too.
 */
export function withoutEdges({ x, y, width, height }: Rect): Rect {
  const edge = 0.15 * Math.min(width, height);
  return { x: x + edge, y: y + edge, width: width - 2 * edge, height: height - 2 * edge };
}

const schemes = new WeakMap<Pixels, string>();

/** The scheme, such as `light`, whose colours fill most of a screen. */
export function schemeOf(pixels: Pixels, box: Rect, palettes: Record<string, Record<string, Color>>): string {
  // Many rules ask this of the same screen, and counting all of it is slow.
  const known = schemes.get(pixels);
  if (known) return known;
  const counts = new Map<Color, number>();
  for (const [color, count] of pixels.count(box)) counts.set(color, (counts.get(color) ?? 0) + count);
  const area = (colors: Record<string, Color>) => [...new Set(Object.values(colors))].reduce((sum, color) => sum + (counts.get(color) ?? 0), 0);
  const scheme = Object.keys(palettes).sort((a, b) => area(palettes[b]!) - area(palettes[a]!))[0]!;
  schemes.set(pixels, scheme);
  return scheme;
}

/** The contrast of two colours as WCAG defines it, from 1 (the same) to 21 (black on white). */
export function contrast(a: Color, b: Color): number {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

function luminance(color: Color): number {
  const [red, green, blue] = channels(color).map((value) => {
    const share = value / 255;
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

const channels = (color: Color) => [color >> 16, (color >> 8) & 255, color & 255];

/** Whether two colours look the same: each channel is at most 3 of 255 apart. */
export const sameColor = (a: Color, b: Color) => channels(a).every((value, i) => Math.abs(value - channels(b)[i]!) <= 3);

/**
 * Whether two colours can be told apart, as a selected chip and the others must be: a contrast of at least
 * 1.25:1, or a channel that differs by a quarter of its range, so two hues of one lightness count too.
 */
export const toldApart = (a: Color, b: Color) =>
  contrast(a, b) >= 1.25 || channels(a).some((value, i) => Math.abs(value - channels(b)[i]!) >= 64);

export const hex = (color: Color) => `#${color.toString(16).padStart(6, '0').toUpperCase()}`;
export const parseHex = (text: string): Color => Number.parseInt(text.slice(1), 16);
