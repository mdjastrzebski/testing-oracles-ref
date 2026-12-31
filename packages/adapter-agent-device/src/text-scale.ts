/** iOS's text size settings as `simctl ui content_size` names them, with the factor React Native multiplies sizes by. */
const IOS_SCALES: Record<string, number> = {
  'extra-small': 0.823,
  small: 0.882,
  medium: 0.941,
  large: 1,
  'extra-large': 1.118,
  'extra-extra-large': 1.235,
  'extra-extra-extra-large': 1.353,
  'accessibility-medium': 1.786,
  'accessibility-large': 2.143,
  'accessibility-extra-large': 2.643,
  'accessibility-extra-extra-large': 3.143,
  'accessibility-extra-extra-extra-large': 3.571,
};

/** The scale of a saved text size setting: a number on Android, a name on iOS. Nothing for one this does not know. */
export function textScaleOf(textSize: string | undefined, platform: 'android' | 'ios'): number | undefined {
  if (textSize === undefined) return undefined;
  if (platform === 'ios') return Object.hasOwn(IOS_SCALES, textSize) ? IOS_SCALES[textSize] : undefined;
  const scale = Number(textSize);
  return Number.isFinite(scale) && scale > 0 ? scale : undefined;
}
