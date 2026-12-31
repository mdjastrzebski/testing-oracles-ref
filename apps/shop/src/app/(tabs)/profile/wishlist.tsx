import { Image } from 'expo-image';
import { router } from 'expo-router';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';

import { AppText, EmptyState } from '@/components/ui';
import { getProduct } from '@/data/api';
import { imageOf } from '@/data/product-images';
import { isSoldOut } from '@/data/products';
import { useColors, useMoney, useT } from '@/state/prefs';
import { useAppState, useDispatch } from '@/state/store';
import { MIN_TOUCH, radius, space } from '@/theme/tokens';

export default function WishlistScreen() {
  const t = useT();
  const colors = useColors();
  const { wishlist } = useAppState();

  return (
    <FlatList
      testID="wishlist"
      contentInsetAdjustmentBehavior="automatic"
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={[styles.content, wishlist.length === 0 && styles.grow]}
      data={wishlist}
      keyExtractor={(id) => id}
      ListEmptyComponent={
        <EmptyState testID="wishlist-empty" title={t('wishlist.empty.title')} body={t('wishlist.empty.body')} />
      }
      renderItem={({ item }) => <WishlistRow productId={item} />}
    />
  );
}

function WishlistRow({ productId }: { productId: string }) {
  const t = useT();
  const colors = useColors();
  const money = useMoney();
  const dispatch = useDispatch();
  const product = getProduct(productId);
  if (!product) return null;
  const soldOut = isSoldOut(product);

  return (
    <View style={[styles.row, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Pressable
        testID={`wishlist-item-${product.id}`}
        accessibilityRole="button"
        accessibilityLabel={`${product.name}, ${money(product.priceUsd)}${soldOut ? `, ${t('product.outOfStock')}` : ''}`}
        onPress={() => router.navigate({ pathname: '/shop/product/[id]', params: { id: product.id } })}
        style={styles.item}>
        <Image source={imageOf(product)} style={styles.thumb} />
        <View style={styles.flex}>
          <AppText variant="bodyStrong" numberOfLines={2}>
            {product.name}
          </AppText>
          <AppText>{money(product.priceUsd)}</AppText>
          {soldOut ? (
            <AppText variant="caption" color={colors.danger}>
              {t('product.outOfStock')}
            </AppText>
          ) : null}
        </View>
      </Pressable>
      <Pressable
        testID={`wishlist-remove-${product.id}`}
        accessibilityRole="button"
        accessibilityLabel={`${t('wishlist.remove')}: ${product.name}`}
        onPress={() => dispatch({ type: 'wishlist/toggle', productId: product.id })}
        style={styles.remove}>
        <AppText variant="title" color={colors.badge}>
          ♥
        </AppText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.lg, gap: space.md },
  grow: { flexGrow: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    paddingRight: space.sm,
  },
  item: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md },
  thumb: { width: 56, height: 56, borderRadius: radius.md },
  flex: { flex: 1, gap: space.xs },
  remove: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
});
