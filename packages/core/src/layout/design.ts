import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type { Platform } from '../ui-tree/index.ts';
import { parse } from 'yaml';

import { parseHex, type Color } from './colors.ts';
import type { TextStyle } from './text.ts';

/** The design file of an app, loaded, with the design tokens it points to. */
export interface Design {
  iosAppLabel?: string;
  styles: Record<Platform, TextStyle[]>;
  /** The app's colours by scheme, such as `light`, and then by name, such as `primary`. */
  colors: Record<string, Record<string, Color>>;
  /** Lengths in points, by the name specs use, such as `space.sm`. */
  sizes: Record<string, number>;
  /** The lines a text keeps when the design shortens it, or nothing when it must fit. */
  mayShorten(id: string | undefined): number | undefined;
}

interface DesignFile {
  'ios-app-label'?: string;
  /** A file in the W3C Design Tokens format. */
  tokens: string;
  /** Left out when the source measures each text itself. */
  fonts?: Record<string, string | Record<'android' | 'ios', string>>;
  'may-shorten'?: Record<string, number>;
}

type Token = { $type: string; $value: unknown };
type Group = { [name: string]: Token | Group };
type Length = { value: number; unit: string };
type Typography = { fontFamily: string; fontSize: Length; fontWeight: number | string; lineHeight: number; letterSpacing?: Length };

export async function loadDesign(file: string): Promise<Design> {
  const dir = dirname(file);
  const config = parse(readFileSync(file, 'utf8')) as DesignFile;
  const only = Object.keys(config).filter((key) => !['ios-app-label', 'tokens', 'fonts', 'may-shorten'].includes(key));
  if (only.length) fail(`${file}: does not know "${only.join('", "')}"; the tokens are in the file that "tokens" names`);
  const iosAppLabel = config['ios-app-label'];
  if (iosAppLabel !== undefined && (typeof iosAppLabel !== 'string' || !iosAppLabel.trim())) fail(`${file}: ios-app-label must be a nonempty string`);
  const where = config.tokens;
  const tokens = JSON.parse(readFileSync(resolve(dir, where), 'utf8')) as Group;

  /** The tokens of a group, by name, each of this type. */
  const group = (path: string, type: string): Record<string, unknown> => {
    let node: Token | Group | undefined = tokens;
    for (const part of path.split('.')) node = node && !('$type' in node) ? (node as Group)[part] : undefined;
    if (!node || '$type' in node) fail(`${where} has no group "${path}"`);
    return Object.fromEntries(
      Object.entries(node as Group).map(([name, token]) => {
        if (!('$type' in token) || token.$type !== type) fail(`${where}: ${path}.${name} must be a token of type ${type}`);
        return [name, (token as Token).$value];
      }),
    );
  };
  const length = (path: string, value: unknown): number => {
    const { value: number, unit } = (value ?? {}) as Partial<Length>;
    if (typeof number !== 'number' || unit !== 'px') fail(`${where}: ${path} must be a dimension in px, which stands for points on iOS and dp on Android`);
    return number;
  };

  const { fonts } = config;
  const textTokens = fonts ? (group('text', 'typography') as Record<string, Typography>) : {};
  const styles = (platform: 'android' | 'ios') =>
    Object.entries(textTokens).map(([name, style]): TextStyle => {
      const fontSize = length(`text.${name}.fontSize`, style.fontSize);
      // The format gives the line height as a multiple of the size. Phones lay out to a hundredth.
      const lineHeight = Math.round(style.lineHeight * fontSize * 100) / 100;
      const font = fonts![style.fontFamily] ?? fail(`${file}: no font for fontFamily "${style.fontFamily}" of style "${name}"`);
      const table = typeof font === 'string' ? font : font[platform];
      const key = `${fontSize}/${style.fontWeight}`;
      const tables = JSON.parse(readFileSync(resolve(dir, `fonts/${table}.json`), 'utf8')) as Record<string, TextStyle['widths']>;
      const widths = tables[key] ?? fail(`fonts/${table}.json has no ${key}, which style "${name}" needs`);
      return { name, fontSize, lineHeight, bold: style.fontWeight === 'bold' || Number(style.fontWeight) >= 700, widths, spacing: style.letterSpacing ? length(`text.${name}.letterSpacing`, style.letterSpacing) : 0 };
    });

  const colorTokens = tokens.color;
  if (!colorTokens || '$type' in colorTokens) return fail(`${where} has no group "color" with a group for each scheme`);
  const colors = Object.fromEntries(
    Object.keys(colorTokens).map((scheme) => [
      scheme,
      Object.fromEntries(Object.entries(group(`color.${scheme}`, 'color')).map(([name, value]) => [name, parseHex(((value ?? {}) as { hex?: string }).hex ?? fail(`${where}: color.${scheme}.${name} needs a hex`))])),
    ]),
  );
  const sizes = Object.fromEntries(
    ['space', 'size'].flatMap((prefix) => Object.entries(group(prefix, 'dimension')).map(([name, value]) => [`${prefix}.${name}`, length(`${prefix}.${name}`, value)])),
  ) as Record<string, number>;

  const shortened = Object.entries(config['may-shorten'] ?? {}).map(([pattern, lines]) => ({
    regex: new RegExp(`^${pattern.split('*').map((part) => part.replace(/[^\w-]/g, '\\$&')).join('.+')}$`),
    lines,
  }));
  return {
    iosAppLabel,
    // No width table says how wide a browser draws text, so texts there are not checked against one.
    styles: { android: styles('android'), ios: styles('ios'), web: [] },
    colors,
    sizes,
    mayShorten: (id) => (id ? shortened.find(({ regex }) => regex.test(id))?.lines : undefined),
  };
}

function fail(message: string): never {
  throw new Error(message);
}
