import { getProduct } from '@/data/api';

import type { CartLine } from './types';

/** Orders at or above this subtotal ship free. USD cents. */
export const FREE_SHIPPING_THRESHOLD_USD = 10000;
export const SHIPPING_FEE_USD = 599;

export function cartTotals(lines: CartLine[]) {
  const subtotalUsd = lines.reduce(
    (sum, line) => sum + (getProduct(line.productId)?.priceUsd ?? 0) * line.quantity,
    0,
  );
  const shippingUsd =
    subtotalUsd === 0 || subtotalUsd >= FREE_SHIPPING_THRESHOLD_USD ? 0 : SHIPPING_FEE_USD;
  return { subtotalUsd, shippingUsd, totalUsd: subtotalUsd + shippingUsd };
}

export function cartCount(lines: CartLine[]) {
  return lines.reduce((sum, line) => sum + line.quantity, 0);
}
