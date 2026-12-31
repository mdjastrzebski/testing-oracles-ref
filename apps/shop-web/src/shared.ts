/**
 * All that this shop shares with the mobile one. These files are plain TypeScript, without React Native. The screens,
 * the state and the planted bugs are this shop's own, as the layouts differ.
 */
import type { Product } from '../../shop/src/data/products';

export { CATEGORIES, getProduct, isSoldOut, LOW_STOCK, PRODUCTS, stockFor, type CategoryId, type Product } from '../../shop/src/data/products';
export { checkPromo } from '../../shop/src/data/promos';
export { de } from '../../shop/src/i18n/de';
export { en, type MessageKey } from '../../shop/src/i18n/en';
export { cartCount, cartTotals, FREE_SHIPPING_THRESHOLD_USD } from '../../shop/src/state/pricing';
export type { CartLine } from '../../shop/src/state/types';
export { cardNumber, cvc, email, expiry, required, validate, type Errors } from '../../shop/src/state/validation';
export { MIN_TOUCH, palette, radius, space, type } from '../../shop/src/theme/tokens';

const images = import.meta.glob<string>('../../shop/assets/products/*.png', { eager: true, query: '?url', import: 'default' });

export const imageOf = (product: Product): string => images[`../../shop/assets/products/${product.id}.png`]!;
