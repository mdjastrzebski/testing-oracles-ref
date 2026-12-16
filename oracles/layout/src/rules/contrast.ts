import { colorsIn, contrast, hex } from '../colors.ts';
import { isText, isDisabled, nameOf, whyNotSeen, type Screen } from '../screen.ts';
import type { Finding, Rule } from './rule.ts';

/** What WCAG asks of normal text. Large text may have 3, which this does not allow for. */
const LEAST = 4.5;

/** Texts that are hard to read on their background. */
export const readable: Rule = {
  name: 'contrast',
  check(screen: Screen) {
    const { pixels } = screen;
    if (!pixels) return { findings: [], notChecked: 'the capture has no screenshot' };
    const findings: Finding[] = [];
    let checked = false;
    for (const element of screen.elements) {
      // WCAG leaves out what is disabled, and symbols such as "♥" are not text.
      if (!isText(element) || !/[\p{L}\p{N}]/u.test(element.label) || isDisabled(element) || whyNotSeen(screen, element)) continue;
      const colors = colorsIn(pixels, element.box);
      if (!colors) continue;
      checked = true;
      const { background, text = background } = colors;
      const ratio = contrast(background, text);
      if (ratio >= LEAST) continue;
      findings.push({
        rule: 'contrast',
        elements: { [nameOf(element)]: element.box },
        message: `${nameOf(element)} is ${hex(text)} on ${hex(background)}, a contrast of ${ratio.toFixed(2)}:1, under ${LEAST}:1`,
      });
    }
    return checked ? { findings } : { findings, notChecked: 'no text was in full view on a plain background' };
  },
};
