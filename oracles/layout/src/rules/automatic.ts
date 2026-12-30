import type { Design } from '../design.ts';
import { readable } from './contrast.ts';
import { genericRules } from './generic.ts';
import type { Rule } from './rule.ts';
import { textFit } from './text-fit.ts';

/** Every check that runs on all screens, without a spec. */
export const automaticChecks = (design: Design): Rule[] => [...genericRules, textFit(design), readable(design)];
