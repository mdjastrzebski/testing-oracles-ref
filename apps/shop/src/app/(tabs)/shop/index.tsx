import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { bug } from '@/bugs';
import { AppText, Button, Chip, EmptyState, Loading } from '@/components/ui';
import { fetchProducts } from '@/data/api';
import { imageOf } from '@/data/product-images';
import { CATEGORIES, isSoldOut, type CategoryId, type Product } from '@/data/products';
import { useColors, useMoney, useT } from '@/state/prefs';
import { radius, space } from '@/theme/tokens';

export default function CatalogScreen() {
  const t = useT();
  const colors = useColors();
  const [category, setCategory] = useState<CategoryId | undefined>();
  const [search, setSearch] = useState('');
  const [products, setProducts] = useState<Product[] | null>(null);
  const request = useRef(0);

  useEffect(() => {
    const id = ++request.current;
    fetchProducts({ category, search }).then((result) => {
      if (id === request.current) setProducts(result);
    });
  }, [category, search]);

  const header = (
    <View style={styles.header}>
      <TextInput
        testID="catalog-search"
        accessibilityLabel={t('catalog.search')}
        placeholder={t('catalog.search')}
        placeholderTextColor={colors.textMuted}
        value={search}
        onChangeText={setSearch}
        autoCorrect={false}
        autoCapitalize="none"
        clearButtonMode="while-editing"
        returnKeyType="search"
        style={[styles.search, { backgroundColor: colors.surface, borderColor: colors.border, color: colors.text }]}
      />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chips}
        keyboardShouldPersistTaps="handled">
        <Chip
          testID="category-all"
          label={t('category.all')}
          selected={!category}
          onPress={() => setCategory(undefined)}
        />
        {CATEGORIES.map((c) => (
          <Chip
            key={c}
            testID={`category-${c}`}
            label={t(`category.${c}`)}
            selected={category === c}
            onPress={() => setCategory(c)}
          />
        ))}
      </ScrollView>
    </View>
  );

  if (products === null) {
    return (
      <View style={[styles.screen, { backgroundColor: colors.background }]}>
        {header}
        <Loading testID="catalog-loading" label={t('common.loading')} />
      </View>
    );
  }

  return (
    <FlatList
      testID="catalog-list"
      style={{ backgroundColor: colors.background }}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      data={products}
      keyExtractor={(p) => p.id}
      numColumns={2}
      columnWrapperStyle={styles.row}
      contentContainerStyle={styles.content}
      ListHeaderComponent={header}
      ListEmptyComponent={
        <EmptyState
          testID="catalog-empty"
          title={t('catalog.empty.title')}
          body={t('catalog.empty.body')}
          action={
            search ? (
              <Button
                testID="catalog-clear-search"
                variant="secondary"
                label={t('catalog.clearSearch')}
                onPress={() => setSearch('')}
              />
            ) : null
          }
        />
      }
      renderItem={({ item }) => <ProductCard product={item} />}
    />
  );
}

function ProductCard({ product }: { product: Product }) {
  const t = useT();
  const colors = useColors();
  const money = useMoney();
  const price = money(product.priceUsd);
  const soldOut = isSoldOut(product);
  const name = (
    <AppText testID={`product-card-${product.id}-name`} numberOfLines={2} style={styles.name}>
      {product.name}
    </AppText>
  );
  return (
    <Pressable
      testID={`product-card-${product.id}`}
      accessibilityRole="button"
      accessibilityLabel={soldOut ? `${product.name}, ${price}, ${t('product.outOfStock')}` : `${product.name}, ${price}`}
      onPress={() => router.push({ pathname: '/shop/product/[id]', params: { id: product.id } })}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.border, opacity: pressed ? 0.85 : 1 },
      ]}>
      <Image source={imageOf(product)} style={styles.image} contentFit="cover" />
      <View style={styles.cardBody}>
        <View testID={`product-card-${product.id}-name-box`} style={bug('card-name-clipped') && styles.bugNameClip}>
          {name}
        </View>
        <AppText
          testID={`product-card-${product.id}-price`}
          variant="price"
          numberOfLines={bug('card-price-truncated') ? 1 : undefined}
          style={[
            bug('card-price-overlap') && { marginTop: -18 },
            bug('card-price-truncated') && { maxWidth: 72 },
          ]}>
          {price}
        </AppText>
        {soldOut ? (
          <AppText testID={`product-card-${product.id}-sold-out`} variant="caption" color={colors.danger}>
            {t('product.outOfStock')}
          </AppText>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { gap: space.md, paddingTop: space.md, paddingBottom: space.md },
  search: {
    marginHorizontal: space.lg,
    minHeight: 44,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    fontSize: 16,
  },
  chips: { gap: space.sm, paddingHorizontal: space.lg },
  content: { paddingBottom: space.xxl },
  row: { gap: space.md, paddingHorizontal: space.lg, marginBottom: space.md },
  card: { flex: 1, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  image: { width: '100%', aspectRatio: 1 },
  cardBody: { padding: space.md, gap: space.xs },
  name: { minHeight: 40 },
  bugNameClip: { height: 30, overflow: 'hidden' },
});
