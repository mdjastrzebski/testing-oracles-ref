/**
 * Priority tags. Run one tier with `e2e run --tag p0`.
 * - p0: the money path and what gates it (purchase, cart, checkout, sign-in)
 * - p1: core flows users rely on every day
 * - p2: secondary flows and edge cases
 */
export const P0 = { tags: ['p0'] } as const;
export const P1 = { tags: ['p1'] } as const;
export const P2 = { tags: ['p2'] } as const;
