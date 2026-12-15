export type Promo =
  | { code: string; kind: 'percent'; percent: number }
  | { code: string; kind: 'amount'; amountUsd: number; minSubtotalUsd: number }
  | { code: string; kind: 'freeShipping' };

/** Promo codes the mock backend accepts. Codes are case-insensitive. */
export const PROMOS: Promo[] = [
  { code: 'SAVE10', kind: 'percent', percent: 10 },
  { code: 'WELCOME5', kind: 'amount', amountUsd: 500, minSubtotalUsd: 2500 },
  { code: 'FREESHIP', kind: 'freeShipping' },
];

/** Codes that exist but no longer apply. */
export const EXPIRED_PROMOS = ['SUMMER24'];

export type PromoError = 'promo.error.invalid' | 'promo.error.expired' | 'promo.error.minimum';

export function findPromo(code: string): Promo | undefined {
  const normalized = code.trim().toUpperCase();
  return PROMOS.find((p) => p.code === normalized);
}

/** Checks a code against a subtotal. Returns the promo or an error key. */
export function checkPromo(code: string, subtotalUsd: number): Promo | PromoError {
  const normalized = code.trim().toUpperCase();
  if (EXPIRED_PROMOS.includes(normalized)) return 'promo.error.expired';
  const promo = findPromo(normalized);
  if (!promo) return 'promo.error.invalid';
  if (promo.kind === 'amount' && subtotalUsd < promo.minSubtotalUsd) return 'promo.error.minimum';
  return promo;
}
