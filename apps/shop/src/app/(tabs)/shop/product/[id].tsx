import { Image } from 'expo-image';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { bug } from '@/bugs';
import { AppText, Button, Card, Chip, EmptyState, Loading, Stepper } from '@/components/ui';
import { fetchProduct } from '@/data/api';
import { imageOf } from '@/data/product-images';
import { isSoldOut, LOW_STOCK, stockFor, type Product } from '@/data/products';
import { useColors, useFormatDate, useMoney, useT } from '@/state/prefs';
import { FREE_SHIPPING_THRESHOLD_USD } from '@/state/pricing';
import { lineKey, useAppState, useCurrentUser, useDispatch } from '@/state/store';
import { MIN_TOUCH, palette, space } from '@/theme/tokens';

const BAR_HEIGHT = 76;

export default function ProductScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useT();
  const colors = useColors();
  const money = useMoney();
  const dispatch = useDispatch();
  const { cart, wishlist, restockAlerts } = useAppState();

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
  const soldOut = isSoldOut(product);
  const inCart = cart.find((l) => l.key === lineKey(product.id, size))?.quantity ?? 0;
  // Stock left for the chosen size (or the product), minus what is in the cart.
  const available = needsSize && !size ? Infinity : stockFor(product, size) - inCart;
  const maxQuantity = Math.max(1, Math.min(10, available));
  const lowStock = Number.isFinite(available) && available > 0 && available <= LOW_STOCK;
  const onWishlist = wishlist.includes(product.id);
  const alertKey = lineKey(product.id, size);
  const alertOn = restockAlerts.includes(alertKey);

  function addToCart() {
    if (!product) return;
    if (needsSize && !size) {
      setSizeError(true);
      return;
    }
    dispatch({ type: 'cart/add', productId: product.id, size, quantity: Math.min(quantity, available) });
    setQuantity(1);
    setAdded(true);
    clearTimeout(addedTimer.current);
    addedTimer.current = setTimeout(() => setAdded(false), 2000);
  }

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <Stack.Screen options={{ title: product.name }} />
      <ScrollView
        testID="product-scroll"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={[styles.content, soldOut && bug('bar-covers-review') && { paddingBottom: 0 }]}>
        <Image
          testID="product-image"
          source={imageOf(product)}
          style={[styles.image, bug('image-stretched') && { aspectRatio: 1.5 }]}
          contentFit={bug('image-stretched') ? 'fill' : 'cover'}
          accessibilityLabel={product.name}
        />
        <View style={styles.body}>
          <View style={styles.titleRow}>
            <AppText testID="product-name" variant="title" accessibilityRole="header" style={styles.flex}>
              {product.name}
            </AppText>
            <Pressable
              testID="wishlist-toggle"
              accessibilityRole="button"
              accessibilityLabel={onWishlist ? t('wishlist.remove') : t('wishlist.add')}
              accessibilityState={{ selected: onWishlist }}
              onPress={() => dispatch({ type: 'wishlist/toggle', productId: product.id })}
              style={[styles.heart, bug('heart-slipped') && { marginTop: 12 }]}>
              <AppText variant="title" color={onWishlist ? colors.badge : colors.textMuted}>
                {onWishlist ? '♥' : '♡'}
              </AppText>
            </Pressable>
          </View>
          <AppText testID="product-price" variant="display">
            {money(product.priceUsd)}
          </AppText>
          {soldOut ? (
            <AppText testID="product-sold-out" variant="bodyStrong" color={colors.danger}>
              {t('product.outOfStock')}
            </AppText>
          ) : lowStock ? (
            <AppText testID="product-low-stock" variant="bodyStrong" color={bug('low-stock-wrong-color') ? colors.success : colors.warning}>
              {t('product.lowStock', { count: available })}
            </AppText>
          ) : null}
          <AppText muted>{t('product.freeShipping', { amount: money(FREE_SHIPPING_THRESHOLD_USD) })}</AppText>

          {needsSize ? (
            <View style={styles.section}>
              <AppText variant="bodyStrong">{t('product.size')}</AppText>
              <View style={[styles.sizes, bug('sizes-off-screen') && { flexWrap: 'nowrap' }]}>
                {product.sizes.map((s) => {
                  const sizeSoldOut = stockFor(product, s) === 0;
                  return (
                    <Chip
                      key={s}
                      testID={`size-${s}`}
                      label={s}
                      accessibilityLabel={sizeSoldOut ? t('product.sizeSoldOut', { size: s }) : s}
                      selected={size === s}
                      disabled={sizeSoldOut}
                      onPress={() => {
                        setSize(s);
                        setQuantity(1);
                        setSizeError(false);
                      }}
                    />
                  );
                })}
              </View>
              {sizeError ? (
                <AppText testID="size-error" variant="caption" color={colors.danger}>
                  {t('product.selectSize')}
                </AppText>
              ) : null}
            </View>
          ) : null}

          {!soldOut ? (
            <View style={styles.section}>
              <AppText variant="bodyStrong">{t('product.quantity')}</AppText>
              <Stepper
                testID="product-quantity"
                value={quantity}
                onChange={setQuantity}
                max={maxQuantity}
                decreaseLabel={t('cart.decrease', { name: product.name })}
                increaseLabel={t('cart.increase', { name: product.name })}
              />
            </View>
          ) : null}

          <View style={styles.section}>
            <AppText variant="bodyStrong">{t('product.description')}</AppText>
            <AppText testID="product-description" muted color={bug('description-faint') ? '#A9A9B2' : undefined}>
              {product.description}
            </AppText>
          </View>

          <Reviews productId={product.id} />
        </View>
      </ScrollView>

      <View
        testID="product-bar"
        style={[styles.bar, { backgroundColor: bug('dark-bar-light') ? palette.light.surface : colors.surface, borderTopColor: colors.border }]}>
        {added ? (
          <AppText testID="product-added" variant="bodyStrong" color={colors.success} style={styles.added}>
            ✓ {t('product.added')}
          </AppText>
        ) : null}
        {soldOut ? (
          <Button
            testID="notify-me"
            variant={alertOn ? 'secondary' : 'primary'}
            label={alertOn ? t('product.notifyOn') : t('product.notifyMe')}
            onPress={() => dispatch({ type: 'restock/toggle', key: alertKey })}
            style={styles.addButton}
          />
        ) : (
          <Button
            testID="add-to-cart"
            label={t('product.addToCart')}
            onPress={addToCart}
            disabled={available <= 0}
            style={styles.addButton}
          />
        )}
      </View>
    </View>
  );
}

function Reviews({ productId }: { productId: string }) {
  const t = useT();
  const colors = useColors();
  const formatDate = useFormatDate();
  const user = useCurrentUser();
  const reviews = useAppState().reviews.filter((r) => r.productId === productId);
  const average = reviews.length ? reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length : 0;

  return (
    <View testID="reviews" style={styles.section}>
      <AppText variant="bodyStrong" accessibilityRole="header">
        {t('reviews.title')}
      </AppText>
      <AppText testID="reviews-summary" muted>
        {reviews.length
          ? t('reviews.summary', { rating: average.toFixed(1), count: reviews.length })
          : t('reviews.none')}
      </AppText>
      {reviews.map((r) => (
        <Card key={r.id} style={styles.review}>
          <View
            testID={`review-${r.id}`}
            accessible
            accessibilityLabel={`${t('review.stars', { count: r.rating })}, ${r.title}, ${r.body}, ${r.author}`}>
            <AppText color={colors.warning}>
              {'★'.repeat(r.rating)}
              <AppText color={colors.border}>{'★'.repeat(5 - r.rating)}</AppText>
            </AppText>
            {r.title ? <AppText variant="bodyStrong">{r.title}</AppText> : null}
            <AppText>{r.body}</AppText>
            <AppText variant="caption" muted>
              {r.author} · {formatDate(r.date)}
            </AppText>
          </View>
        </Card>
      ))}
      <Button
        testID="write-review"
        variant="secondary"
        label={user ? t('reviews.write') : t('reviews.signIn')}
        onPress={() =>
          user ? router.push({ pathname: '/review/[id]', params: { id: productId } }) : router.push('/sign-in')
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  // Bottom padding keeps the last content above the sticky bar.
  content: { paddingBottom: BAR_HEIGHT + space.xl },
  image: { width: '100%', aspectRatio: 1 },
  body: { padding: space.lg, gap: space.sm },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  flex: { flex: 1 },
  heart: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  section: { marginTop: space.lg, gap: space.sm },
  sizes: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  review: { padding: space.md, gap: space.xs },
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    minHeight: BAR_HEIGHT,
    flexDirection: 'row',
    // With large text or long translations the button moves below the message.
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  added: { flexShrink: 1 },
  addButton: { flexGrow: 1, flexShrink: 1 },
});
