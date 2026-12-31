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

/** For an app without a design file. The checks that need one say so. */
export const NO_DESIGN: Design = { styles: { android: [], ios: [], web: [] }, colors: {}, sizes: {}, mayShorten: () => undefined };

/** Every field can be left out. */
interface DesignFile {
  'ios-app-label'?: string;
  /** A file in the W3C Design Tokens format. */
  tokens?: string;
  /** The width table of each font family. A phone that one leaves out has no text styles. */
  fonts?: Record<string, string | Partial<Record<'android' | 'ios', string>>>;
  'may-shorten'?: Record<string, number>;
}

type Token = { $type: string; $value: unknown };
type Group = { [name: string]: Token | Group };
type Length = { value: number; unit: string };
type Typography = { fontFamily: string; fontSize: Length; fontWeight: number | string; lineHeight: number; letterSpacing?: Length };

export async function loadDesign(file: string): Promise<Design> {
  const dir = dirname(file);
  const config = (parse(readFileSync(file, 'utf8')) ?? {}) as DesignFile;
  const only = Object.keys(config).filter((key) => !['ios-app-label', 'tokens', 'fonts', 'may-shorten'].includes(key));
  if (only.length) fail(`${file}: does not know "${only.join('", "')}"; the tokens are in the file that "tokens" names`);
  const iosAppLabel = config['ios-app-label'];
  if (iosAppLabel !== undefined && (typeof iosAppLabel !== 'string' || !iosAppLabel.trim())) fail(`${file}: ios-app-label must be a nonempty string`);
  const where = config.tokens;
  const tokens = where === undefined ? {} : (JSON.parse(readFileSync(resolve(dir, where), 'utf8')) as Group);
  for (const [family, font] of Object.entries(config.fonts ?? {})) {
    const wrong = typeof font === 'string' ? [] : Object.keys(font ?? {}).filter((key) => key !== 'android' && key !== 'ios');
    if (!font || wrong.length) fail(`${file}: the font "${family}" needs the name of a table, or one for android and ios`);
  }

  /** The tokens of a group, by name, each of this type. None when the file does not have the group. */
  const group = (path: string, type: string): Record<string, unknown> => {
    let node: Token | Group = tokens;
    for (const part of path.split('.')) node = (node as Group)[part] ?? {};
    if ('$type' in node) fail(`${where}: "${path}" must be a group of tokens`);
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

  const textTokens = group('text', 'typography') as Record<string, Typography>;
  const fontOf = (family: string, name: string, platform: 'android' | 'ios') => {
    const font = config.fonts?.[family] ?? fail(`${file}: no font for fontFamily "${family}" of style "${name}"`);
    return typeof font === 'string' ? font : font[platform];
  };
  const styles = (platform: 'android' | 'ios'): TextStyle[] => {
    // With only some of the styles, a text in another one would look cut off.
    if (!config.fonts || Object.entries(textTokens).some(([name, { fontFamily }]) => fontOf(fontFamily, name, platform) === undefined)) return [];
    return Object.entries(textTokens).map(([name, style]): TextStyle => {
      const fontSize = length(`text.${name}.fontSize`, style.fontSize);
      // The format gives the line height as a multiple of the size. Phones lay out to a hundredth.
      const lineHeight = Math.round(style.lineHeight * fontSize * 100) / 100;
      const table = fontOf(style.fontFamily, name, platform);
      const key = `${fontSize}/${style.fontWeight}`;
      const tables = JSON.parse(readFileSync(resolve(dir, `fonts/${table}.json`), 'utf8')) as Record<string, TextStyle['widths']>;
      const widths = tables[key] ?? fail(`fonts/${table}.json has no ${key}, which style "${name}" needs`);
      return { name, fontSize, lineHeight, bold: style.fontWeight === 'bold' || Number(style.fontWeight) >= 700, widths, spacing: style.letterSpacing ? length(`text.${name}.letterSpacing`, style.letterSpacing) : 0 };
    });
  };

  const colorTokens = tokens.color ?? {};
  if ('$type' in colorTokens || Object.values(colorTokens).some((scheme) => '$type' in scheme)) return fail(`${where}: "color" must have a group for each scheme, such as color.light`);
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
    styles: { ...NO_DESIGN.styles, android: styles('android'), ios: styles('ios') },
    colors,
    sizes,
    mayShorten: (id) => (id ? shortened.find(({ regex }) => regex.test(id))?.lines : undefined),
  };
}

function fail(message: string): never {
  throw new Error(message);
}
