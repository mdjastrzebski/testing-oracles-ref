import type { Rect } from './tree.ts';

export const right = (rect: Rect) => rect.x + rect.width;
export const bottom = (rect: Rect) => rect.y + rect.height;
export const isEmpty = (rect: Rect) => rect.width <= 0 || rect.height <= 0;

/** How far two rects reach into each other, on the axis where they do so least. Negative when apart. */
export function overlap(a: Rect, b: Rect): number {
  return Math.min(
    Math.min(right(a), right(b)) - Math.max(a.x, b.x),
    Math.min(bottom(a), bottom(b)) - Math.max(a.y, b.y),
  );
}
