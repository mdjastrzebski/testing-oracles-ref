import { router } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';

import { AppText, Card, ListRow } from '@/components/ui';
import { useColors, useT } from '@/state/prefs';
import { useAppState } from '@/state/store';
import { space } from '@/theme/tokens';

export default function ProfileScreen() {
  const t = useT();
  const colors = useColors();
  const { profile, addresses, orders } = useAppState();
  const initials = profile.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');

  return (
    <ScrollView
      testID="profile"
      contentInsetAdjustmentBehavior="automatic"
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <View
          testID="profile-avatar"
          accessibilityLabel={profile.name}
          style={[styles.avatar, { backgroundColor: colors.primary }]}>
          <AppText variant="display" color={colors.onPrimary}>
            {initials}
          </AppText>
        </View>
        <View style={styles.headerText}>
          <AppText testID="profile-name" variant="title" numberOfLines={1}>
            {profile.name}
          </AppText>
          <AppText testID="profile-email" muted numberOfLines={1}>
            {profile.email}
          </AppText>
        </View>
      </View>

      <Card style={styles.card}>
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
        <ListRow
          testID="profile-settings"
          title={t('profile.settings')}
          onPress={() => router.push('/profile/settings')}
          last
        />
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: space.xxl },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.lg, padding: space.lg },
  avatar: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center' },
  headerText: { flex: 1, gap: space.xs },
  card: { marginHorizontal: space.lg },
});
