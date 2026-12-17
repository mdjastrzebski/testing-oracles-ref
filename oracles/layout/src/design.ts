import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parse } from 'yaml';

import { parseHex, type Color } from './colors.ts';
import type { Platform, TextStyle } from './text.ts';

/** `design.yaml`, loaded, with the design tokens it points to. */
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

type TextTokens = Record<string, { fontSize: number; lineHeight: number; fontWeight?: string; fontFamily?: string; letterSpacing?: number }>;
type ColorTokens = Record<string, Record<string, string>>;

interface DesignFile {
  'ios-app-label'?: string;
  tokens: string;
  'text-styles': string;
  colors: string;
  space: string;
  size: Record<string, string>;
  fonts: Record<string, string | Record<Platform, string>>;
  'may-shorten'?: Record<string, number>;
}

export async function loadDesign(file: string): Promise<Design> {
  const dir = dirname(file);
  const config = parse(readFileSync(file, 'utf8')) as DesignFile;
  const iosAppLabel = config['ios-app-label'];
  if (iosAppLabel !== undefined && (typeof iosAppLabel !== 'string' || !iosAppLabel.trim())) fail(`${file}: ios-app-label must be a nonempty string`);
  const tokens = (await import(pathToFileURL(resolve(dir, config.tokens)).href)) as Record<string, unknown>;
  const exported = (name: string) => tokens[name] ?? fail(`${config.tokens} does not export "${name}"`);
  const textTokens = exported(config['text-styles']) as TextTokens;
  const colorTokens = exported(config.colors) as ColorTokens;

  const styles = (platform: Platform) =>
    Object.entries(textTokens).map(([name, { fontSize, lineHeight, fontWeight = '400', fontFamily = 'default', letterSpacing = 0 }]): TextStyle => {
      const font = config.fonts[fontFamily] ?? fail(`${file}: no font for fontFamily "${fontFamily}" of style "${name}"`);
      const table = typeof font === 'string' ? font : font[platform];
      const key = `${fontSize}/${fontWeight}`;
      const tables = JSON.parse(readFileSync(resolve(dir, `fonts/${table}.json`), 'utf8')) as Record<string, TextStyle['widths']>;
      const widths = tables[key] ?? fail(`fonts/${table}.json has no ${key}, which style "${name}" needs; see scripts/font-widths.swift`);
      return { name, fontSize, lineHeight, widths, spacing: letterSpacing };
    });

  const length = (name: string, value: unknown) => (typeof value === 'number' ? value : fail(`${config.tokens}: "${name}" is not a number`));
  const sizes = Object.fromEntries([
    ...Object.entries(exported(config.space) as Record<string, unknown>).map(([name, value]) => [`space.${name}`, length(name, value)]),
    ...Object.entries(config.size).map(([name, token]) => [`size.${name}`, length(token, exported(token))]),
  ]) as Record<string, number>;

  const shortened = Object.entries(config['may-shorten'] ?? {}).map(([pattern, lines]) => ({
    regex: new RegExp(`^${pattern.split('*').map((part) => part.replace(/[^\w-]/g, '\\$&')).join('.+')}$`),
    lines,
  }));
  return {
    iosAppLabel,
    styles: { android: styles('android'), ios: styles('ios') },
    colors: Object.fromEntries(
      Object.entries(colorTokens).map(([scheme, colors]) => [scheme, Object.fromEntries(Object.entries(colors).map(([name, value]) => [name, parseHex(value)]))]),
    ),
    sizes,
    mayShorten: (id) => (id ? shortened.find(({ regex }) => regex.test(id))?.lines : undefined),
  };
}

function fail(message: string): never {
  throw new Error(message);
}
