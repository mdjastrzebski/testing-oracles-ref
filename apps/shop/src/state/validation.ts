import type { MessageKey } from '../i18n/en';

export type Errors<K extends string> = Partial<Record<K, MessageKey>>;

export const required = (v: string): MessageKey | undefined =>
  v.trim() ? undefined : 'common.required';

export const cardNumber = (v: string): MessageKey | undefined =>
  required(v) ?? (/^\d{16}$/.test(v.replace(/\s/g, '')) ? undefined : 'checkout.error.card');

export const expiry = (v: string): MessageKey | undefined =>
  required(v) ?? (/^(0[1-9]|1[0-2])\/\d{2}$/.test(v.trim()) ? undefined : 'checkout.error.expiry');

export const cvc = (v: string): MessageKey | undefined =>
  required(v) ?? (/^\d{3}$/.test(v.trim()) ? undefined : 'checkout.error.cvc');

export const email = (v: string): MessageKey | undefined =>
  required(v) ?? (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()) ? undefined : 'editProfile.error.email');

export function validate<K extends string>(
  values: Record<K, string>,
  rules: Partial<Record<K, (v: string) => MessageKey | undefined>>,
): Errors<K> {
  const errors: Errors<K> = {};
  for (const key of Object.keys(rules) as K[]) {
    const error = rules[key]?.(values[key]);
    if (error) errors[key] = error;
  }
  return errors;
}

export const password = (v: string): MessageKey | undefined =>
  required(v) ?? (v.length >= 8 ? undefined : 'auth.error.password');

export const minLength = (n: number, key: MessageKey) => (v: string): MessageKey | undefined =>
  v.trim().length >= n ? undefined : key;
