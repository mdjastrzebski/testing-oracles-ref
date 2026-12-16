import { Tabs } from 'expo-router/js-tabs';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import type { ColorValue } from 'react-native';

import { useColors, useT } from '@/state/prefs';
import { cartCount } from '@/state/pricing';
import { useAppState } from '@/state/store';

function tabIcon(name: SymbolViewProps['name']) {
  return function TabIcon({ color, size }: { color: ColorValue; size: number }) {
    return <SymbolView name={name} tintColor={color} size={size} />;
  };
}

export default function TabsLayout() {
  const colors = useColors();
  const t = useT();
  const { cart } = useAppState();
  const count = cartCount(cart);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
      }}>
      <Tabs.Screen
        name="shop"
        options={{ title: t('tab.shop'), tabBarButtonTestID: 'tab-shop', tabBarIcon: tabIcon({ ios: 'bag', android: 'shopping_bag' }) }}
      />
      <Tabs.Screen
        name="cart"
        options={{
          title: t('tab.cart'),
          tabBarButtonTestID: 'tab-cart',
          tabBarIcon: tabIcon({ ios: 'cart', android: 'shopping_cart' }),
          tabBarBadge: count > 0 ? count : undefined,
          // The badge is drawn only, so screen readers hear the count from the label.
          tabBarAccessibilityLabel:
            count === 0 ? undefined : count === 1 ? t('tab.cartCountOne') : t('tab.cartCount', { count }),
          tabBarBadgeStyle: { backgroundColor: colors.badge },
          // Leaving the tab after an order drops the confirmation screen.
          popToTopOnBlur: true,
        }}
      />
      <Tabs.Screen
        name="orders"
        options={{ title: t('tab.orders'), tabBarButtonTestID: 'tab-orders', tabBarIcon: tabIcon({ ios: 'shippingbox', android: 'package_2' }) }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: t('tab.profile'),
          tabBarButtonTestID: 'tab-profile',
          tabBarIcon: tabIcon({ ios: 'person.crop.circle', android: 'account_circle' }),
        }}
      />
    </Tabs>
  );
}
