import { Stack } from 'expo-router';

import { useScheme, useT } from '@/state/prefs';

export default function ProfileLayout() {
  const t = useT();
  const scheme = useScheme();
  return (
    <Stack screenOptions={{ statusBarStyle: scheme === 'dark' ? 'light' : 'dark' }}>
      <Stack.Screen name="index" options={{ title: t('profile.title') }} />
      <Stack.Screen name="edit" options={{ title: t('editProfile.title') }} />
      <Stack.Screen name="addresses" options={{ title: t('addresses.title') }} />
      <Stack.Screen name="address/[id]" options={{ title: '' }} />
      <Stack.Screen name="settings" options={{ title: t('settings.title') }} />
      <Stack.Screen name="wishlist" options={{ title: t('wishlist.title') }} />
    </Stack>
  );
}
