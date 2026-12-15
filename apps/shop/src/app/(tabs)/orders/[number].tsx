import { Image } from 'expo-image';
import { Stack, useLocalSearchParams } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';

import { OrderStatusPill } from '@/components/order-status';
import { AppText, Card, EmptyState, SectionTitle } from '@/components/ui';
import { getProduct } from '@/data/api';
import { useColors, useFormatDate, useMoney, useT } from '@/state/prefs';
import { useAppState } from '@/state/store';
import { radius, space } from '@/theme/tokens';

export default function OrderDetailsScreen() {
  const { number } = useLocalSearchParams<{ number: string }>();
  const t = useT();
  const colors = useColors();
  const money = useMoney();
  const formatDate = useFormatDate();
  const { orders } = useAppState();
  const order = orders.find((o) => o.number === number);

  if (!order) {
    return <EmptyState testID="order-not-found" title={t('order.notFound')} body="" />;
  }

  return (
    <ScrollView
      testID="order-details"
      contentInsetAdjustmentBehavior="automatic"
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title: t('order.title', { number: order.number }) }} />
      <View style={styles.header}>
        <AppText testID="order-details-title" variant="title" accessibilityRole="header">
          {t('order.title', { number: order.number })}
        </AppText>
        <AppText muted>{t('order.placedOn', { date: formatDate(order.placedAt) })}</AppText>
        <OrderStatusPill testID="order-details-status" status={order.status} />
      </View>

      <SectionTitle>{t('order.items')}</SectionTitle>
      <Card style={styles.card}>
        {order.lines.map((line, index) => {
          const product = getProduct(line.productId);
          return (
            <View
              key={`${line.productId}-${line.size ?? ''}`}
              testID={`order-line-${line.productId}`}
              style={[
                styles.line,
                index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
              ]}>
              {product ? <Image source={product.image} style={styles.thumb} /> : null}
              <View style={styles.flex}>
                <AppText numberOfLines={2}>{line.name}</AppText>
                <AppText variant="caption" muted>
                  {line.size ? `${t('cart.size', { size: line.size })} · ` : ''}× {line.quantity}
                </AppText>
              </View>
              <AppText variant="bodyStrong">{money(line.unitPriceUsd * line.quantity)}</AppText>
            </View>
          );
        })}
      </Card>

      <SectionTitle>{t('order.deliverTo')}</SectionTitle>
      <Card style={[styles.card, styles.padded]}>
        <AppText testID="order-details-address-name" variant="bodyStrong">
          {order.address.name}
        </AppText>
        <AppText muted>{order.address.street}</AppText>
        <AppText muted>
          {order.address.postalCode} {order.address.city}
        </AppText>
      </Card>

      <Card style={[styles.card, styles.padded, styles.totals]}>
        <Row label={t('cart.subtotal')} value={money(order.subtotalUsd)} />
        <Row
          label={t('cart.shipping')}
          value={order.shippingUsd === 0 ? t('cart.shippingFree') : money(order.shippingUsd)}
        />
        <Row label={t('order.total')} value={money(order.totalUsd)} testID="order-details-total" strong />
      </Card>
    </ScrollView>
  );
}

function Row({ label, value, testID, strong }: { label: string; value: string; testID?: string; strong?: boolean }) {
  return (
    <View style={styles.totalRow}>
      <AppText muted={!strong} variant={strong ? 'bodyStrong' : 'body'} style={styles.flex}>
        {label}
      </AppText>
      <AppText testID={testID} variant={strong ? 'price' : 'body'}>
        {value}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: space.xxl },
  header: { padding: space.lg, gap: space.xs },
  card: { marginHorizontal: space.lg },
  padded: { padding: space.lg, gap: space.xs },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md },
  thumb: { width: 48, height: 48, borderRadius: radius.sm },
  flex: { flex: 1 },
  totals: { marginTop: space.xl },
  totalRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
});
