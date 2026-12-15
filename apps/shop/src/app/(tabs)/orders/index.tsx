import { router } from 'expo-router';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';

import { OrderStatusPill } from '@/components/order-status';
import { SignedOut } from '@/components/signed-out';
import { AppText, EmptyState } from '@/components/ui';
import { useColors, useFormatDate, useMoney, useT } from '@/state/prefs';
import { useCurrentUser, useMyOrders } from '@/state/store';
import type { Order } from '@/state/types';
import { radius, space } from '@/theme/tokens';

export default function OrdersScreen() {
  const t = useT();
  const colors = useColors();
  const user = useCurrentUser();
  const orders = useMyOrders();

  if (!user) return <SignedOut testID="orders-signed-out" body={t('orders.signedOut.body')} />;

  return (
    <FlatList
      testID="orders-list"
      contentInsetAdjustmentBehavior="automatic"
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={[styles.content, orders.length === 0 && styles.grow]}
      data={orders}
      keyExtractor={(o) => o.number}
      ListEmptyComponent={
        <EmptyState testID="orders-empty" title={t('orders.empty.title')} body={t('orders.empty.body')} />
      }
      renderItem={({ item }) => <OrderRow order={item} />}
    />
  );
}

function OrderRow({ order }: { order: Order }) {
  const t = useT();
  const colors = useColors();
  const money = useMoney();
  const formatDate = useFormatDate();
  const count = order.lines.reduce((sum, l) => sum + l.quantity, 0);
  const title = t('orders.number', { number: order.number });

  return (
    <Pressable
      testID={`order-${order.number}`}
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${t(`orders.status.${order.status}`)}, ${money(order.totalUsd)}`}
      onPress={() => router.push({ pathname: '/orders/[number]', params: { number: order.number } })}
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: colors.surface, borderColor: colors.border, opacity: pressed ? 0.85 : 1 },
      ]}>
      <View style={styles.rowTop}>
        <AppText variant="bodyStrong" style={styles.flex}>
          {title}
        </AppText>
        <OrderStatusPill testID={`order-${order.number}-status`} status={order.status} />
      </View>
      <AppText muted>{formatDate(order.placedAt)}</AppText>
      <View style={styles.rowTop}>
        <AppText muted style={styles.flex}>
          {count === 1 ? t('orders.itemsOne') : t('orders.items', { count })}
        </AppText>
        <AppText testID={`order-${order.number}-total`} variant="bodyStrong">
          {money(order.totalUsd)}
        </AppText>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.lg, gap: space.md },
  grow: { flexGrow: 1 },
  row: { padding: space.lg, gap: space.xs, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  flex: { flex: 1 },
});
