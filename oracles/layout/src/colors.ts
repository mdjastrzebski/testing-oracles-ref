// e2e typechecks this file too, through the capture code, and would not find the types otherwise.
/// <reference path="./pngjs.d.ts" />
import { readFileSync } from 'node:fs';
import { PNG } from 'pngjs';

import type { Rect } from './capture/format.ts';

/** `0xRRGGBB`. */
export type Color = number;

/** The picture of a screen. Boxes are in points, like everything else. */
export interface Pixels {
  /** The colours inside a box, with how many pixels each has, most common first. */
  count(box: Rect): [Color, number][];
}

/** Reads a screenshot of a screen that is this many points wide. */
export function readPixels(file: string, screenWidth: number): Pixels {
  const { width, height, data } = PNG.sync.read(readFileSync(file));
  const scale = width / screenWidth;
  return {
    count(box) {
      const counts = new Map<Color, number>();
      const clamp = (value: number, most: number) => Math.max(0, Math.min(most, Math.round(value * scale)));
      for (let y = clamp(box.y, height); y < clamp(box.y + box.height, height); y++) {
        for (let x = clamp(box.x, width); x < clamp(box.x + box.width, width); x++) {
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
 */
export function colorsIn(pixels: Pixels, box: Rect): { background: Color; text?: Color } | undefined {
  const counts = pixels.count(box);
  const total = counts.reduce((sum, [, count]) => sum + count, 0);
  const [background, ...rest] = counts;
  if (!background || background[1] < total * BACKGROUND_SHARE) return undefined;
  return { background: background[0], ...(rest[0] ? { text: rest[0][0] } : {}) };
}

/** The scheme, such as `light`, whose colours fill most of a screen. */
export function schemeOf(pixels: Pixels, box: Rect, schemes: Record<string, Record<string, Color>>): string {
  const counts = new Map(pixels.count(box));
  const area = (colors: Record<string, Color>) => [...new Set(Object.values(colors))].reduce((sum, color) => sum + (counts.get(color) ?? 0), 0);
  return Object.keys(schemes).sort((a, b) => area(schemes[b]!) - area(schemes[a]!))[0]!;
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

export const hex = (color: Color) => `#${color.toString(16).padStart(6, '0').toUpperCase()}`;
export const parseHex = (text: string): Color => Number.parseInt(text.slice(1), 16);
