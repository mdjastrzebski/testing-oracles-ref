import { Stack } from 'expo-router';

import { useT } from '@/state/prefs';

export default function ProfileLayout() {
  const t = useT();
  return (
    <Stack>
      <Stack.Screen name="index" options={{ title: t('profile.title') }} />
      <Stack.Screen name="edit" options={{ title: t('editProfile.title') }} />
      <Stack.Screen name="addresses" options={{ title: t('addresses.title') }} />
      <Stack.Screen name="address/[id]" options={{ title: '' }} />
      <Stack.Screen name="settings" options={{ title: t('settings.title') }} />
    </Stack>
  );
}
