import { getProduct } from '../data/products';
import { findPromo } from '../data/promos';

import type { CartLine } from './types';

/** Orders at or above this subtotal ship free. USD cents. */
export const FREE_SHIPPING_THRESHOLD_USD = 10000;
export const SHIPPING_FEE_USD = 599;

export function cartTotals(lines: CartLine[], promoCode?: string | null) {
  const subtotalUsd = lines.reduce(
    (sum, line) => sum + (getProduct(line.productId)?.priceUsd ?? 0) * line.quantity,
    0,
  );
  const promo = promoCode ? findPromo(promoCode) : undefined;

  let discountUsd = 0;
  if (promo?.kind === 'percent') discountUsd = Math.round((subtotalUsd * promo.percent) / 100);
  if (promo?.kind === 'amount' && subtotalUsd >= promo.minSubtotalUsd) {
    discountUsd = Math.min(promo.amountUsd, subtotalUsd);
  }

  const freeShipping =
    subtotalUsd === 0 || subtotalUsd >= FREE_SHIPPING_THRESHOLD_USD || promo?.kind === 'freeShipping';
  const shippingUsd = freeShipping ? 0 : SHIPPING_FEE_USD;

  return { subtotalUsd, discountUsd, shippingUsd, totalUsd: subtotalUsd - discountUsd + shippingUsd };
}

export function cartCount(lines: CartLine[]) {
  return lines.reduce((sum, line) => sum + line.quantity, 0);
}
