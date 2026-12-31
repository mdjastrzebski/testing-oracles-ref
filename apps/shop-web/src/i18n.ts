import { de, en, type MessageKey } from './shared';

const languages = { en: { texts: en, locale: 'en-US' }, de: { texts: de, locale: 'de-DE' } };

const asked = new URL(location.href).searchParams.get('lang') ?? 'en';
export const language = asked in languages ? (asked as keyof typeof languages) : 'en';
const { texts, locale } = languages[language];
const usd = new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD' });

export function t(key: MessageKey, params: Record<string, string | number> = {}): string {
  return Object.entries(params).reduce((text, [name, value]) => text.replace(`{${name}}`, String(value)), texts[key]);
}

export const money = (usdCents: number): string => usd.format(usdCents / 100);
