import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { bug } from '@/bugs';
import { AppText, Button, EmptyState, Stepper } from '@/components/ui';
import { getProduct } from '@/data/api';
import { imageOf } from '@/data/product-images';
import { stockFor } from '@/data/products';
import { checkPromo } from '@/data/promos';
import { useColors, useMoney, useT } from '@/state/prefs';
import { cartTotals } from '@/state/pricing';
import { useAppState, useDispatch } from '@/state/store';
import type { CartLine } from '@/state/types';
import { MIN_TOUCH, palette, radius, space } from '@/theme/tokens';

export default function CartScreen() {
  const t = useT();
  const colors = useColors();
  const money = useMoney();
  const { cart, promoCode } = useAppState();
  const totals = cartTotals(cart, promoCode);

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
        // Keeps the promo code field above the keyboard when the cart is full.
        automaticallyAdjustKeyboardInsets={!bug('keyboard-covers-promo')}
        keyboardShouldPersistTaps="handled"
        data={cart}
        keyExtractor={(l) => l.key}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => <CartRow line={item} />}
        ListFooterComponent={<PromoCode subtotalUsd={totals.subtotalUsd} />}
      />
      <View
        testID="cart-summary"
        style={[styles.summary, { backgroundColor: colors.surface, borderTopColor: colors.border }]}>
        <SummaryRow label={t('cart.subtotal')} value={money(totals.subtotalUsd)} testID="cart-subtotal" />
        {totals.discountUsd > 0 ? (
          <SummaryRow label={t('cart.discount')} value={`−${money(totals.discountUsd)}`} testID="cart-discount" />
        ) : null}
        <SummaryRow
          label={t('cart.shipping')}
          value={totals.shippingUsd === 0 ? t('cart.shippingFree') : money(totals.shippingUsd)}
          testID="cart-shipping"
        />
        <SummaryRow label={t('cart.total')} value={money(totals.totalUsd)} testID="cart-total" strong />
        <Button
          testID="cart-checkout"
          label={t('cart.checkout')}
          onPress={() => router.push('/cart/checkout')}
          style={bug('checkout-wrong-color') && { backgroundColor: colors.success }}
        />
      </View>
    </View>
  );
}

function PromoCode({ subtotalUsd }: { subtotalUsd: number }) {
  const t = useT();
  const colors = useColors();
  const money = useMoney();
  const dispatch = useDispatch();
  const { promoCode } = useAppState();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | undefined>();

  if (promoCode) {
    return (
      <View style={[styles.promo, styles.promoRow, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <AppText testID="promo-applied" color={colors.success} style={styles.flex}>
          {t('promo.applied', { code: promoCode })}
        </AppText>
        <Button
          testID="promo-remove"
          variant="ghost"
          label={t('promo.remove')}
          onPress={() => dispatch({ type: 'promo/remove' })}
        />
      </View>
    );
  }

  function apply() {
    const result = checkPromo(code, subtotalUsd);
    if (typeof result === 'string') {
      setError(t(result, { amount: money(2500) }));
      return;
    }
    dispatch({ type: 'promo/apply', code: result.code });
    setCode('');
    setError(undefined);
  }

  return (
    <View style={[styles.promo, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={styles.promoRow}>
        <TextInput
          testID="promo-input"
          accessibilityLabel={t('promo.label')}
          placeholder={t('promo.label')}
          placeholderTextColor={bug('placeholder-faint') ? '#C7C7CC' : colors.textMuted}
          value={code}
          onChangeText={(text) => {
            setCode(text);
            setError(undefined);
          }}
          onSubmitEditing={apply}
          autoCapitalize="characters"
          autoCorrect={false}
          returnKeyType="done"
          style={[
            styles.promoInput,
            { color: colors.text, borderColor: error ? colors.danger : colors.border },
          ]}
        />
        <Button testID="promo-apply" variant="secondary" label={t('promo.apply')} onPress={apply} disabled={!code.trim()} />
      </View>
      {error ? (
        <AppText testID="promo-error" variant="caption" color={bug('promo-error-gray') ? colors.textMuted : colors.danger}>
          {error}
        </AppText>
      ) : null}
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
    <View
      style={[
        styles.summaryRow,
        bug('summary-label-truncated') && { justifyContent: 'space-between' },
        testID === 'cart-shipping' && bug('summary-uneven') && { marginTop: -6 },
        bug('large-text-clipped') && { height: 22, overflow: 'hidden' },
      ]}>
      <AppText
        variant={strong ? 'bodyStrong' : 'body'}
        muted={!strong}
        color={strong && bug('dark-total-label') ? palette.light.text : undefined}
        numberOfLines={bug('summary-label-truncated') ? 1 : undefined}
        style={bug('summary-label-truncated') ? { width: 72 } : styles.flex}>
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
      <Image source={imageOf(product)} style={styles.thumb} contentFit="cover" />
      <View style={bug('cart-row-overflow') ? styles.bugRowBody : styles.rowBody}>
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
            max={Math.min(10, stockFor(product, line.size))}
            onChange={(quantity) => dispatch({ type: 'cart/setQuantity', key: line.key, quantity })}
            decreaseLabel={t('cart.decrease', { name: product.name })}
            increaseLabel={t('cart.increase', { name: product.name })}
          />
          <Pressable
            testID={`cart-line-${id}-remove`}
            accessibilityRole="button"
            accessibilityLabel={t('cart.remove', { name: product.name })}
            onPress={() => dispatch({ type: 'cart/remove', key: line.key })}
            style={[styles.remove, bug('remove-slipped') && { marginTop: 12 }]}>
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
  flex: { flex: 1 },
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
  bugRowBody: { gap: space.xs },
  rowActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: space.xs },
  remove: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  promo: {
    padding: space.md,
    gap: space.sm,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'column',
  },
  promoRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  promoInput: {
    flex: 1,
    minHeight: MIN_TOUCH,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    fontSize: 16,
  },
  summary: { padding: space.lg, gap: space.sm, borderTopWidth: StyleSheet.hairlineWidth },
  summaryRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
});
