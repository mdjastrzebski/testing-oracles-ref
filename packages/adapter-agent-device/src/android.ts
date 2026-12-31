import type { Rect } from '@layout-oracle/core';

import type { RawNode, RawSnapshot } from './capture/format.ts';

/**
 * Rewrites an Android capture the way iOS would report it, so the rest of the
 * translation is the same for both: only the app's own nodes, the app's
 * window first, boxes in dp (which compare to iOS points) and iOS's kinds.
 *
 * One difference stays. Android trims every box to the part that its parents
 * show, so a box may be smaller than its element; see `clippedEdges` in translate.ts.
 */
export function fromAndroid(snapshot: RawSnapshot): RawSnapshot {
  // agent-device can send boxes in dp already, and still says the density.
  const density = snapshot.coordinates?.unit === 'dp' ? 1 : snapshot.androidSnapshot?.pixelDensity;
  if (!density) throw new Error('the Android capture does not say its pixel density');
  const scale = (rect: Rect): Rect => ({
    x: rect.x / density,
    y: rect.y / density,
    width: rect.width / density,
    height: rect.height / density,
  });

  // The status bar, the keyboard and system dialogs are windows of other apps.
  const own = snapshot.nodes.filter((node) => node.bundleId === snapshot.appBundleId);
  const area = ({ rect }: RawNode) => (rect ? rect.width * rect.height : 0);
  const windows = own.filter((node) => node.parentIndex === undefined).sort((a, b) => area(b) - area(a));
  const main = windows[0];
  if (!main) throw new Error('the capture has no window of the app');

  const nodes = [main, ...own.filter((node) => node !== main)].map((node): RawNode => ({
    ...node,
    kind: kindOf(node, main),
    ...(node.rect ? { rect: scale(node.rect) } : {}),
  }));
  const { keyboard } = snapshot;
  return { ...snapshot, nodes, ...(keyboard?.frame ? { keyboard: { ...keyboard, frame: scale(keyboard.frame) } } : {}) };
}

export const isAndroid = (snapshot: RawSnapshot) => snapshot.androidSnapshot !== undefined;

/** The scroll view that only scrolls sideways. iOS has no such kind. */
export const SIDEWAYS = 'horizontalscrollview';

function kindOf(node: RawNode, window: RawNode): string {
  const kind = node.kind ?? 'other';
  // agent-device 0.22.6 calls these `tab` and `scroll-area`; earlier ones, a group with the Tab role and `horizontalscrollview`.
  if (kind === 'tab') return 'button';
  if (node.type === 'android.widget.HorizontalScrollView') return SIDEWAYS;
  // Icon fonts draw icons as text, with characters from Unicode's private use area.
  if (kind === 'text' && node.label && /^\p{Co}+$/u.test(node.label)) return 'image';
  if (kind !== 'group') return kind;
  if (node.roleDescription === 'Tab') return 'button';
  if (isAppBar(node, window)) return 'navigation-bar';
  // React Native reports a text with the role of a heading as a plain view.
  if (node.type === 'android.view.View' && node.label && !node.clickable) return 'text';
  return 'other';
}

/** Android does not name its app bar: it is the full-width row at the top, behind the status bar. */
function isAppBar({ type, rect }: RawNode, { rect: window }: RawNode): boolean {
  return (
    type === 'android.widget.LinearLayout' &&
    rect !== undefined &&
    window !== undefined &&
    rect.x === window.x &&
    rect.y === window.y &&
    rect.width === window.width &&
    rect.height > 0 &&
    rect.height < window.height / 4
  );
}
