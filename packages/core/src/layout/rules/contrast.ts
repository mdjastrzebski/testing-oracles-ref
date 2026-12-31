import type { UiRole } from '../../ui-tree/index.ts';

import { colorsIn, contrast, exactColors, hex, withoutEdges } from '../colors.ts';
import { isControl, isDisabled, isText, nameOf, tabBarOf, type Element, type Screen } from '../screen.ts';
import type { Design } from '../design.ts';
import type { TextStyle } from '../text.ts';
import { DEFAULTS, type Finding, type Rule } from './rule.ts';
import { canFillLines, isOneLineOf, possibleStyles } from './text-fit.ts';

/** What WCAG asks of normal text. */
const TEXT = 4.5;
/** What WCAG asks of large text, and of icons. */
const LARGE = 3;

/**
 * What WCAG calls large: 18 pt, or 14 pt in bold, in the points of print. On a phone's screen that is 24 and 18.66.
 * It is about the size in the design, so what the phone's text size setting adds does not count.
 */
const isLarge = ({ fontSize, widen = 1, bold }: Pick<TextStyle, 'fontSize' | 'widen' | 'bold'>) => fontSize / widen >= (bold ? 18.66 : 24);

const FIELDS = new Set<UiRole>(['text-field']);

/**
 * Texts that are hard to read on their background. The exact colours and size of a text count where its source gives
 * them. Else the colours are those of the screenshot, and the size is worked out from the design.
 */
export const readable = (design: Design): Rule => ({
  name: 'contrast',
  check(screen: Screen, limits = DEFAULTS) {
    const { pixels } = screen;
    const findings: Finding[] = [];
    let checked = false;
    let unsized = false;
    const sized = design.styles[screen.platform].length > 0;
    const stylesFor = possibleStyles(screen, design);
    for (const element of screen.elements) {
      const usual = leastFor(screen, element, stylesFor);
      const least = usual && limits.enabled(element) ? limits.limit(usual, element) : undefined;
      // WCAG leaves out what is disabled.
      if (!least || isDisabled(element) || element.seen.state !== 'whole') continue;
      const exact = exactColors(element.style);
      const read = pixels && (exact.background === undefined || exact.text === undefined) ? colorsIn(pixels, isControl(element) ? withoutEdges(element.box) : element.box) : undefined;
      const background = exact.background ?? read?.background;
      // A text in one colour can't be read. A field in one colour is an empty one without a hint.
      const text = exact.text ?? read?.text ?? (isText(element) ? read?.background : undefined);
      if (background === undefined || text === undefined) continue;
      const ratio = contrast(background, text);
      // Without a style to compare with, the text may be a large one, for which this is enough.
      if (isText(element) && !sized && element.style?.fontSize === undefined && ratio >= LARGE && ratio < TEXT) {
        unsized = true;
        continue;
      }
      checked = true;
      if (ratio >= least) continue;
      const what = isText(element) ? '' : 'the text in ';
      findings.push({
        rule: 'contrast',
        elements: { [nameOf(element)]: element.box },
        message: `${what}${nameOf(element)} is ${hex(text)} on ${hex(background)}, a contrast of ${ratio.toFixed(2)}:1, under ${least}:1`,
        data: { text: hex(text), background: hex(background), ratio: Math.round(ratio * 100) / 100, min: least },
      });
    }
    if (!checked && !unsized && !pixels) return { findings, notChecked: 'the capture has no screenshot' };
    return checked ? { findings } : { findings, notChecked: unsized ? 'the size of the text is unknown, and only a large one is easy to read in these colours' : 'no text was in full view on a plain background' };
  },
});

/** The contrast an element must have, or nothing when it has no text of its own to read. */
function leastFor(screen: Screen, element: Element, stylesFor: (element: Element) => TextStyle[]): number | undefined {
  // Symbols such as "♥" are not text.
  const hasLetters = /[\p{L}\p{N}]/u.test(element.label);
  const { color, fontSize, fontWeight = 400 } = element.style ?? {};
  const exact = fontSize === undefined ? undefined : isLarge({ fontSize, widen: screen.textScale ?? 1, bold: fontWeight >= 700 }) ? LARGE : TEXT;
  if (isText(element)) {
    if (!hasLetters) return undefined;
    if (exact) return exact;
    // Most captures do not say the style, and padding makes the box of a small text as high as that of a large one.
    // So unless the box is just the size of the text in a large style, the text is held to the limit for a small one.
    // A style is not one of the text's when the box holds more of its lines than the text wraps to.
    const styles = stylesFor(element).filter((style) => canFillLines(element, style));
    return styles.length && styles.every((style) => isLarge(style) && isOneLineOf(element, style)) ? LARGE : TEXT;
  }
  // What is typed in a field, or its hint. In the one that has the focus, the cursor and a selection have colours too.
  if (FIELDS.has(element.role)) return element.focused ? undefined : (exact ?? TEXT);
  // iOS does not list the text inside a button. It may be an icon just as well, so it gets the limit for those.
  // Buttons without a testID are the system's, and so are the tabs.
  const tabBar = tabBarOf(screen, element);
  const inTabBar = tabBar && element.box.y >= tabBar.y;
  const alone = !screen.elements.some(({ parent }) => parent === element);
  // A source that gives the colour and the size of its text says that it is no icon.
  if (exact && color && hasLetters && isControl(element)) return alone && !inTabBar ? exact : undefined;
  return element.role === 'button' && element.id && alone && !inTabBar ? LARGE : undefined;
}
