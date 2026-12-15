import type { Address, Order, Review, User } from '@/state/types';

/**
 * Seed data of the mock backend. Every seeded user has the password
 * "shop1234".
 */
export const SEED_PASSWORD = 'shop1234';

export const seedUsers: User[] = [
  { id: 'u1', email: 'alex.morgan@example.com', password: SEED_PASSWORD, name: 'Alex Morgan',
    phone: '+44 20 7946 0958' },
  { id: 'u2', email: 'sam.taylor@example.com', password: SEED_PASSWORD, name: 'Sam Taylor',
    phone: '+44 161 496 0321' },
];

/** Launch-argument handles for the seeded users. */
export const seedUserIds: Record<string, string> = { alex: 'u1', sam: 'u2' };

export const seedAddresses: Address[] = [
  { id: 'a1', userId: 'u1', label: 'Home', name: 'Alex Morgan', street: '221 Baker Street', city: 'London',
    postalCode: 'NW1 6XE', isDefault: true },
  { id: 'a2', userId: 'u1', label: 'Work', name: 'Alex Morgan', street: '1 Canada Square, Floor 24',
    city: 'London', postalCode: 'E14 5AB', isDefault: false },
  { id: 'a3', userId: 'u2', label: 'Home', name: 'Sam Taylor', street: '45 Deansgate', city: 'Manchester',
    postalCode: 'M3 2AY', isDefault: true },
];

export const seedOrders: Order[] = [
  {
    number: '1042',
    userId: 'u1',
    email: 'alex.morgan@example.com',
    placedAt: '2026-12-01T10:15:00Z',
    status: 'shipped',
    lines: [
      { productId: 'p07', name: 'Everyday Runner', size: '42', quantity: 1, unitPriceUsd: 11900 },
      { productId: 'p13', name: 'Ceramic Mug', quantity: 2, unitPriceUsd: 1600 },
    ],
    address: { name: 'Alex Morgan', street: '221 Baker Street', city: 'London', postalCode: 'NW1 6XE' },
    subtotalUsd: 15100,
    discountUsd: 0,
    shippingUsd: 0,
    totalUsd: 15100,
  },
  {
    number: '1041',
    userId: 'u1',
    email: 'alex.morgan@example.com',
    placedAt: '2026-11-02T18:40:00Z',
    status: 'delivered',
    lines: [{ productId: 'p20', name: 'Canvas Tote Bag', quantity: 1, unitPriceUsd: 2900 }],
    address: { name: 'Alex Morgan', street: '1 Canada Square, Floor 24', city: 'London', postalCode: 'E14 5AB' },
    subtotalUsd: 2900,
    discountUsd: 0,
    shippingUsd: 599,
    totalUsd: 3499,
  },
];

export const seedReviews: Review[] = [
  { id: 'r1', productId: 'p07', author: 'Priya K.', rating: 5, title: 'Comfy from day one',
    body: 'No break-in needed. I run 10 km in them three times a week.', date: '2026-10-12T09:00:00Z' },
  { id: 'r2', productId: 'p07', author: 'Tom W.', rating: 4, title: 'Runs half a size small',
    body: 'Great cushioning, but order half a size up if you are between sizes.', date: '2026-11-03T09:00:00Z' },
  { id: 'r3', productId: 'p07', author: 'Lena S.', rating: 4, title: 'Good everyday shoe',
    body: 'Light and breathable. The laces could be longer.', date: '2026-11-20T09:00:00Z' },
  { id: 'r4', productId: 'p01', author: 'Marco R.', rating: 5, title: 'Soft and well cut',
    body: 'Bought three colours. They keep their shape after washing.', date: '2026-09-30T09:00:00Z' },
  { id: 'r5', productId: 'p13', author: 'Hannah B.', rating: 3, title: 'Nice glaze, small handle',
    body: 'Beautiful colour, but the handle is too small for my fingers.', date: '2026-10-21T09:00:00Z' },
  { id: 'r6', productId: 'p02', author: 'Oliver P.', rating: 5,
    title: 'Warm, light and genuinely the best sweater I have owned in years',
    body: 'I wear it to work and on weekends. After a winter of use it still looks new, and the elbow patches are a nice touch that has already saved it once.',
    date: '2026-12-02T09:00:00Z' },
];
