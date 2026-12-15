import { Image } from 'expo-image';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { AppText, Button, Chip, EmptyState, Loading, Stepper } from '@/components/ui';
import { fetchProduct } from '@/data/api';
import type { Product } from '@/data/products';
import { useColors, useMoney, useT } from '@/state/prefs';
import { FREE_SHIPPING_THRESHOLD_USD } from '@/state/pricing';
import { useDispatch } from '@/state/store';
import { space } from '@/theme/tokens';

const BAR_HEIGHT = 76;

export default function ProductScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useT();
  const colors = useColors();
  const money = useMoney();
  const dispatch = useDispatch();

  const [product, setProduct] = useState<Product | null | undefined>(null);
  const [size, setSize] = useState<string | undefined>();
  const [quantity, setQuantity] = useState(1);
  const [sizeError, setSizeError] = useState(false);
  const [added, setAdded] = useState(false);
  const addedTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    fetchProduct(id).then(setProduct);
    return () => clearTimeout(addedTimer.current);
  }, [id]);

  if (product === null) return <Loading testID="product-loading" label={t('common.loading')} />;
  if (product === undefined) {
    return <EmptyState testID="product-not-found" title={t('product.notFound')} body="" />;
  }

  const needsSize = product.sizes.length > 0;

  function addToCart() {
    if (!product) return;
    if (needsSize && !size) {
      setSizeError(true);
      return;
    }
    dispatch({ type: 'cart/add', productId: product.id, size, quantity });
    setAdded(true);
    clearTimeout(addedTimer.current);
    addedTimer.current = setTimeout(() => setAdded(false), 2000);
  }

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <Stack.Screen options={{ title: product.name }} />
      <ScrollView testID="product-scroll"
      contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content}>
        <Image
          testID="product-image"
          source={product.image}
          style={styles.image}
          contentFit="cover"
          accessibilityLabel={product.name}
        />
        <View style={styles.body}>
          <AppText testID="product-name" variant="title" accessibilityRole="header">
            {product.name}
          </AppText>
          <AppText testID="product-price" variant="display">
            {money(product.priceUsd)}
          </AppText>
          <AppText muted>{t('product.freeShipping', { amount: money(FREE_SHIPPING_THRESHOLD_USD) })}</AppText>

          {needsSize ? (
            <View style={styles.section}>
              <AppText variant="bodyStrong">{t('product.size')}</AppText>
              <View style={styles.sizes}>
                {product.sizes.map((s) => (
                  <Chip
                    key={s}
                    testID={`size-${s}`}
                    label={s}
                    selected={size === s}
                    onPress={() => {
                      setSize(s);
                      setSizeError(false);
                    }}
                  />
                ))}
              </View>
              {sizeError ? (
                <AppText testID="size-error" variant="caption" color={colors.danger}>
                  {t('product.selectSize')}
                </AppText>
              ) : null}
            </View>
          ) : null}

          <View style={styles.section}>
            <AppText variant="bodyStrong">{t('product.quantity')}</AppText>
            <Stepper
              testID="product-quantity"
              value={quantity}
              onChange={setQuantity}
              decreaseLabel={t('cart.decrease', { name: product.name })}
              increaseLabel={t('cart.increase', { name: product.name })}
            />
          </View>

          <View style={styles.section}>
            <AppText variant="bodyStrong">{t('product.description')}</AppText>
            <AppText testID="product-description" muted>
              {product.description}
            </AppText>
          </View>
        </View>
      </ScrollView>

      <View
        testID="product-bar"
        style={[styles.bar, { backgroundColor: colors.surface, borderTopColor: colors.border }]}>
        {added ? (
          <AppText testID="product-added" variant="bodyStrong" color={colors.success} style={styles.added}>
            ✓ {t('product.added')}
          </AppText>
        ) : null}
        <Button
          testID="add-to-cart"
          label={t('product.addToCart')}
          onPress={addToCart}
          style={styles.addButton}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  // Bottom padding keeps the last content above the sticky bar.
  content: { paddingBottom: BAR_HEIGHT + space.xl },
  image: { width: '100%', aspectRatio: 1 },
  body: { padding: space.lg, gap: space.sm },
  section: { marginTop: space.lg, gap: space.sm },
  sizes: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    minHeight: BAR_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  added: { flexShrink: 1 },
  addButton: { flex: 1 },
});
