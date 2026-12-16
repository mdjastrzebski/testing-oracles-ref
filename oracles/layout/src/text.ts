import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parse } from 'yaml';

export type Platform = 'android' | 'ios';

/** A text style of the app, with the width of each character by its code point. */
export interface TextStyle {
  name: string;
  fontSize: number;
  lineHeight: number;
  widths: Record<string, number>;
  /** Extra space after each character, as in the style's `letterSpacing`. */
  spacing: number;
  /** How much wider than `widths` the characters are, at another text size. */
  widen?: number;
}

/** `text.yaml`, loaded. */
export interface TextConfig {
  styles: Record<Platform, TextStyle[]>;
  /** The lines a text keeps when the design shortens it, or nothing when it must fit. */
  mayShorten(id: string | undefined): number | undefined;
}

type Tokens = Record<string, { fontSize: number; lineHeight: number; fontWeight?: string; fontFamily?: string; letterSpacing?: number }>;

interface TextFile {
  styles: string;
  export: string;
  fonts: Record<string, string | Record<Platform, string>>;
  'may-shorten'?: Record<string, number>;
}

export async function loadText(file: string): Promise<TextConfig> {
  const dir = dirname(file);
  const config = parse(readFileSync(file, 'utf8')) as TextFile;
  const tokens = ((await import(pathToFileURL(resolve(dir, config.styles)).href)) as Record<string, Tokens>)[config.export];
  if (!tokens) throw new Error(`${config.styles} does not export "${config.export}"`);

  const styles = (platform: Platform) =>
    Object.entries(tokens).map(([name, { fontSize, lineHeight, fontWeight = '400', fontFamily = 'default', letterSpacing = 0 }]): TextStyle => {
      const font = config.fonts[fontFamily];
      if (!font) throw new Error(`${file}: no font for fontFamily "${fontFamily}" of style "${name}"`);
      const table = typeof font === 'string' ? font : font[platform];
      const key = `${fontSize}/${fontWeight}`;
      const widths = (JSON.parse(readFileSync(resolve(dir, `fonts/${table}.json`), 'utf8')) as Record<string, TextStyle['widths']>)[key];
      if (!widths) throw new Error(`fonts/${table}.json has no ${key}, which style "${name}" needs; see scripts/font-widths.swift`);
      return { name, fontSize, lineHeight, widths, spacing: letterSpacing };
    });

  const shortened = Object.entries(config['may-shorten'] ?? {}).map(([pattern, lines]) => ({
    regex: new RegExp(`^${pattern.split('*').map((part) => part.replace(/[^\w-]/g, '\\$&')).join('.+')}$`),
    lines,
  }));
  return {
    styles: { android: styles('android'), ios: styles('ios') },
    mayShorten: (id) => (id ? shortened.find(({ regex }) => regex.test(id))?.lines : undefined),
  };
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
