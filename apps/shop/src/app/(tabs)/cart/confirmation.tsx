import { router, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { bug } from '@/bugs';
import { AppText, Button } from '@/components/ui';
import { useColors, useT } from '@/state/prefs';
import { useCurrentUser } from '@/state/store';
import { space } from '@/theme/tokens';

export default function ConfirmationScreen() {
  const { number } = useLocalSearchParams<{ number: string }>();
  const t = useT();
  const colors = useColors();
  const user = useCurrentUser();

  return (
    <View testID="confirmation" style={[styles.screen, { backgroundColor: colors.background }]}>
      <AppText style={styles.icon} color={colors.success}>
        ✓
      </AppText>
      <AppText testID="confirmation-heading" variant="title" style={styles.center} accessibilityRole="header">
        {t('confirmation.heading')}
      </AppText>
      <AppText testID="confirmation-body" muted style={styles.center}>
        {t('confirmation.body', { number })}
      </AppText>
      {user ? null : (
        <AppText testID="confirmation-guest-hint" muted style={styles.center}>
          {t('confirmation.guestHint')}
        </AppText>
      )}
      <View style={styles.actions}>
        {user ? (
          <Button
            testID="confirmation-view-order"
            label={t('confirmation.viewOrder')}
            onPress={() => {
              router.dismissAll();
              router.navigate({ pathname: '/orders/[number]', params: { number } });
            }}
          />
        ) : null}
        <Button
          testID="confirmation-continue"
          variant={user ? 'secondary' : 'primary'}
          style={user && bug('confirmation-overlap') ? { marginTop: -24 } : undefined}
          label={t('confirmation.continue')}
          onPress={() => {
            router.dismissAll();
            router.navigate('/shop');
          }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xxl, gap: space.md },
  icon: { fontSize: 56, lineHeight: 64 },
  center: { textAlign: 'center' },
  actions: { alignSelf: 'stretch', gap: space.sm, marginTop: space.xl },
});
