import { router } from 'expo-router';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';

import { bug } from '@/bugs';
import { AppText, Button, Pill } from '@/components/ui';
import { useColors, useT } from '@/state/prefs';
import { useMyAddresses } from '@/state/store';
import type { Address } from '@/state/types';
import { radius, space } from '@/theme/tokens';

export default function AddressesScreen() {
  const t = useT();
  const colors = useColors();
  const addresses = useMyAddresses();

  return (
    <FlatList
      testID="addresses-list"
      contentInsetAdjustmentBehavior={bug('address-under-header') ? 'never' : 'automatic'}
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
      data={addresses}
      keyExtractor={(a) => a.id}
      ListEmptyComponent={
        <AppText testID="addresses-empty" muted style={styles.empty}>
          {t('addresses.empty')}
        </AppText>
      }
      renderItem={({ item }) => <AddressRow address={item} />}
      ListFooterComponent={
        <Button
          testID="addresses-add"
          variant="secondary"
          label={t('addresses.add')}
          onPress={() => router.push({ pathname: '/profile/address/[id]', params: { id: 'new' } })}
        />
      }
    />
  );
}

function AddressRow({ address }: { address: Address }) {
  const t = useT();
  const colors = useColors();
  return (
    <Pressable
      testID={`address-${address.id}`}
      accessibilityRole="button"
      accessibilityLabel={`${address.label}, ${address.street}, ${address.city}`}
      onPress={() => router.push({ pathname: '/profile/address/[id]', params: { id: address.id } })}
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: colors.surface, borderColor: colors.border, opacity: pressed ? 0.85 : 1 },
      ]}>
      <View style={styles.rowTop}>
        <AppText variant="bodyStrong" style={styles.flex}>
          {address.label}
        </AppText>
        {address.isDefault ? (
          <Pill testID={`address-${address.id}-default`} tone="success" label={t('addresses.default')} />
        ) : null}
      </View>
      <AppText muted>{address.name}</AppText>
      <AppText muted>{address.street}</AppText>
      <AppText muted>
        {address.postalCode} {address.city}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.lg, gap: space.md },
  empty: { textAlign: 'center', padding: space.xl },
  row: { padding: space.lg, gap: space.xs, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  flex: { flex: 1 },
});
