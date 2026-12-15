import { API_LATENCY_MS } from '@/launch-args';

import { PRODUCTS, type CategoryId, type Product } from './products';

/**
 * Deterministic in-app mock API. Same data on every launch, with simulated
 * latency so screens have real loading states.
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

let nextOrderNumber = 1043;

/** Places an order. Returns the new order number. */
export function submitOrder(): Promise<string> {
  const number = String(nextOrderNumber++);
  return delay(number, API_LATENCY_MS * 2);
}
