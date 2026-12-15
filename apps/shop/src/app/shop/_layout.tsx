import { Stack } from 'expo-router';

import { useT } from '@/state/prefs';

export default function ShopLayout() {
  const t = useT();
  return (
    <Stack>
      <Stack.Screen name="index" options={{ title: t('catalog.title') }} />
      <Stack.Screen name="product/[id]" options={{ title: t('product.title') }} />
    </Stack>
  );
}
