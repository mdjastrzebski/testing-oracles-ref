import { Stack } from 'expo-router';

import { useScheme, useT } from '@/state/prefs';

export default function ShopLayout() {
  const t = useT();
  const scheme = useScheme();
  return (
    <Stack screenOptions={{ statusBarStyle: scheme === 'dark' ? 'light' : 'dark' }}>
      <Stack.Screen name="index" options={{ title: t('catalog.title') }} />
      <Stack.Screen name="product/[id]" options={{ title: t('product.title') }} />
    </Stack>
  );
}
