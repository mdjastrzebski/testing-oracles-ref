import { DarkTheme, DefaultTheme, Stack, ThemeProvider, type Theme } from 'expo-router';
import { useEffect } from 'react';
import { Appearance } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { useColors, useScheme } from '@/state/prefs';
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

  // The root stack only holds the tabs and the "/" redirect, so the redirect
  // never shows up as a tab (or as a fifth tab to VoiceOver).
  return (
    <ThemeProvider value={theme}>
      <Stack screenOptions={{ headerShown: false }} />
    </ThemeProvider>
  );
}
