import { after, before } from 'node:test';
import type { Finding, TreeReport, UiNode, UiTree } from '@layout-oracle/core';
import { chromium, type Browser, type Page } from 'playwright';

import { capturePage } from '../src/capture/capture.ts';
import { toTree } from '../src/index.ts';

const PAGE = new URL('page/', import.meta.url);
/** The folder with the test page, its spec and its design. */
export const PAGE_DIR = PAGE.pathname;

/** The page of a test file, in a browser of its own. */
export let page: Page;
let browser: Browser | undefined;
before(async () => {
  browser = await chromium.launch();
  page = await browser.newPage({ viewport: { width: 402, height: 700 } });
});
after(() => browser?.close());

/** Opens the test page with one planted bug, or none. `at` is how far its list is scrolled: 0 is its start and 1 its end. */
export async function openBasket(bug?: string, at = 0) {
  await page.goto(new URL(`basket.html${bug ? `?bug=${bug}` : ''}`, PAGE).href);
  await scrollList(at);
}

export const scrollList = (at: number) =>
  page.getByTestId('basket-list').evaluate((list, share) => {
    list.scrollTop = (list.scrollHeight - list.clientHeight) * share;
  }, at);

/** The UI tree of what the page shows. */
export const treeNow = async () => toTree(await capturePage(page));

/** The UI tree of a page with this in its body, where nothing has a margin and a line is 20 px high. */
export async function treeOf(body: string, style = ''): Promise<UiTree> {
  // Else the page stays scrolled as the one before it.
  await page.goto('about:blank');
  await page.setContent(`<!doctype html><style>* { margin: 0; box-sizing: border-box } body { font: 16px/20px Arial, sans-serif } ${style}</style>${body}`);
  return treeNow();
}

/** All nodes of a tree, in its order. */
export const nodesOf = ({ root }: UiTree): UiNode[] => {
  const list = (node: UiNode): UiNode[] => [node, ...(node.children ?? []).flatMap(list)];
  return list(root);
};

export function byId(tree: UiTree, testId: string): UiNode {
  const [node, ...more] = nodesOf(tree).filter((one) => one.testId === testId);
  if (!node || more.length) throw new Error(`the tree has ${node ? 'more than one' : 'no'} ${testId}`);
  return node;
}

/** A tree of which the source did not say what covers what. */
export function withoutCoverage(tree: UiTree): UiTree {
  const strip = ({ coveredBy: _known, children, ...node }: UiNode): UiNode => ({ ...node, ...(children ? { children: children.map(strip) } : {}) });
  return { ...tree, root: strip(tree.root) };
}

/** What a check found, as `rule: element, element`. */
export const found = ({ findings }: Pick<TreeReport, 'findings'>) => findings.map(({ rule, elements }: Finding) => `${rule}: ${Object.keys(elements).join(', ')}`);
