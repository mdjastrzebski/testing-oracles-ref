import { API_LATENCY_MS } from '@/launch-args';
import type { User } from '@/state/types';

import { PRODUCTS, type CategoryId, type Product } from './products';

/**
 * Deterministic in-app mock API. Same data on every fresh install, with
 * simulated latency so screens have real loading states.
 */
function delay<T>(value: T, ms = API_LATENCY_MS): Promise<T> {
  if (ms === 0) return Promise.resolve(value);
  return new Promise((resolve) => setTimeout(() => resolve(value), ms));
}

export type ProductQuery = { category?: CategoryId; search?: string };

export function fetchProducts(query: ProductQuery = {}): Promise<Product[]> {
  const search = query.search?.trim().toLowerCase() ?? '';
  const result = PRODUCTS.filter(
    (p) =>
      (!query.category || p.category === query.category) &&
      (!search || p.name.toLowerCase().includes(search)),
  );
  return delay(result);
}

export function fetchProduct(id: string): Promise<Product | undefined> {
  return delay(PRODUCTS.find((p) => p.id === id));
}

export function getProduct(id: string): Product | undefined {
  return PRODUCTS.find((p) => p.id === id);
}

// ---------------------------------------------------------------------------
// Accounts

export type AuthError = 'auth.error.invalid' | 'auth.error.emailTaken';

export function signIn(users: User[], email: string, password: string): Promise<User | AuthError> {
  const user = users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase());
  return delay(user && user.password === password ? user : 'auth.error.invalid');
}

export function signUp(
  users: User[],
  details: { name: string; email: string; password: string },
): Promise<User | AuthError> {
  const email = details.email.trim();
  if (users.some((u) => u.email.toLowerCase() === email.toLowerCase())) {
    return delay('auth.error.emailTaken');
  }
  return delay({ id: `u${100 + users.length}`, email, password: details.password, name: details.name.trim(), phone: '' });
}

// ---------------------------------------------------------------------------
// Payments. Like a payment provider's test mode, the card number decides the
// outcome. Any other valid card number succeeds.

export const TEST_CARDS = {
  success: '4242424242424242',
  declined: '4000000000000002',
  insufficientFunds: '4000000000009995',
  processingError: '4000000000000119',
} as const;

export type PaymentError =
  | 'payment.error.declined'
  | 'payment.error.insufficientFunds'
  | 'payment.error.processing';

const cardOutcomes: Record<string, PaymentError> = {
  [TEST_CARDS.declined]: 'payment.error.declined',
  [TEST_CARDS.insufficientFunds]: 'payment.error.insufficientFunds',
  [TEST_CARDS.processingError]: 'payment.error.processing',
};

export type OrderResult = { ok: true; number: string } | { ok: false; error: PaymentError };

/** Charges the card and places the order. Returns the order number. */
export function submitOrder(existingNumbers: string[], cardNumber: string): Promise<OrderResult> {
  const error = cardOutcomes[cardNumber.replace(/\s/g, '')];
  if (error) return delay({ ok: false, error }, API_LATENCY_MS * 2);
  const highest = Math.max(1042, ...existingNumbers.map(Number).filter(Number.isFinite));
  return delay({ ok: true, number: String(highest + 1) }, API_LATENCY_MS * 2);
}
