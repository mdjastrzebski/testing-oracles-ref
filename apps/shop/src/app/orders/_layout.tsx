import { Stack } from 'expo-router';

import { useT } from '@/state/prefs';

export default function OrdersLayout() {
  const t = useT();
  return (
    <Stack>
      <Stack.Screen name="index" options={{ title: t('orders.title') }} />
      <Stack.Screen name="[number]" options={{ title: '' }} />
    </Stack>
  );
}
