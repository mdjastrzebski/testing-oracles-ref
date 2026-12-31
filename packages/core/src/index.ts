/** The UI tree format: types, validation and geometry. */
export {
  bottom, EDGES, isEmpty, overlap, PLATFORMS, right, ROLES, validateTree,
  type Edge, type Platform, type Rect, type Size, type UiNode, type UiRole, type UiScrollArea, type UiState, type UiStyle, type UiTextMetrics, type UiTree,
} from './ui-tree/index.ts';

/** Runs on disk, and the contract of the adapters that translate them. */
export {
  readRunInfo, readTrees, translateRun, TREES_DIR, UI_TREE_VERSION, writeTrees, type AdapterOptions, type RawRun, type RunInfo, type UiAdapter, type UiGap, type UiRecord, type UiScreen,
} from './run/index.ts';

/** The checks, and what they need: the design of the app, its specs and its waivers. */
export { checkRun, checkTree, type CheckOptions, type ReportedFinding, type RunReport, type TreeReport } from './layout/check.ts';
export { loadDesign, NO_DESIGN, type Design } from './layout/design.ts';
export { automaticChecks } from './layout/rules/automatic.ts';
export { type Finding, type FindingData } from './layout/rules/rule.ts';
export { specRules } from './layout/spec-rules.ts';
export { loadSpecs, parseSpec, specFiles, type Spec } from './layout/spec.ts';
export { applyWaivers, describeWaiver, loadWaivers, namesRule, type Waiver } from './layout/waivers.ts';

/** The reports. */
export { renderDetection } from './layout/detection.ts';
export { loadPlanted } from './layout/planted.ts';
export { count, renderReport } from './layout/report.ts';
export { score } from './layout/score.ts';
