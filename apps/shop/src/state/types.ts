export type Language = 'en' | 'de' | 'pl';
export type Currency = 'USD' | 'EUR' | 'PLN';
export type Appearance = 'system' | 'light' | 'dark';

export type Prefs = {
  language: Language | 'system';
  appearance: Appearance;
  currency: Currency;
  notifications: { orders: boolean; promotions: boolean; restock: boolean };
};

export type CartLine = {
  /** productId plus size, so two sizes of one product are two lines. */
  key: string;
  productId: string;
  size?: string;
  quantity: number;
};

export type Address = {
  id: string;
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
  placedAt: string;
  status: OrderStatus;
  lines: OrderLine[];
  address: Omit<Address, 'id' | 'isDefault' | 'label'>;
  subtotalUsd: number;
  shippingUsd: number;
  totalUsd: number;
};

export type Profile = { name: string; email: string; phone: string };
