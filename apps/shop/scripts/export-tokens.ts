/**
 * Writes the design tokens of the shop to oracles/layout/tokens.json, in the
 * W3C Design Tokens format, for the layout oracle. Another app writes the same
 * file from its own tokens with a script like this one.
 *
 *   node scripts/export-tokens.ts           write the file
 *   node scripts/export-tokens.ts --check   fail when the file is not what this would write
 *
 * The file is committed, so a change to a token shows in review, and CI runs
 * `--check` so the file can't fall behind.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { relative } from 'node:path';

import { MIN_TOUCH, palette, space, type } from '../src/theme/tokens.ts';

const OUT = new URL('../../../oracles/layout/tokens.json', import.meta.url).pathname;

type Token = { $type: string; $value: unknown };
type Group = { [name: string]: Token | Group };

/** sRGB, with the hex the app uses, so a reader can take either. */
function color(hex: string): Token {
  const channel = (at: number) => Math.round((parseInt(hex.slice(at, at + 2), 16) / 255) * 10_000) / 10_000;
  return { $type: 'color', $value: { colorSpace: 'srgb', components: [channel(1), channel(3), channel(5)], hex: hex.toUpperCase() } };
}

/** React Native lengths are points on iOS and dp on Android, which the format has no unit for. `px` stands for both. */
const length = (value: number) => ({ value, unit: 'px' });
const dimension = (value: number): Token => ({ $type: 'dimension', $value: length(value) });

/** The format gives line height as a multiple of the font size. */
function typography(style: { fontSize: number; lineHeight: number; fontWeight?: string; fontFamily?: string; letterSpacing?: number }): Token {
  return {
    $type: 'typography',
    $value: {
      // The phone's own font, unless a style names one.
      fontFamily: style.fontFamily ?? 'system-ui',
      fontSize: length(style.fontSize),
      fontWeight: Number(style.fontWeight ?? 400),
      lineHeight: Math.round((style.lineHeight / style.fontSize) * 10_000) / 10_000,
      letterSpacing: length(style.letterSpacing ?? 0),
    },
  };
}

const map = <T>(entries: Record<string, T>, token: (value: T) => Token | Group): Group =>
  Object.fromEntries(Object.entries(entries).map(([name, value]) => [name, token(value)]));

const tokens: Group = {
  // One set of colours for each scheme.
  color: map(palette, (scheme) => map(scheme as Record<string, string>, color)),
  space: map(space, dimension),
  size: { touch: dimension(MIN_TOUCH) },
  text: map(type, typography),
};

/** One token per line, so a changed value is a one-line diff. */
function format(group: Group, indent = '  '): string {
  const lines = Object.entries(group).map(([name, value]) =>
    '$type' in value ? `${indent}${JSON.stringify(name)}: ${JSON.stringify(value)}` : `${indent}${JSON.stringify(name)}: ${format(value as Group, `${indent}  `)}`,
  );
  return `{\n${lines.join(',\n')}\n${indent.slice(2)}}`;
}

/** Every token by its path, such as `color.light.primary`, as text. */
function flatten(group: Group, path: string[] = []): Map<string, string> {
  const out = new Map<string, string>();
  for (const [name, value] of Object.entries(group)) {
    if ('$type' in value) out.set([...path, name].join('.'), JSON.stringify((value as Token).$value));
    else for (const [key, text] of flatten(value as Group, [...path, name])) out.set(key, text);
  }
  return out;
}

const text = `${format(tokens)}\n`;
if (process.argv.includes('--check')) {
  let committed: Group = {};
  try {
    committed = JSON.parse(readFileSync(OUT, 'utf8')) as Group;
  } catch {
    // A missing or broken file differs in every token.
  }
  const [before, after] = [flatten(committed), flatten(tokens)];
  const changes = [...new Set([...before.keys(), ...after.keys()])]
    .filter((key) => before.get(key) !== after.get(key))
    .map((key) => `  ${key}: ${before.get(key) ?? '(none)'} → ${after.get(key) ?? '(removed)'}`);
  if (changes.length || readFileSync(OUT, 'utf8') !== text) {
    console.error(`${relative(process.cwd(), OUT)} is not what the app's tokens give:\n${changes.join('\n') || '  (only its formatting)'}`);
    console.error('Run `node apps/shop/scripts/export-tokens.ts` and commit the file, if the change to the tokens is meant.');
    process.exit(1);
  }
  console.log(`${relative(process.cwd(), OUT)} matches the app's tokens`);
} else {
  writeFileSync(OUT, text);
  console.log(`wrote ${relative(process.cwd(), OUT)}`);
}
