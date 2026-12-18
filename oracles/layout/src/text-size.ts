import type { Platform, TextStyle } from './text.ts';

/**
 * What the phone's text size setting does to a style. Both platforms scale the
 * font size and the line height, each in its own way.
 */

/** iOS multiplies all sizes by one factor for each of its twelve settings. These are the ones React Native uses. */
export const IOS_FACTORS = [1, 0.823, 0.882, 0.941, 1.118, 1.235, 1.353, 1.786, 2.143, 2.643, 3.143, 3.571];

/** iOS's settings as `simctl ui content_size` names them, in the order of `IOS_FACTORS`. */
const IOS_SIZES = [
  'large', 'extra-small', 'small', 'medium', 'extra-large', 'extra-extra-large', 'extra-extra-extra-large',
  'accessibility-medium', 'accessibility-large', 'accessibility-extra-large', 'accessibility-extra-extra-large', 'accessibility-extra-extra-extra-large',
];

/** The factor of a saved text size setting: a number on Android, a name on iOS. Nothing for one this does not know. */
export function factorOf(textSize: string | undefined, platform: Platform): number | undefined {
  if (textSize === undefined) return undefined;
  if (platform === 'android') {
    const factor = Number(textSize);
    return Number.isFinite(factor) && factor > 0 ? factor : undefined;
  }
  const at = IOS_SIZES.indexOf(textSize);
  return at < 0 ? undefined : IOS_FACTORS[at];
}

/**
 * Android enlarges small text more than large text. The tables are Android's
 * own (FontScaleConverterFactory): sizes in SP, and what each becomes in dp.
 * Between two tables, and between two sizes, it interpolates.
 */
const SP = [0, 8, 10, 12, 14, 18, 20, 24, 30, 100];
const ANDROID_TABLES: [factor: number, dp: number[]][] = [
  [1, SP],
  [1.15, [0, 9.2, 11.5, 13.8, 16.4, 19.8, 21.8, 25.2, 30, 100]],
  [1.3, [0, 10.4, 13, 15.6, 18.8, 21.6, 23.6, 26.4, 30, 100]],
  [1.5, [0, 12, 15, 18, 22, 24, 26, 28, 30, 100]],
  [1.8, [0, 14.4, 18, 21.6, 24.4, 27.6, 30.8, 32.8, 34.8, 100]],
  [2, [0, 16, 20, 24, 26, 30, 34, 36, 38, 100]],
];

/** The size in dp of a size in SP. */
export function androidSize(sp: number, factor: number): number {
  // Android only uses the tables to enlarge text.
  if (factor < 1.03 || factor > 2) return sp * factor;
  const at = ANDROID_TABLES.findIndex(([known]) => known >= factor);
  const [high, highTable] = ANDROID_TABLES[at]!;
  const [low, lowTable] = ANDROID_TABLES[at - 1]!;
  const share = (factor - low) / (high - low);
  return between(sp, lowTable) * (1 - share) + between(sp, highTable) * share;
}

function between(sp: number, dp: number[]): number {
  const at = Math.max(1, SP.findIndex((known) => known >= sp));
  const share = (sp - SP[at - 1]!) / (SP[at]! - SP[at - 1]!);
  return dp[at - 1]! * (1 - share) + dp[at]! * share;
}

/** A style at another text size. Its characters widen with the font. */
export function scaled(style: TextStyle, platform: Platform, factor: number): TextStyle {
  if (factor === 1) return style;
  const size = (value: number) => (platform === 'android' ? androidSize(value, factor) : value * factor);
  return {
    ...style,
    fontSize: size(style.fontSize),
    lineHeight: size(style.lineHeight),
    widen: size(style.fontSize) / style.fontSize,
  };
}
