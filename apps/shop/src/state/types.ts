export type Language = 'en' | 'de' | 'pl';
export type Currency = 'USD' | 'EUR' | 'PLN';
export type Appearance = 'system' | 'light' | 'dark';

export type Prefs = {
  language: Language | 'system';
  appearance: Appearance;
  currency: Currency;
  notifications: { orders: boolean; promotions: boolean; restock: boolean };
};

export type User = {
  id: string;
  email: string;
  /** Plain text: this is a mock backend for testing only. */
  password: string;
  name: string;
  phone: string;
};

export type Profile = Pick<User, 'name' | 'email' | 'phone'>;

export type CartLine = {
  /** productId plus size, so two sizes of one product are two lines. */
  key: string;
  productId: string;
  size?: string;
  quantity: number;
};

export type Address = {
  id: string;
  userId: string;
  label: string;
  name: string;
  street: string;
  city: string;
  postalCode: string;
  isDefault: boolean;
};

export type OrderStatus = 'processing' | 'shipped' | 'delivered';

export type OrderLine = {
  productId: string;
  name: string;
  size?: string;
  quantity: number;
  unitPriceUsd: number;
};

export type Order = {
  number: string;
  /** null for a guest order. */
  userId: string | null;
  email: string;
  placedAt: string;
  status: OrderStatus;
  lines: OrderLine[];
  address: { name: string; street: string; city: string; postalCode: string };
  promoCode?: string;
  subtotalUsd: number;
  discountUsd: number;
  shippingUsd: number;
  totalUsd: number;
};

export type Review = {
  id: string;
  productId: string;
  author: string;
  rating: number;
  title: string;
  body: string;
  date: string;
};
