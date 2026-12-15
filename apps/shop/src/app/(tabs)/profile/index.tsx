import { router } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';

import { AppText, Button, Card, ListRow } from '@/components/ui';
import { useColors, useT } from '@/state/prefs';
import { useAppState, useCurrentUser, useDispatch, useMyAddresses, useMyOrders } from '@/state/store';
import { space } from '@/theme/tokens';

export default function ProfileScreen() {
  const t = useT();
  const colors = useColors();
  const dispatch = useDispatch();
  const user = useCurrentUser();
  const addresses = useMyAddresses();
  const orders = useMyOrders();
  const { wishlist } = useAppState();

  return (
    <ScrollView
      testID="profile"
      contentInsetAdjustmentBehavior="automatic"
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.content}>
      {user ? (
        <View style={styles.header}>
          <View
            testID="profile-avatar"
            accessibilityLabel={user.name}
            style={[styles.avatar, { backgroundColor: colors.primary }]}>
            <AppText variant="display" color={colors.onPrimary}>
              {initials(user.name)}
            </AppText>
          </View>
          <View style={styles.headerText}>
            <AppText testID="profile-name" variant="title" numberOfLines={1}>
              {user.name}
            </AppText>
            <AppText testID="profile-email" muted numberOfLines={1}>
              {user.email}
            </AppText>
          </View>
        </View>
      ) : (
        <Card style={[styles.card, styles.signedOut]}>
          <AppText testID="profile-signed-out" variant="title">
            {t('auth.signedOut.title')}
          </AppText>
          <AppText muted>{t('auth.signedOut.body')}</AppText>
          <Button testID="profile-sign-in" label={t('auth.signIn')} onPress={() => router.push('/sign-in')} />
          <Button
            testID="profile-sign-up"
            variant="secondary"
            label={t('auth.signUp')}
            onPress={() => router.push('/sign-up')}
          />
        </Card>
      )}

      <Card style={styles.card}>
        {user ? (
          <>
            <ListRow testID="profile-edit" title={t('profile.edit')} onPress={() => router.push('/profile/edit')} />
            <ListRow
              testID="profile-addresses"
              title={t('profile.addresses')}
              value={String(addresses.length)}
              onPress={() => router.push('/profile/addresses')}
            />
            <ListRow
              testID="profile-orders"
              title={t('profile.orders')}
              value={String(orders.length)}
              onPress={() => router.navigate('/orders')}
            />
          </>
        ) : null}
        <ListRow
          testID="profile-wishlist"
          title={t('profile.wishlist')}
          value={String(wishlist.length)}
          onPress={() => router.push('/profile/wishlist')}
        />
        <ListRow
          testID="profile-settings"
          title={t('profile.settings')}
          onPress={() => router.push('/profile/settings')}
          last
        />
      </Card>

      {user ? (
        <Button
          testID="profile-sign-out"
          variant="ghost"
          label={t('auth.signOut')}
          onPress={() => dispatch({ type: 'auth/signOut' })}
          style={styles.signOut}
        />
      ) : null}
    </ScrollView>
  );
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');
}

const styles = StyleSheet.create({
  content: { paddingBottom: space.xxl, gap: space.lg },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.lg, padding: space.lg, paddingBottom: 0 },
  avatar: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center' },
  headerText: { flex: 1, gap: space.xs },
  card: { marginHorizontal: space.lg },
  signedOut: { marginTop: space.lg, padding: space.lg, gap: space.md },
  signOut: { marginHorizontal: space.lg },
});
