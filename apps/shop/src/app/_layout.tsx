import { DarkTheme, DefaultTheme, Stack, ThemeProvider, type Theme } from 'expo-router';
import { useEffect } from 'react';
import { Appearance } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { useColors, useScheme, useT } from '@/state/prefs';
import { AppStateProvider, useAppState } from '@/state/store';

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AppStateProvider>
        <Themed />
      </AppStateProvider>
    </SafeAreaProvider>
  );
}

function Themed() {
  const { prefs } = useAppState();
  // Tell iOS about the in-app appearance too, so native UI (status bar,
  // headers, keyboard, switches) matches the React views.
  useEffect(() => {
    Appearance.setColorScheme(prefs.appearance === 'system' ? 'auto' : prefs.appearance);
  }, [prefs.appearance]);

  const scheme = useScheme();
  const colors = useColors();
  const t = useT();
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const theme: Theme = {
    ...base,
    colors: {
      ...base.colors,
      primary: colors.primary,
      background: colors.background,
      card: colors.surface,
      text: colors.text,
      border: colors.border,
    },
  };

  // The root stack holds the tabs, the "/" redirect (outside the tabs, so it
  // is never announced as a fifth tab) and screens that open as modals from
  // anywhere, such as sign-in from checkout.
  const modal = {
    presentation: 'modal' as const,
    headerShown: true,
    statusBarStyle: scheme === 'dark' ? ('light' as const) : ('dark' as const),
  };
  return (
    <ThemeProvider value={theme}>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="index" />
        <Stack.Screen name="sign-in" options={{ ...modal, title: t('auth.signIn') }} />
        <Stack.Screen name="sign-up" options={{ ...modal, title: t('auth.signUp') }} />
        <Stack.Screen name="review/[id]" options={{ ...modal, title: t('review.title') }} />
      </Stack>
    </ThemeProvider>
  );
}
