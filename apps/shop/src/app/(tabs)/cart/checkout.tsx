import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';

import { AppText, Banner, Button, Card, Chip, SectionTitle, TextField } from '@/components/ui';
import { getProduct, submitOrder, type PaymentError } from '@/data/api';
import { useColors, useMoney, useT } from '@/state/prefs';
import { cartTotals } from '@/state/pricing';
import { useAppState, useCurrentUser, useDispatch, useMyAddresses } from '@/state/store';
import type { Order } from '@/state/types';
import { cardNumber, cvc, email, expiry, required, validate, type Errors } from '@/state/validation';
import { space } from '@/theme/tokens';

type Field = 'name' | 'email' | 'street' | 'city' | 'postalCode' | 'card' | 'expiry' | 'cvc';

const NEW_ADDRESS = 'new';

export default function CheckoutScreen() {
  const t = useT();
  const colors = useColors();
  const money = useMoney();
  const dispatch = useDispatch();
  const { cart, orders, promoCode } = useAppState();
  const user = useCurrentUser();
  const addresses = useMyAddresses();
  const totals = cartTotals(cart, promoCode);

  const defaultAddress = addresses.find((a) => a.isDefault) ?? addresses[0];
  const [chosenAddress, setChosenAddress] = useState<string | undefined>();
  // Until the user picks one, follow the default address of whoever is
  // signed in, so signing in from this screen fills it in.
  const addressId = chosenAddress ?? defaultAddress?.id ?? NEW_ADDRESS;
  const [values, setValues] = useState<Record<Field, string>>({
    name: '',
    email: '',
    street: '',
    city: '',
    postalCode: '',
    card: '',
    expiry: '',
    cvc: '',
  });
  const [errors, setErrors] = useState<Errors<Field>>({});
  const [paymentError, setPaymentError] = useState<PaymentError | undefined>();
  const [placing, setPlacing] = useState(false);

  const usingNewAddress = addressId === NEW_ADDRESS;
  const name = values.name || user?.name || '';

  function set(field: Field) {
    return (text: string) => {
      setValues((v) => ({ ...v, [field]: text }));
      if (errors[field]) setErrors((e) => ({ ...e, [field]: undefined }));
      if (field === 'card') setPaymentError(undefined);
    };
  }

  function error(field: Field) {
    const key = errors[field];
    return key ? t(key) : undefined;
  }

  async function placeOrder() {
    const found = validate(
      { ...values, name },
      {
        name: required,
        card: cardNumber,
        expiry,
        cvc,
        ...(user ? {} : { email }),
        ...(usingNewAddress ? { street: required, city: required, postalCode: required } : {}),
      },
    );
    setErrors(found);
    setPaymentError(undefined);
    if (Object.keys(found).length > 0) return;

    setPlacing(true);
    const result = await submitOrder(
      orders.map((o) => o.number),
      values.card,
    );
    // On success the button keeps its spinner until the confirmation replaces
    // this screen: the cart is emptied first, so its label would show $0.00.
    if (!result.ok) {
      setPlacing(false);
      setPaymentError(result.error);
      return;
    }

    const saved = usingNewAddress ? undefined : addresses.find((a) => a.id === addressId);
    const order: Order = {
      number: result.number,
      userId: user?.id ?? null,
      email: user?.email ?? values.email.trim(),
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
        name: name.trim(),
        street: saved?.street ?? values.street.trim(),
        city: saved?.city ?? values.city.trim(),
        postalCode: saved?.postalCode ?? values.postalCode.trim(),
      },
      promoCode: promoCode ?? undefined,
      ...totals,
    };
    dispatch({ type: 'orders/add', order });
    dispatch({ type: 'cart/clear' });
    router.replace({ pathname: '/cart/confirmation', params: { number: result.number } });
  }

  const hasErrors = Object.values(errors).some(Boolean);

  return (
    <KeyboardAvoidingView
      style={[styles.screen, { backgroundColor: colors.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        testID="checkout-scroll"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled">
        <SectionTitle>{t('checkout.contact')}</SectionTitle>
        <Card style={styles.card}>
          {user ? null : (
            <View style={styles.guest}>
              <AppText testID="checkout-guest" muted>
                {t('checkout.guest')}
              </AppText>
              <Button
                testID="checkout-sign-in"
                variant="secondary"
                label={t('checkout.signInPrompt')}
                onPress={() => router.push('/sign-in')}
              />
            </View>
          )}
          <TextField
            testID="checkout-name"
            label={t('checkout.name')}
            value={name}
            onChangeText={set('name')}
            error={error('name')}
            textContentType="name"
          />
          {user ? null : (
            <TextField
              testID="checkout-email"
              label={t('checkout.email')}
              value={values.email}
              onChangeText={set('email')}
              error={error('email')}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              textContentType="emailAddress"
            />
          )}
        </Card>

        <SectionTitle>{t('checkout.address')}</SectionTitle>
        <Card style={styles.card}>
          {addresses.length > 0 ? (
            <View style={styles.addressChips}>
              {addresses.map((a) => (
                <Chip
                  key={a.id}
                  testID={`checkout-address-${a.id}`}
                  label={a.label}
                  selected={addressId === a.id}
                  onPress={() => setChosenAddress(a.id)}
                />
              ))}
              <Chip
                testID="checkout-address-new"
                label={t('checkout.newAddress')}
                selected={usingNewAddress}
                onPress={() => setChosenAddress(NEW_ADDRESS)}
              />
            </View>
          ) : null}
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

        <View style={styles.messages}>
          {paymentError ? <Banner testID="checkout-payment-error" tone="error" message={t(paymentError)} /> : null}
          {hasErrors ? (
            <AppText testID="checkout-error-summary" color={colors.danger}>
              {t('checkout.error.summary')}
            </AppText>
          ) : null}
        </View>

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
  const addresses = useMyAddresses();
  const address = addresses.find((a) => a.id === id);
  if (!address) return null;
  return (
    <View
      testID="checkout-selected-address"
      accessible
      accessibilityLabel={`${address.name}, ${address.street}, ${address.postalCode} ${address.city}`}>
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
  guest: { gap: space.sm },
  addressChips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  inline: { flexDirection: 'row', gap: space.md },
  flex: { flex: 1 },
  messages: { marginHorizontal: space.lg, marginTop: space.lg, gap: space.sm },
  place: { marginHorizontal: space.lg, marginTop: space.lg },
});
