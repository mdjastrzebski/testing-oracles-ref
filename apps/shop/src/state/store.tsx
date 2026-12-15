import Storage from 'expo-sqlite/kv-store';
import { createContext, useContext, useEffect, useReducer, useRef, type Dispatch, type ReactNode } from 'react';

import { seedAddresses, seedOrders, seedReviews, seedUserIds, seedUsers } from '@/data/seed';
import { SEED_ORDERS, SEED_USER } from '@/launch-args';

import type { Address, CartLine, Order, Prefs, Profile, Review, User } from './types';

/**
 * App state, including the mock backend's data (users, orders, reviews).
 * It is saved on the device after every change, so the cart, the session and
 * new orders survive a restart. Clearing the app data resets it to the seed.
 */
export type AppState = {
  prefs: Prefs;
  /** Signed-in user id, or null for a guest. */
  session: string | null;
  users: User[];
  addresses: Address[];
  orders: Order[];
  reviews: Review[];
  cart: CartLine[];
  /** Applied promo code, if any. */
  promoCode: string | null;
  /** Product ids on the wishlist. Kept on the device, no sign-in needed. */
  wishlist: string[];
  /** Product-size keys the user wants a back-in-stock alert for. */
  restockAlerts: string[];
};

const STORAGE_KEY = 'app-state-v1';

export function seedState(): AppState {
  return {
    prefs: {
      language: 'system',
      appearance: 'system',
      currency: 'USD',
      notifications: { orders: true, promotions: false, restock: true },
    },
    session: (SEED_USER && seedUserIds[SEED_USER]) || null,
    users: seedUsers,
    addresses: seedAddresses,
    orders: SEED_ORDERS ? seedOrders : [],
    reviews: seedReviews,
    cart: [],
    promoCode: null,
    wishlist: [],
    restockAlerts: [],
  };
}

function loadState(): AppState {
  try {
    const saved = Storage.getItemSync(STORAGE_KEY);
    if (saved) return { ...seedState(), ...(JSON.parse(saved) as Partial<AppState>) };
  } catch {
    // Unreadable data: start from the seed.
  }
  return seedState();
}

export type Action =
  | { type: 'prefs/set'; prefs: Partial<Prefs> }
  | { type: 'prefs/notification'; key: keyof Prefs['notifications']; value: boolean }
  | { type: 'auth/signIn'; userId: string }
  | { type: 'auth/signOut' }
  | { type: 'users/add'; user: User }
  | { type: 'profile/set'; profile: Profile }
  | { type: 'cart/add'; productId: string; size?: string; quantity: number }
  | { type: 'cart/setQuantity'; key: string; quantity: number }
  | { type: 'cart/remove'; key: string }
  | { type: 'cart/clear' }
  | { type: 'promo/apply'; code: string }
  | { type: 'promo/remove' }
  | { type: 'orders/add'; order: Order }
  | { type: 'addresses/upsert'; address: Address }
  | { type: 'addresses/remove'; id: string }
  | { type: 'addresses/makeDefault'; id: string }
  | { type: 'wishlist/toggle'; productId: string }
  | { type: 'restock/toggle'; key: string }
  | { type: 'reviews/add'; review: Review };

export function lineKey(productId: string, size?: string) {
  return size ? `${productId}-${size}` : productId;
}

function toggle(list: string[], item: string) {
  return list.includes(item) ? list.filter((i) => i !== item) : [...list, item];
}

/** Makes `defaultId` the only default address of its user. */
function withSingleDefault(addresses: Address[], userId: string, defaultId: string): Address[] {
  return addresses.map((a) => (a.userId === userId ? { ...a, isDefault: a.id === defaultId } : a));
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
    case 'auth/signIn':
      return { ...state, session: action.userId };
    case 'auth/signOut':
      return { ...state, session: null };
    case 'users/add':
      return { ...state, users: [...state.users, action.user], session: action.user.id };
    case 'profile/set':
      return {
        ...state,
        users: state.users.map((u) => (u.id === state.session ? { ...u, ...action.profile } : u)),
      };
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
      return { ...state, cart: [], promoCode: null };
    case 'promo/apply':
      return { ...state, promoCode: action.code.trim().toUpperCase() };
    case 'promo/remove':
      return { ...state, promoCode: null };
    case 'orders/add':
      return { ...state, orders: [action.order, ...state.orders] };
    case 'addresses/upsert': {
      const { address } = action;
      const exists = state.addresses.some((a) => a.id === address.id);
      let addresses = exists
        ? state.addresses.map((a) => (a.id === address.id ? address : a))
        : [...state.addresses, address];
      const own = addresses.filter((a) => a.userId === address.userId);
      if (address.isDefault || own.length === 1) {
        addresses = withSingleDefault(addresses, address.userId, address.id);
      }
      return { ...state, addresses };
    }
    case 'addresses/remove': {
      const removed = state.addresses.find((a) => a.id === action.id);
      let addresses = state.addresses.filter((a) => a.id !== action.id);
      const next = removed && addresses.find((a) => a.userId === removed.userId);
      if (removed?.isDefault && next) addresses = withSingleDefault(addresses, removed.userId, next.id);
      return { ...state, addresses };
    }
    case 'addresses/makeDefault': {
      const address = state.addresses.find((a) => a.id === action.id);
      if (!address) return state;
      return { ...state, addresses: withSingleDefault(state.addresses, address.userId, address.id) };
    }
    case 'wishlist/toggle':
      return { ...state, wishlist: toggle(state.wishlist, action.productId) };
    case 'restock/toggle':
      return { ...state, restockAlerts: toggle(state.restockAlerts, action.key) };
    case 'reviews/add':
      return { ...state, reviews: [action.review, ...state.reviews] };
  }
}

const StateContext = createContext<AppState | null>(null);
const DispatchContext = createContext<Dispatch<Action> | null>(null);

export function AppStateProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, undefined, loadState);

  // Save after every change, but not the initial state: until something
  // changes, a relaunch with other launch arguments still gets a fresh seed.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    Storage.setItemSync(STORAGE_KEY, JSON.stringify(state));
  }, [state]);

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

/** The signed-in user, or undefined for a guest. */
export function useCurrentUser(): User | undefined {
  const { session, users } = useAppState();
  return users.find((u) => u.id === session);
}

export function useMyAddresses(): Address[] {
  const { session, addresses } = useAppState();
  return session ? addresses.filter((a) => a.userId === session) : [];
}

export function useMyOrders(): Order[] {
  const { session, orders } = useAppState();
  return session ? orders.filter((o) => o.userId === session) : [];
}
