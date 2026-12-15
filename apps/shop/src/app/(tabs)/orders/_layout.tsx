import { Stack } from 'expo-router';

import { useScheme, useT } from '@/state/prefs';

export default function OrdersLayout() {
  const t = useT();
  const scheme = useScheme();
  return (
    <Stack screenOptions={{ statusBarStyle: scheme === 'dark' ? 'light' : 'dark' }}>
      <Stack.Screen name="index" options={{ title: t('orders.title') }} />
      <Stack.Screen name="[number]" options={{ title: '' }} />
    </Stack>
  );
}
