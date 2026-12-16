import { bottom, isAncestor, isControl, isEmpty, isText, nameOf, overlap, right, type Element, type Screen } from '../screen.ts';
import { points, TOLERANCE, type Rule } from './rule.ts';

/** Rules that hold on any screen of any app. They must not name elements of this one. */

/** WCAG 2.2's minimum. Apple's 44 pt is a design choice per control, so it belongs in a spec. */
const MIN_TARGET = 24;

const content = (screen: Screen) =>
  screen.elements.filter((element) => (isControl(element) || isText(element)) && !isEmpty(element.box));

/** A scroll view scrolls sideways when the content view inside it is wider than itself. */
function scrollsSideways(screen: Screen, element: Element): boolean {
  for (let view = element.scroller; view; view = view.scroller) {
    const { width } = view.box;
    if (screen.elements.some((child) => child.parent === view && child.box.width > width + TOLERANCE)) return true;
  }
  return false;
}

const insideScreen: Rule = {
  name: 'off-screen',
  check: (screen) => ({
    findings: content(screen).flatMap((element) => {
      const over = Math.max(screen.box.x - element.box.x, right(element.box) - right(screen.box));
      if (over <= TOLERANCE || scrollsSideways(screen, element)) return [];
      return [{
        rule: 'off-screen',
        elements: { [nameOf(element)]: element.box },
        message: `${nameOf(element)} runs ${points(over)} past the side of the screen`,
      }];
    }),
  }),
};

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
      .filter((element) => isControl(element) && Math.min(element.box.width, element.box.height) < MIN_TARGET)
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
