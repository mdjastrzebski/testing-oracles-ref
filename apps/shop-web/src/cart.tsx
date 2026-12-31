import { createContext, useContext, useReducer, type ReactNode } from 'react';

import type { CartLine } from './shared';

interface State {
  cart: CartLine[];
  promoCode?: string;
  /** Where the updates of the last order go. */
  orderEmail?: string;
}

type Action =
  | { type: 'add'; productId: string; size?: string; quantity: number }
  | { type: 'setQuantity'; key: string; quantity: number }
  | { type: 'remove'; key: string }
  | { type: 'promo'; code?: string }
  | { type: 'order'; email: string };

function reduce(state: State, action: Action): State {
  switch (action.type) {
    case 'add': {
      const { productId, size, quantity } = action;
      const key = size ? `${productId}-${size}` : productId;
      const there = state.cart.find((line) => line.key === key);
      if (there) return { ...state, cart: state.cart.map((line) => (line === there ? { ...line, quantity: line.quantity + quantity } : line)) };
      return { ...state, cart: [...state.cart, { key, productId, size, quantity }] };
    }
    case 'setQuantity':
      return { ...state, cart: state.cart.map((line) => (line.key === action.key ? { ...line, quantity: action.quantity } : line)) };
    case 'remove':
      return { ...state, cart: state.cart.filter((line) => line.key !== action.key) };
    case 'promo':
      return { ...state, promoCode: action.code };
    case 'order':
      return { cart: [], orderEmail: action.email };
  }
}

const Cart = createContext<[State, (action: Action) => void] | undefined>(undefined);

/** Keeps the cart until the page is loaded again. There is no backend. */
export function CartProvider({ children }: { children: ReactNode }) {
  return <Cart value={useReducer(reduce, { cart: [] })}>{children}</Cart>;
}

export function useCart() {
  const cart = useContext(Cart);
  if (!cart) throw new Error('useCart needs a CartProvider around it');
  return cart;
}
