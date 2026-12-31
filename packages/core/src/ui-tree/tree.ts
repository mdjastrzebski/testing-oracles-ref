/**
 * What a screen shows, in one form for every source: agent-device, a browser,
 * another test tool. Adapters write it and the checks read it, so neither knows
 * about the other. See the README for the rules of the format.
 */

/** The UI of one captured screen: only the app's own, without the keyboard and the system's windows. */
export interface UiTree {
  readonly platform: Platform;
  /**
   * How far the order of the nodes is the draw order. `approximate`: what starts in the top-left corner of a view can
   * come before the view, though it is drawn on it. Missing is `exact`. Provisional: it describes the one source that
   * needs it, and another may need something more general.
   */
  readonly drawOrder?: DrawOrder;
  /** Its rect is the screen. */
  readonly root: UiNode;
  /** The area that the on-screen keyboard covers. */
  readonly keyboard?: Rect;
  /** What the text size setting multiplies sizes by. 1 is the normal size. */
  readonly textScale?: number;
}

/** One element. Draw order is tree order, unless `drawOrder` says else: a node, then its children, each later one on top. */
export interface UiNode {
  readonly role: UiRole;
  readonly testId?: string;
  readonly text?: string;
  /** The whole element, also where it is out of view, except at its `clippedEdges`. */
  readonly rect: Rect;
  /** The edges of `rect` that are not real edges, as the source only gives the part in view. With no size, the element is completely past that edge. */
  readonly clippedEdges?: readonly Edge[];
  /** The names of what lies on top of it, each once. An empty list is that nothing does, and missing is that the source does not know. */
  readonly coveredBy?: readonly string[];
  readonly state?: UiState;
  readonly scroll?: UiScrollArea;
  readonly style?: UiStyle;
  readonly textMetrics?: UiTextMetrics;
  readonly children?: readonly UiNode[];
}

/** A state that is missing is false. */
export interface UiState {
  readonly disabled?: boolean;
  readonly selected?: boolean;
  readonly checked?: boolean;
  readonly focused?: boolean;
}

/** For an element whose content scrolls. */
export interface UiScrollArea {
  readonly axis: 'vertical' | 'horizontal';
  /** All the content, where it is at this scroll position. Without it, the direct child that holds an element stands for it. */
  readonly content?: Rect;
}

/** Exact values, for a source that knows them. Without one, the checks read the screenshot and the design. */
export interface UiStyle {
  /** The colour of its text, as `#RRGGBB`. */
  readonly color?: string;
  /** The colour behind it, as `#RRGGBB`: its own, or that of what lies under it. Only when that is one solid colour. */
  readonly backgroundColor?: string;
  /** As drawn, so with the text size setting. */
  readonly fontSize?: number;
  /** The height of one line of its text, as drawn. */
  readonly lineHeight?: number;
  /** From 1 to 1000. 400 is normal, and 700 is bold. */
  readonly fontWeight?: number;
}

/** For a text that its source measured. It is cut off when it needs more than there is, in width or in height. */
export interface UiTextMetrics {
  /** The full text, wrapped at the available width. */
  readonly required: Size;
  /** The room in the box that cuts it. The same as `required` when nothing does. */
  readonly available: Size;
}

/**
 * What an element is. `control` is one that is no button or field, such as a
 * switch or a link. `sheet` is a system sheet over the page. `window` is another
 * window of the app over the page, such as a dialog: it does not share the
 * header or the scroll views of the page. What an adapter does not know is a
 * `group`.
 */
export const ROLES = ['text', 'image', 'button', 'control', 'text-field', 'password-field', 'header', 'tab-bar', 'sheet', 'window', 'group'] as const;
export type UiRole = (typeof ROLES)[number];

export const DRAW_ORDERS = ['exact', 'approximate'] as const;
export type DrawOrder = (typeof DRAW_ORDERS)[number];

/** Physical directions: they do not change with the direction of the text. */
export const EDGES = ['left', 'right', 'top', 'bottom'] as const;
export type Edge = (typeof EDGES)[number];

/** Only for what differs in the design: fonts and how text scales. Every other difference is a fact in the tree. */
export const PLATFORMS = ['ios', 'android', 'web'] as const;
export type Platform = (typeof PLATFORMS)[number];

export interface Size {
  readonly width: number;
  readonly height: number;
}

/** In points on iOS, dp on Android and CSS px in a browser, from the top left of the screen. */
export interface Rect extends Size {
  readonly x: number;
  readonly y: number;
}
