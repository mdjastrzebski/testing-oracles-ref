import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';

import { AppText, Button, Card, Chip, SectionTitle, TextField } from '@/components/ui';
import { getProduct, submitOrder } from '@/data/api';
import { useColors, useMoney, useT } from '@/state/prefs';
import { cartTotals } from '@/state/pricing';
import { useAppState, useDispatch } from '@/state/store';
import type { Order } from '@/state/types';
import { cardNumber, cvc, expiry, required, validate, type Errors } from '@/state/validation';
import { space } from '@/theme/tokens';

type Field = 'name' | 'street' | 'city' | 'postalCode' | 'card' | 'expiry' | 'cvc';

const NEW_ADDRESS = 'new';

export default function CheckoutScreen() {
  const t = useT();
  const colors = useColors();
  const money = useMoney();
  const dispatch = useDispatch();
  const { cart, profile, addresses } = useAppState();
  const totals = cartTotals(cart);

  const defaultAddress = addresses.find((a) => a.isDefault) ?? addresses[0];
  const [addressId, setAddressId] = useState(defaultAddress?.id ?? NEW_ADDRESS);
  const [values, setValues] = useState<Record<Field, string>>({
    name: profile.name,
    street: '',
    city: '',
    postalCode: '',
    card: '',
    expiry: '',
    cvc: '',
  });
  const [errors, setErrors] = useState<Errors<Field>>({});
  const [placing, setPlacing] = useState(false);

  const usingNewAddress = addressId === NEW_ADDRESS;

  function set(field: Field) {
    return (text: string) => {
      setValues((v) => ({ ...v, [field]: text }));
      if (errors[field]) setErrors((e) => ({ ...e, [field]: undefined }));
    };
  }

  function error(field: Field) {
    const key = errors[field];
    return key ? t(key) : undefined;
  }

  async function placeOrder() {
    const found = validate(values, {
      name: required,
      card: cardNumber,
      expiry,
      cvc,
      ...(usingNewAddress ? { street: required, city: required, postalCode: required } : {}),
    });
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setPlacing(true);
    const number = await submitOrder();
    const saved = addresses.find((a) => a.id === addressId);
    const order: Order = {
      number,
      placedAt: new Date().toISOString(),
      status: 'processing',
      lines: cart.map((line) => {
        const product = getProduct(line.productId)!;
        return {
          productId: line.productId,
          name: product.name,
          size: line.size,
          quantity: line.quantity,
          unitPriceUsd: product.priceUsd,
        };
      }),
      address: {
        name: values.name.trim(),
        street: saved && !usingNewAddress ? saved.street : values.street.trim(),
        city: saved && !usingNewAddress ? saved.city : values.city.trim(),
        postalCode: saved && !usingNewAddress ? saved.postalCode : values.postalCode.trim(),
      },
      ...totals,
    };
    dispatch({ type: 'orders/add', order });
    dispatch({ type: 'cart/clear' });
    router.replace({ pathname: '/cart/confirmation', params: { number } });
  }

  const hasErrors = Object.values(errors).some(Boolean);

  return (
    <KeyboardAvoidingView
      style={[styles.screen, { backgroundColor: colors.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 100 : 0}>
      <ScrollView testID="checkout-scroll"
      contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <SectionTitle>{t('checkout.contact')}</SectionTitle>
        <Card style={styles.card}>
          <TextField
            testID="checkout-name"
            label={t('checkout.name')}
            value={values.name}
            onChangeText={set('name')}
            error={error('name')}
            textContentType="name"
          />
        </Card>

        <SectionTitle>{t('checkout.address')}</SectionTitle>
        <Card style={styles.card}>
          <View style={styles.addressChips}>
            {addresses.map((a) => (
              <Chip
                key={a.id}
                testID={`checkout-address-${a.id}`}
                label={a.label}
                selected={addressId === a.id}
                onPress={() => setAddressId(a.id)}
              />
            ))}
            <Chip
              testID="checkout-address-new"
              label={t('checkout.newAddress')}
              selected={usingNewAddress}
              onPress={() => setAddressId(NEW_ADDRESS)}
            />
          </View>
          {usingNewAddress ? (
            <>
              <TextField
                testID="checkout-street"
                label={t('checkout.street')}
                value={values.street}
                onChangeText={set('street')}
                error={error('street')}
                textContentType="streetAddressLine1"
              />
              <TextField
                testID="checkout-city"
                label={t('checkout.city')}
                value={values.city}
                onChangeText={set('city')}
                error={error('city')}
                textContentType="addressCity"
              />
              <TextField
                testID="checkout-postal-code"
                label={t('checkout.postalCode')}
                value={values.postalCode}
                onChangeText={set('postalCode')}
                error={error('postalCode')}
                textContentType="postalCode"
              />
            </>
          ) : (
            <SelectedAddress id={addressId} />
          )}
        </Card>

        <SectionTitle>{t('checkout.payment')}</SectionTitle>
        <Card style={styles.card}>
          <TextField
            testID="checkout-card"
            label={t('checkout.cardNumber')}
            value={values.card}
            onChangeText={set('card')}
            error={error('card')}
            keyboardType="number-pad"
            maxLength={19}
          />
          <View style={styles.inline}>
            <View style={styles.flex}>
              <TextField
                testID="checkout-expiry"
                label={t('checkout.expiry')}
                value={values.expiry}
                onChangeText={set('expiry')}
                error={error('expiry')}
                keyboardType="numbers-and-punctuation"
                maxLength={5}
              />
            </View>
            <View style={styles.flex}>
              <TextField
                testID="checkout-cvc"
                label={t('checkout.cvc')}
                value={values.cvc}
                onChangeText={set('cvc')}
                error={error('cvc')}
                keyboardType="number-pad"
                maxLength={3}
                secureTextEntry
              />
            </View>
          </View>
        </Card>

        {hasErrors ? (
          <AppText testID="checkout-error-summary" color={colors.danger} style={styles.summary}>
            {t('checkout.error.summary')}
          </AppText>
        ) : null}

        <Button
          testID="checkout-place-order"
          label={placing ? t('checkout.placing') : t('checkout.placeOrder', { total: money(totals.totalUsd) })}
          loading={placing}
          onPress={placeOrder}
          style={styles.place}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function SelectedAddress({ id }: { id: string }) {
  const { addresses } = useAppState();
  const address = addresses.find((a) => a.id === id);
  if (!address) return null;
  return (
    <View testID="checkout-selected-address">
      <AppText variant="bodyStrong">{address.name}</AppText>
      <AppText muted>{address.street}</AppText>
      <AppText muted>
        {address.postalCode} {address.city}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingBottom: space.xxl },
  card: { marginHorizontal: space.lg, padding: space.lg, gap: space.md },
  addressChips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  inline: { flexDirection: 'row', gap: space.md },
  flex: { flex: 1 },
  summary: { marginHorizontal: space.lg, marginTop: space.lg },
  place: { marginHorizontal: space.lg, marginTop: space.xl },
});
