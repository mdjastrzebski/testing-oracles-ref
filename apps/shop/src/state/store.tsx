import { createContext, useContext, useReducer, type Dispatch, type ReactNode } from 'react';

import { SEED_ORDERS } from '@/launch-args';

import type { Address, CartLine, Order, Prefs, Profile } from './types';

/**
 * All app state lives in memory, so every fresh launch starts from the same
 * seed. Tests need no data reset.
 */
export type AppState = {
  prefs: Prefs;
  profile: Profile;
  addresses: Address[];
  cart: CartLine[];
  orders: Order[];
};

const seedAddresses: Address[] = [
  { id: 'a1', label: 'Home', name: 'Alex Morgan', street: '221 Baker Street', city: 'London',
    postalCode: 'NW1 6XE', isDefault: true },
  { id: 'a2', label: 'Work', name: 'Alex Morgan', street: '1 Canada Square, Floor 24', city: 'London',
    postalCode: 'E14 5AB', isDefault: false },
];

const seedOrders: Order[] = [
  {
    number: '1042',
    placedAt: '2026-12-01T10:15:00Z',
    status: 'shipped',
    lines: [
      { productId: 'p07', name: 'Everyday Runner', size: '42', quantity: 1, unitPriceUsd: 11900 },
      { productId: 'p13', name: 'Ceramic Mug', quantity: 2, unitPriceUsd: 1600 },
    ],
    address: { name: 'Alex Morgan', street: '221 Baker Street', city: 'London', postalCode: 'NW1 6XE' },
    subtotalUsd: 15100,
    shippingUsd: 0,
    totalUsd: 15100,
  },
  {
    number: '1041',
    placedAt: '2026-11-02T18:40:00Z',
    status: 'delivered',
    lines: [{ productId: 'p20', name: 'Canvas Tote Bag', quantity: 1, unitPriceUsd: 2900 }],
    address: { name: 'Alex Morgan', street: '1 Canada Square, Floor 24', city: 'London', postalCode: 'E14 5AB' },
    subtotalUsd: 2900,
    shippingUsd: 599,
    totalUsd: 3499,
  },
];

export const initialState: AppState = {
  prefs: {
    language: 'system',
    appearance: 'system',
    currency: 'USD',
    notifications: { orders: true, promotions: false, restock: true },
  },
  profile: { name: 'Alex Morgan', email: 'alex.morgan@example.com', phone: '+44 20 7946 0958' },
  addresses: seedAddresses,
  cart: [],
  orders: SEED_ORDERS ? seedOrders : [],
};

export type Action =
  | { type: 'prefs/set'; prefs: Partial<Prefs> }
  | { type: 'prefs/notification'; key: keyof Prefs['notifications']; value: boolean }
  | { type: 'profile/set'; profile: Profile }
  | { type: 'cart/add'; productId: string; size?: string; quantity: number }
  | { type: 'cart/setQuantity'; key: string; quantity: number }
  | { type: 'cart/remove'; key: string }
  | { type: 'cart/clear' }
  | { type: 'orders/add'; order: Order }
  | { type: 'addresses/upsert'; address: Address }
  | { type: 'addresses/remove'; id: string }
  | { type: 'addresses/makeDefault'; id: string };

export function lineKey(productId: string, size?: string) {
  return size ? `${productId}-${size}` : productId;
}

function withSingleDefault(addresses: Address[], defaultId: string): Address[] {
  return addresses.map((a) => ({ ...a, isDefault: a.id === defaultId }));
}

export function reducer(state: AppState, action: Action): AppState {
  switch (action.type) {
    case 'prefs/set':
      return { ...state, prefs: { ...state.prefs, ...action.prefs } };
    case 'prefs/notification':
      return {
        ...state,
        prefs: {
          ...state.prefs,
          notifications: { ...state.prefs.notifications, [action.key]: action.value },
        },
      };
    case 'profile/set':
      return { ...state, profile: action.profile };
    case 'cart/add': {
      const key = lineKey(action.productId, action.size);
      const existing = state.cart.find((l) => l.key === key);
      const cart = existing
        ? state.cart.map((l) => (l.key === key ? { ...l, quantity: l.quantity + action.quantity } : l))
        : [...state.cart, { key, productId: action.productId, size: action.size, quantity: action.quantity }];
      return { ...state, cart };
    }
    case 'cart/setQuantity':
      return {
        ...state,
        cart:
          action.quantity <= 0
            ? state.cart.filter((l) => l.key !== action.key)
            : state.cart.map((l) => (l.key === action.key ? { ...l, quantity: action.quantity } : l)),
      };
    case 'cart/remove':
      return { ...state, cart: state.cart.filter((l) => l.key !== action.key) };
    case 'cart/clear':
      return { ...state, cart: [] };
    case 'orders/add':
      return { ...state, orders: [action.order, ...state.orders] };
    case 'addresses/upsert': {
      const exists = state.addresses.some((a) => a.id === action.address.id);
      let addresses = exists
        ? state.addresses.map((a) => (a.id === action.address.id ? action.address : a))
        : [...state.addresses, action.address];
      if (action.address.isDefault || addresses.length === 1) {
        addresses = withSingleDefault(addresses, action.address.id);
      }
      return { ...state, addresses };
    }
    case 'addresses/remove': {
      const removed = state.addresses.find((a) => a.id === action.id);
      let addresses = state.addresses.filter((a) => a.id !== action.id);
      if (removed?.isDefault && addresses.length > 0) {
        addresses = withSingleDefault(addresses, addresses[0].id);
      }
      return { ...state, addresses };
    }
    case 'addresses/makeDefault':
      return { ...state, addresses: withSingleDefault(state.addresses, action.id) };
  }
}

const StateContext = createContext<AppState | null>(null);
const DispatchContext = createContext<Dispatch<Action> | null>(null);

export function AppStateProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, initialState);
  return (
    <StateContext.Provider value={state}>
      <DispatchContext.Provider value={dispatch}>{children}</DispatchContext.Provider>
    </StateContext.Provider>
  );
}

export function useAppState(): AppState {
  const state = useContext(StateContext);
  if (!state) throw new Error('useAppState must be used inside AppStateProvider');
  return state;
}

export function useDispatch(): Dispatch<Action> {
  const dispatch = useContext(DispatchContext);
  if (!dispatch) throw new Error('useDispatch must be used inside AppStateProvider');
  return dispatch;
}
