import { bottom } from '../../ui-tree/index.ts';

import { isText, nameOf, tabBarOf, type Element, type Screen } from '../screen.ts';
import { IOS_FACTORS, scaled } from '../text-size.ts';
import type { Design } from '../design.ts';
import { linesOf, widthOf, type TextStyle } from '../text.ts';
import { DEFAULTS, points, tenth, TOLERANCE, type Finding, type Rule } from './rule.ts';

/** Adding up characters ignores how pairs of letters close up, which makes a text up to 4% too wide. */
const SLACK = 1.05;

/**
 * Texts that need more room than their box has, so the phone cuts them off or
 * ends them with "…". A capture always holds the full text.
 *
 * It does not hold the style, so every style whose lines fill the box exactly
 * is tried, and a text is reported only when it fits in none of them.
 */
export const textFit = (design: Design): Rule => ({
  name: 'text-fit',
  check(screen, limits = DEFAULTS) {
    if (!design.styles[screen.platform].length) return { findings: [], notChecked: `the design has no font for ${screen.platform}, so the room that a text needs is unknown` };
    const texts = screen.elements.filter((element) => isText(element) && isChecked(element, screen, design));
    if (!texts.length) return { findings: [], notChecked: 'no text was whole: completely in view, and not covered' };
    const styles = stylesOn(screen, texts, design);
    if (!styles) return { findings: [], notChecked: screen.platform === 'ios' ? 'the capture does not say the text size, and most texts are in none of the text styles at any size' : 'the screen does not say its text size' };

    const findings = texts.flatMap((element): Finding[] => {
      if (!limits.enabled(element)) return [];
      const { box, label } = element;
      const exact = styles.filter((style) => fills(box.height, style));
      const kept = design.mayShorten(element.id) ?? Infinity;
      const tries = (exact.length ? exact : styles).map((style) => ({
        style,
        needed: Math.min(kept, linesOf(label, style, box.width * SLACK + TOLERANCE)),
      }));
      if (tries.some(({ style, needed }) => needed * style.lineHeight <= box.height + TOLERANCE)) return [];
      // The style that comes closest, so the report never overstates it.
      const { style, needed } = tries.sort((a, b) => a.needed * a.style.lineHeight - b.needed * b.style.lineHeight)[0]!;
      const room = Math.floor((box.height + TOLERANCE) / style.lineHeight);
      const wide = widthOf(label, style)!;
      const width = room === 1 && needed > 1 ? `: it is ${points(wide)} wide, in a box of ${points(box.width)}` : '';
      return [
        {
          rule: 'text-fit',
          elements: { [nameOf(element)]: box },
          message: exact.length
            ? `${nameOf(element)} is cut off${width || `: it needs ${needed} lines, and its box has ${room}`}`
            : `${nameOf(element)} is cut off: its box is ${points(box.height)} high, and it needs ${points(needed * style.lineHeight)}`,
          // `lines` is what the text needs and `room` what its box holds, in the style that comes closest.
          data: { style: style.name, lines: needed, room, width: tenth(wide), boxWidth: tenth(box.width), height: tenth(needed * style.lineHeight), boxHeight: tenth(box.height) },
        },
      ];
    });
    return { findings };
  },
});

/** Phones round every line to a whole pixel, which is under half a point. */
const ROUNDING = 0.5;

/** Whether whole lines of this style, one or more, are as high as the box. */
function fills(height: number, { lineHeight }: TextStyle): boolean {
  const lines = Math.round(height / lineHeight);
  return lines > 0 && Math.abs(height - lines * lineHeight) < lines * ROUNDING;
}

/** The text styles that a text can have on this screen: those whose lines fill its box. None when it is cut off, or the text size is unknown. */
export function possibleStyles(screen: Screen, design: Design): (element: Element) => TextStyle[] {
  const texts = screen.elements.filter((element) => isText(element) && isChecked(element, screen, design));
  const styles = texts.length ? stylesOn(screen, texts, design) : undefined;
  return ({ box }) => (styles ?? []).filter((style) => fills(box.height, style));
}

/** Whether the box is as wide as the text on one line of this style, which leaves no room for padding around a smaller one. */
export function isOneLineOf({ box, label }: Element, style: TextStyle): boolean {
  const width = widthOf(label, style);
  if (width === undefined || Math.round(box.height / style.lineHeight) !== 1) return false;
  return width <= box.width * SLACK + TOLERANCE && box.width <= width + TOLERANCE;
}

/** Whether the text can take all the lines of this style that its box holds. When its width is unknown, it might. */
export function canFillLines({ box, label }: Element, style: TextStyle): boolean {
  return widthOf(label, style) === undefined || linesOf(label, style, box.width) >= Math.round(box.height / style.lineHeight);
}

function isChecked(element: Element, screen: Screen, design: Design): boolean {
  const { box, label, seen } = element;
  if (box.width < 1 || box.height < 1 || seen.state !== 'whole') return false;
  const [style] = design.styles[screen.platform];
  if (!style || !/[\p{L}\p{N}]/u.test(label) || widthOf(label, style) === undefined) return false;
  // The system draws the texts in its bars, in styles of its own.
  for (let parent = element.parent; parent; parent = parent.parent) if (parent.role === 'header') return false;
  const tabBar = tabBarOf(screen, element);
  return !(tabBar && box.y >= tabBar.y && bottom(box) <= bottom(tabBar));
}

/**
 * The styles at the text size of this screen. Captures say what the phone's
 * setting is. Old iOS captures do not, so there it is worked out from the
 * lines: the right size is where most texts fill whole lines. Texts that are
 * cut off fill none, so with many of them this can pick the wrong size.
 */
function stylesOn(screen: Screen, texts: Element[], design: Design): TextStyle[] | undefined {
  const { platform, textScale } = screen;
  if (textScale !== undefined) return design.styles[platform].map((style) => scaled(style, platform, textScale));
  if (platform !== 'ios') return undefined;
  const lines = (height: number, styles: TextStyle[]) => styles.filter((style) => fills(height, style)).map((style) => Math.round(height / style.lineHeight));
  const [best] = IOS_FACTORS
    .map((factor) => {
      const styles = design.styles[platform].map((style) => scaled(style, platform, factor));
      const filled = texts.map(({ box }) => lines(box.height, styles)).filter((counts) => counts.length);
      return { factor, styles, filled: filled.length, lines: filled.reduce((sum, counts) => sum + Math.min(...counts), 0) };
    })
    // When two explain as many texts: the normal size, or else the one that takes fewer lines for it.
    .sort((a, b) => b.filled - a.filled || Number(b.factor === 1) - Number(a.factor === 1) || a.lines - b.lines);
  return best && best.filled >= texts.length / 2 ? best.styles : undefined;
}
