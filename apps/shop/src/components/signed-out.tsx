import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Button, EmptyState } from '@/components/ui';
import { useColors, useT } from '@/state/prefs';
import { space } from '@/theme/tokens';

/** Shown in place of a screen that needs an account. */
export function SignedOut({ body, testID }: { body: string; testID: string }) {
  const t = useT();
  const colors = useColors();
  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <EmptyState
        testID={testID}
        title={t('auth.signedOut.title')}
        body={body}
        action={
          <View style={styles.actions}>
            <Button testID={`${testID}-sign-in`} label={t('auth.signIn')} onPress={() => router.push('/sign-in')} />
            <Button
              testID={`${testID}-sign-up`}
              variant="secondary"
              label={t('auth.signUp')}
              onPress={() => router.push('/sign-up')}
            />
          </View>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  actions: { alignSelf: 'stretch', gap: space.sm },
});
