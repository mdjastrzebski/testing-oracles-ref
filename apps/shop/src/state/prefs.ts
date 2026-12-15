import { useLocales } from 'expo-localization';
import { useCallback, useMemo } from 'react';
import { useColorScheme } from 'react-native';

import { de } from '@/i18n/de';
import { en, type MessageKey } from '@/i18n/en';
import { pl } from '@/i18n/pl';
import { palette, type Colors } from '@/theme/tokens';

import { useAppState } from './store';
import type { Currency, Language } from './types';

const dictionaries = { en, de, pl };
const intlLocale: Record<Language, string> = { en: 'en-US', de: 'de-DE', pl: 'pl-PL' };

/** Fixed demo rates from USD. */
const RATES: Record<Currency, number> = { USD: 1, EUR: 0.92, PLN: 3.95 };

/** The language in effect: the in-app choice, or the device's when "System". */
export function useLanguage(): Language {
  const { prefs } = useAppState();
  const locales = useLocales();
  if (prefs.language !== 'system') return prefs.language;
  const device = locales[0]?.languageCode;
  return device === 'de' || device === 'pl' ? device : 'en';
}

export function useT() {
  const dict = dictionaries[useLanguage()];
  return useCallback(
    (key: MessageKey, params?: Record<string, string | number>) => {
      let text = dict[key];
      if (params) {
        for (const [name, value] of Object.entries(params)) {
          text = text.replace(`{${name}}`, String(value));
        }
      }
      return text;
    },
    [dict],
  );
}

export function useScheme(): 'light' | 'dark' {
  const { prefs } = useAppState();
  const device = useColorScheme();
  if (prefs.appearance !== 'system') return prefs.appearance;
  return device === 'dark' ? 'dark' : 'light';
}

export function useColors(): Colors {
  return palette[useScheme()];
}

/** Formats USD cents in the selected currency and the current language. */
export function useMoney() {
  const { prefs } = useAppState();
  const language = useLanguage();
  const formatter = useMemo(
    () =>
      new Intl.NumberFormat(intlLocale[language], { style: 'currency', currency: prefs.currency }),
    [language, prefs.currency],
  );
  return useCallback(
    (usdCents: number) => formatter.format((usdCents * RATES[prefs.currency]) / 100),
    [formatter, prefs.currency],
  );
}

export function useFormatDate() {
  const language = useLanguage();
  const formatter = useMemo(
    () => new Intl.DateTimeFormat(intlLocale[language], { dateStyle: 'medium' }),
    [language],
  );
  return useCallback((iso: string) => formatter.format(new Date(iso)), [formatter]);
}
