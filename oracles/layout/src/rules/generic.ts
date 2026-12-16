import { bottom, isAncestor, isControl, isEmpty, isText, nameOf, overlap, right, scrollsSideways, type Element, type Screen } from '../screen.ts';
import { points, TOLERANCE, type Rule } from './rule.ts';

/** Rules that hold on any screen of any app. They must not name elements of this one. */

/** WCAG 2.2's minimum. Apple's 44 pt is a design choice per control, so it belongs in a spec. */
const MIN_TARGET = 24;

const content = (screen: Screen) =>
  screen.elements.filter((element) => (isControl(element) || isText(element)) && !isEmpty(element.box));

const insideScreen: Rule = {
  name: 'off-screen',
  check: (screen) => ({
    findings: screen.elements
      .filter((element) => (isControl(element) || isText(element)) && !scrollsSideways(element))
      .flatMap((element) => {
        const problem = screen.trimmed ? pastTrimmedSide(screen, element) : pastSide(screen, element);
        if (!problem) return [];
        return [{ rule: 'off-screen', elements: { [nameOf(element)]: element.box }, message: `${nameOf(element)} ${problem}` }];
      }),
  }),
};

function pastSide(screen: Screen, { box }: Element): string | undefined {
  if (isEmpty(box)) return undefined;
  const over = Math.max(screen.box.x - box.x, right(box) - right(screen.box));
  return over > TOLERANCE ? `runs ${points(over)} past the side of the screen` : undefined;
}

/**
 * Android cuts boxes at the edge of the screen, so this looks for what that
 * leaves behind: no width at all, or an end exactly at the edge. Only the
 * right side is checked, as a box past the left one is reported at 0.
 */
function pastTrimmedSide(screen: Screen, element: Element): string | undefined {
  const { box } = element;
  const edge = right(screen.box);
  if (box.width <= 0) return box.x >= edge ? `starts ${points(box.x - edge)} past the side of the screen` : undefined;
  if (isEmpty(box) || right(box) < edge - 0.5 || box.x <= TOLERANCE) return undefined;
  // Bars have buttons at the very edge, and so do rows of controls that share the whole width.
  const inBar = [screen.header, screen.tabBar].some((bar) => bar && overlap(bar, box) > 0);
  const fillsRow = screen.elements.some(
    (other) => other.parent === element.parent && isControl(other) && Math.abs(right(other.box) - box.x) <= TOLERANCE && overlap(other.box, box) > -TOLERANCE,
  );
  return inBar || fillsRow ? undefined : `is cut off at the side of the screen, with ${points(box.width)} showing`;
}

const noOverlap: Rule = {
  name: 'overlap',
  check(screen) {
    const elements = content(screen);
    const findings = elements.flatMap((a, i) =>
      elements.slice(i + 1).flatMap((b) => {
        const depth = overlap(a.box, b.box);
        if (depth <= TOLERANCE || a.scroller !== b.scroller || isAncestor(a, b) || isAncestor(b, a)) return [];
        return [{
          rule: 'overlap',
          elements: { [nameOf(a)]: a.box, [nameOf(b)]: b.box },
          message: `${nameOf(a)} and ${nameOf(b)} overlap by ${points(depth)}`,
        }];
      }),
    );
    return { findings };
  },
};

const touchTarget: Rule = {
  name: 'touch-target',
  check: (screen) => ({
    findings: content(screen)
      .filter((element) => {
        const { box, cut } = element;
        return isControl(element) && ((!cut?.width && box.width < MIN_TARGET) || (!cut?.height && box.height < MIN_TARGET));
      })
      .map((element) => ({
        rule: 'touch-target',
        elements: { [nameOf(element)]: element.box },
        message: `${nameOf(element)} is ${points(element.box.width)} × ${points(element.box.height)}, under ${MIN_TARGET} pt`,
      })),
  }),
};

const keyboardClear: Rule = {
  name: 'under-keyboard',
  check(screen) {
    const { keyboard } = screen;
    const field = screen.elements.find((element) => element.focused && isControl(element));
    if (!field) return { findings: [], notChecked: 'no field was being typed in' };
    if (!keyboard) return { findings: [], notChecked: 'a field had the focus, but no keyboard was on the screen' };
    if (bottom(field.box) <= keyboard.y + TOLERANCE) return { findings: [] };
    return {
      findings: [{
        rule: 'under-keyboard',
        elements: { [nameOf(field)]: field.box, $keyboard: keyboard },
        message: `the keyboard covers ${points(Math.min(field.box.height, bottom(field.box) - keyboard.y))} of ${nameOf(field)} while it is being typed in`,
      }],
    };
  },
};

export const genericRules: Rule[] = [insideScreen, noOverlap, touchTarget, keyboardClear];
