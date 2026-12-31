import type { UiNode, UiRole, UiTree } from '../src/index.ts';

/**
 * Small UI trees of the shop's screens, with the test ids that its specs name. Nothing is wrong on them, so a test
 * breaks one thing and expects one finding. Layouts that need no spec are drawn in the tests, with `treeOf`.
 */

type Box = [x: number, y: number, width: number, height: number];

const node = (role: UiRole, [x, y, width, height]: Box, testId = '', text = '', more: Partial<UiNode> = {}): UiNode => ({
  role,
  ...(testId ? { testId } : {}),
  ...(text ? { text } : {}),
  rect: { x, y, width, height },
  ...more,
});

const VERTICAL = { scroll: { axis: 'vertical' } } as const;

/** A page of the shop: its header, its content and the tab bar. */
const page = (title: string, content: UiNode[], more: Partial<UiTree> = {}): UiTree => ({
  platform: 'ios',
  root: node('group', [0, 0, 402, 874], '', '', {
    children: [
      node('header', [0, 62, 402, 54], '', '', { children: [node('text', [131, 74, 140, 20], '', title)] }),
      ...content,
      node('tab-bar', [0, 762, 402, 112], '', '', { children: [node('button', [0, 762, 201, 48], 'tab-shop', 'Shop'), node('button', [201, 762, 201, 48], 'tab-cart', 'Cart')] }),
    ],
  }),
  ...more,
});

const line = (id: string, name: string, price: string, y: number) =>
  node('group', [16, y, 370, 124], id, '', {
    children: [
      node('text', [112, y + 12, 261, 20], `${id}-name`, name),
      node('text', [112, y + 36, 261, 20], `${id}-price`, price),
      node('button', [113, y + 68, 44, 44], `${id}-quantity-decrease`, 'Decrease'),
      node('text', [157, y + 80, 28, 20], `${id}-quantity-value`, '1'),
      node('button', [185, y + 68, 44, 44], `${id}-quantity-increase`, 'Increase'),
      node('button', [330, y + 68, 44, 44], `${id}-remove`, 'Remove'),
    ],
  });

/** The cart. When it is `typing`, the promo field has the focus and the keyboard is open. */
export const cart = ({ typing = false } = {}): UiTree =>
  page(
    'Cart',
    [
      node('group', [0, 0, 402, 596], 'cart-list', '', {
        ...VERTICAL,
        children: [
          line('cart-line-p01', 'Classic Cotton Tee', '$19.00', 132),
          line('cart-line-p13', 'Ceramic Mug', '$16.00', 268),
          node('text-field', [29, 410, 232, 42], 'promo-input', 'Promo code', typing ? { state: { focused: true } } : {}),
          node('button', [271, 407, 103, 48], 'promo-apply', 'Apply'),
        ],
      }),
      node('group', [0, 596, 402, 166], 'cart-summary'),
      node('text', [16, 612, 290, 20], '', 'Subtotal'),
      node('text', [326, 612, 60, 20], 'cart-subtotal', '$35.00'),
      node('text', [16, 640, 290, 20], '', 'Shipping'),
      node('text', [326, 640, 60, 20], 'cart-shipping', '$5.99'),
      node('text', [16, 669, 290, 20], '', 'Total'),
      node('text', [318, 668, 68, 22], 'cart-total', '$40.99'),
      node('button', [16, 698, 370, 48], 'cart-checkout', 'Checkout'),
    ],
    typing ? { keyboard: { x: 0, y: 546, width: 402, height: 328 } } : {},
  );

const card = (id: string, name: string, price: string, x: number) =>
  node('button', [x, 217, 173, 264], id, name, {
    children: [
      node('group', [x + 12, 402, 148, 40], `${id}-name-box`),
      node('text', [x + 12, 402, 148, 40], `${id}-name`, name),
      node('text', [x + 12, 446, 148, 22], `${id}-price`, price),
    ],
  });

/** The catalog, with a last category that is partly past the side of its row. */
export const catalog = (): UiTree =>
  page('Shop', [
    node('group', [0, 0, 402, 762], 'catalog-list', '', {
      ...VERTICAL,
      children: [
        node('text-field', [17, 124, 368, 34], 'catalog-search', 'Search products'),
        node('group', [0, 169, 402, 36], '', '', {
          scroll: { axis: 'horizontal' },
          children: [
            node('button', [16, 169, 53, 36], 'category-all', 'All', { state: { selected: true } }),
            node('button', [77, 169, 90, 36], 'category-apparel', 'Apparel'),
            node('button', [175, 169, 78, 36], 'category-shoes', 'Shoes'),
            node('button', [345, 169, 121, 36], 'category-accessories', 'Accessories'),
          ],
        }),
        card('product-card-p01', 'Classic Cotton Tee', '$19.00', 16),
        card('product-card-p13', 'Ceramic Mug', '$16.00', 213),
      ],
    }),
  ]);

/** A product page. The photo is partly scrolled under the header. */
export const product = (stock: 'in-stock' | 'sold-out'): UiTree =>
  page('Minimalist Watch', [
    node('group', [0, 0, 402, 762], 'product-scroll', '', {
      ...VERTICAL,
      children: [
        node('image', [0, 0, 402, 402], 'product-image', 'Minimalist Watch'),
        node('text', [16, 418, 306, 26], 'product-name', 'Minimalist Watch'),
        node('button', [342, 418, 44, 44], 'wishlist-toggle', 'Add to wishlist'),
        node('text', [16, 470, 370, 32], 'product-price', '$169.00'),
        ...(stock === 'in-stock'
          ? [
              node('button', [16, 514, 44, 44], 'product-quantity-decrease', 'Decrease'),
              node('text', [60, 526, 28, 20], 'product-quantity-value', '1'),
              node('button', [88, 514, 44, 44], 'product-quantity-increase', 'Increase'),
            ]
          : [node('text', [16, 510, 370, 20], 'product-sold-out', 'Out of stock')]),
        node('text', [16, 570, 370, 20], 'product-description', 'Sapphire crystal'),
      ],
    }),
    node('group', [0, 686, 402, 76], 'product-bar'),
    stock === 'in-stock' ? node('button', [16, 698, 370, 48], 'add-to-cart', 'Add to cart') : node('button', [16, 698, 370, 48], 'notify-me', 'Notify me'),
  ]);

/** Every screen above, by name. */
export const SCREENS: Record<string, () => UiTree> = {
  cart: () => cart(),
  'cart while typing': () => cart({ typing: true }),
  catalog,
  'product in stock': () => product('in-stock'),
  'sold-out product': () => product('sold-out'),
};
