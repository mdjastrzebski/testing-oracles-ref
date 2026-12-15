import { Image } from 'expo-image';
import { router } from 'expo-router';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';

import { AppText, Button, EmptyState, Stepper } from '@/components/ui';
import { getProduct } from '@/data/api';
import { useColors, useMoney, useT } from '@/state/prefs';
import { cartTotals } from '@/state/pricing';
import { useAppState, useDispatch } from '@/state/store';
import type { CartLine } from '@/state/types';
import { MIN_TOUCH, radius, space } from '@/theme/tokens';

export default function CartScreen() {
  const t = useT();
  const colors = useColors();
  const money = useMoney();
  const { cart } = useAppState();
  const totals = cartTotals(cart);

  if (cart.length === 0) {
    return (
      <View style={[styles.screen, { backgroundColor: colors.background }]}>
        <EmptyState
          testID="cart-empty"
          title={t('cart.empty.title')}
          body={t('cart.empty.body')}
          action={
            <Button testID="cart-start-shopping" label={t('cart.empty.cta')} onPress={() => router.navigate('/shop')} />
          }
        />
      </View>
    );
  }

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <FlatList
        testID="cart-list"
      contentInsetAdjustmentBehavior="automatic"
        data={cart}
        keyExtractor={(l) => l.key}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => <CartRow line={item} />}
      />
      <View
        testID="cart-summary"
        style={[styles.summary, { backgroundColor: colors.surface, borderTopColor: colors.border }]}>
        <SummaryRow label={t('cart.subtotal')} value={money(totals.subtotalUsd)} testID="cart-subtotal" />
        <SummaryRow
          label={t('cart.shipping')}
          value={totals.shippingUsd === 0 ? t('cart.shippingFree') : money(totals.shippingUsd)}
          testID="cart-shipping"
        />
        <SummaryRow label={t('cart.total')} value={money(totals.totalUsd)} testID="cart-total" strong />
        <Button testID="cart-checkout" label={t('cart.checkout')} onPress={() => router.push('/cart/checkout')} />
      </View>
    </View>
  );
}

function SummaryRow({
  label,
  value,
  testID,
  strong,
}: {
  label: string;
  value: string;
  testID: string;
  strong?: boolean;
}) {
  return (
    <View style={styles.summaryRow}>
      <AppText variant={strong ? 'bodyStrong' : 'body'} muted={!strong} style={styles.summaryLabel}>
        {label}
      </AppText>
      <AppText testID={testID} variant={strong ? 'price' : 'body'}>
        {value}
      </AppText>
    </View>
  );
}

function CartRow({ line }: { line: CartLine }) {
  const t = useT();
  const colors = useColors();
  const money = useMoney();
  const dispatch = useDispatch();
  const product = getProduct(line.productId);
  if (!product) return null;
  const id = line.key;

  return (
    <View testID={`cart-line-${id}`} style={[styles.row, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Image source={product.image} style={styles.thumb} contentFit="cover" />
      <View style={styles.rowBody}>
        <AppText testID={`cart-line-${id}-name`} variant="bodyStrong" numberOfLines={2}>
          {product.name}
        </AppText>
        {line.size ? (
          <AppText variant="caption" muted>
            {t('cart.size', { size: line.size })}
          </AppText>
        ) : null}
        <AppText testID={`cart-line-${id}-price`} variant="body">
          {money(product.priceUsd * line.quantity)}
        </AppText>
        <View style={styles.rowActions}>
          <Stepper
            testID={`cart-line-${id}-quantity`}
            value={line.quantity}
            onChange={(quantity) => dispatch({ type: 'cart/setQuantity', key: line.key, quantity })}
            decreaseLabel={t('cart.decrease', { name: product.name })}
            increaseLabel={t('cart.increase', { name: product.name })}
          />
          <Pressable
            testID={`cart-line-${id}-remove`}
            accessibilityRole="button"
            accessibilityLabel={t('cart.remove', { name: product.name })}
            onPress={() => dispatch({ type: 'cart/remove', key: line.key })}
            style={styles.remove}>
            <AppText variant="title" color={colors.danger}>
              ✕
            </AppText>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  list: { padding: space.lg, gap: space.md },
  row: {
    flexDirection: 'row',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  thumb: { width: 72, height: 72, borderRadius: radius.md },
  rowBody: { flex: 1, gap: space.xs },
  rowActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: space.xs },
  remove: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  summary: { padding: space.lg, gap: space.sm, borderTopWidth: StyleSheet.hairlineWidth },
  summaryRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  summaryLabel: { flex: 1 },
});
