export type Platform = 'android' | 'ios';

/** A text style of the app, with the width of each character by its code point. */
export interface TextStyle {
  name: string;
  fontSize: number;
  lineHeight: number;
  bold: boolean;
  widths: Record<string, number>;
  /** Extra space after each character, as in the style's `letterSpacing`. */
  spacing: number;
  /** How much wider than `widths` the characters are, at another text size. */
  widen?: number;
}

/** How wide a text is on one line, or nothing when the font table misses a character. */
export function widthOf(text: string, { widths, spacing, widen = 1 }: TextStyle): number | undefined {
  let sum = 0;
  for (const character of text) {
    const width = widths[character.codePointAt(0)!];
    if (width === undefined) return undefined;
    sum += width + spacing;
  }
  return sum * widen;
}

/** How many lines a text takes in a box this wide: it breaks after spaces and hyphens, and inside a word only when it must. */
export function linesOf(text: string, style: TextStyle, width: number): number {
  let lines = 0;
  for (const paragraph of text.split('\n')) {
    lines++;
    let used = 0;
    for (const word of paragraph.match(/[^\s-]*-+|[^\s-]+|\s+/g) ?? []) {
      const length = widthOf(word, style)!;
      // Spaces at the end of a line take no room.
      if (used > 0 && used + length > width && word.trim()) {
        lines++;
        used = 0;
      }
      if (length > width && word.trim()) {
        const extra = Math.ceil(length / width) - 1;
        lines += extra;
        used = length - extra * width;
      } else used += length;
    }
  }
  return lines;
}
