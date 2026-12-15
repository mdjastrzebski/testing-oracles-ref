import { DarkTheme, DefaultTheme, ThemeProvider, type Theme } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { StatusBar } from 'expo-status-bar';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import type { ColorValue } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { useColors, useScheme, useT } from '@/state/prefs';
import { cartCount } from '@/state/pricing';
import { AppStateProvider, useAppState } from '@/state/store';

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AppStateProvider>
        <ThemedTabs />
      </AppStateProvider>
    </SafeAreaProvider>
  );
}

function tabIcon(name: SFSymbol) {
  return function TabIcon({ color, size }: { color: ColorValue; size: number }) {
    return <SymbolView name={name} tintColor={color} size={size} />;
  };
}

function ThemedTabs() {
  const scheme = useScheme();
  const colors = useColors();
  const t = useT();
  const { cart } = useAppState();
  const count = cartCount(cart);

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

  return (
    <ThemeProvider value={theme}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: colors.primary,
          tabBarInactiveTintColor: colors.textMuted,
        }}>
        <Tabs.Screen
          name="shop"
          options={{
            title: t('tab.shop'),
            tabBarButtonTestID: 'tab-shop',
            tabBarIcon: tabIcon('bag'),
          }}
        />
        <Tabs.Screen
          name="cart"
          options={{
            title: t('tab.cart'),
            tabBarButtonTestID: 'tab-cart',
            tabBarIcon: tabIcon('cart'),
            tabBarBadge: count > 0 ? count : undefined,
            tabBarBadgeStyle: { backgroundColor: colors.badge },
            // Leaving the tab after an order drops the confirmation screen.
            popToTopOnBlur: true,
          }}
        />
        <Tabs.Screen
          name="orders"
          options={{
            title: t('tab.orders'),
            tabBarButtonTestID: 'tab-orders',
            tabBarIcon: tabIcon('shippingbox'),
          }}
        />
        <Tabs.Screen
          name="profile"
          options={{
            title: t('tab.profile'),
            tabBarButtonTestID: 'tab-profile',
            tabBarIcon: tabIcon('person.crop.circle'),
          }}
        />
        <Tabs.Screen name="index" options={{ href: null }} />
      </Tabs>
    </ThemeProvider>
  );
}
