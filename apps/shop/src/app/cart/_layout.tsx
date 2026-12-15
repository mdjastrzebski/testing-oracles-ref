import { Stack } from 'expo-router';

import { useT } from '@/state/prefs';

export default function CartLayout() {
  const t = useT();
  return (
    <Stack>
      <Stack.Screen name="index" options={{ title: t('cart.title') }} />
      <Stack.Screen name="checkout" options={{ title: t('checkout.title') }} />
      <Stack.Screen
        name="confirmation"
        options={{ title: t('confirmation.title'), headerBackVisible: false, gestureEnabled: false }}
      />
    </Stack>
  );
}
