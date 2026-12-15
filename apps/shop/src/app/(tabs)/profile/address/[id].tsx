import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet } from 'react-native';

import { Button, Card, SwitchRow, TextField } from '@/components/ui';
import { useColors, useT } from '@/state/prefs';
import { useAppState, useCurrentUser, useDispatch, useMyAddresses } from '@/state/store';
import { required, validate, type Errors } from '@/state/validation';
import { space } from '@/theme/tokens';

type Field = 'label' | 'name' | 'street' | 'city' | 'postalCode';

export default function AddressFormScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useT();
  const colors = useColors();
  const dispatch = useDispatch();
  const user = useCurrentUser();
  const addresses = useMyAddresses();
  const allAddresses = useAppState().addresses;
  const existing = addresses.find((a) => a.id === id);
  const isNew = !existing;

  const [values, setValues] = useState<Record<Field, string>>({
    label: existing?.label ?? '',
    name: existing?.name ?? user?.name ?? '',
    street: existing?.street ?? '',
    city: existing?.city ?? '',
    postalCode: existing?.postalCode ?? '',
  });
  const [isDefault, setIsDefault] = useState(existing?.isDefault ?? addresses.length === 0);
  const [errors, setErrors] = useState<Errors<Field>>({});

  function set(field: Field) {
    return (text: string) => {
      setValues((v) => ({ ...v, [field]: text }));
      if (errors[field]) setErrors((e) => ({ ...e, [field]: undefined }));
    };
  }
  const error = (field: Field) => (errors[field] ? t(errors[field]) : undefined);

  function save() {
    const found = validate(values, {
      label: required,
      name: required,
      street: required,
      city: required,
      postalCode: required,
    });
    setErrors(found);
    if (Object.keys(found).length > 0 || !user) return;
    dispatch({
      type: 'addresses/upsert',
      address: {
        id: existing?.id ?? `a${100 + allAddresses.length}`,
        userId: user.id,
        label: values.label.trim(),
        name: values.name.trim(),
        street: values.street.trim(),
        city: values.city.trim(),
        postalCode: values.postalCode.trim(),
        isDefault,
      },
    });
    router.back();
  }

  return (
    <KeyboardAvoidingView
      style={[styles.screen, { backgroundColor: colors.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 100 : 0}>
      <Stack.Screen options={{ title: isNew ? t('address.newTitle') : t('address.editTitle') }} />
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled">
        <Card style={styles.card}>
          <TextField testID="address-label" label={t('address.label')} value={values.label} onChangeText={set('label')} error={error('label')} />
          <TextField testID="address-name" label={t('checkout.name')} value={values.name} onChangeText={set('name')} error={error('name')} />
          <TextField testID="address-street" label={t('checkout.street')} value={values.street} onChangeText={set('street')} error={error('street')} />
          <TextField testID="address-city" label={t('checkout.city')} value={values.city} onChangeText={set('city')} error={error('city')} />
          <TextField testID="address-postal-code" label={t('checkout.postalCode')} value={values.postalCode} onChangeText={set('postalCode')} error={error('postalCode')} />
        </Card>
        <Card style={[styles.card, styles.switchCard]}>
          <SwitchRow testID="address-default" title={t('addresses.makeDefault')} value={isDefault} onChange={setIsDefault} last />
        </Card>
        <Button testID="address-save" label={t('common.save')} onPress={save} style={styles.action} />
        {!isNew ? (
          <Button
            testID="address-delete"
            variant="ghost"
            label={t('address.delete')}
            onPress={() => {
              dispatch({ type: 'addresses/remove', id: existing.id });
              router.back();
            }}
            style={styles.action}
          />
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingVertical: space.lg, paddingBottom: space.xxl },
  card: { marginHorizontal: space.lg, padding: space.lg, gap: space.md },
  switchCard: { marginTop: space.lg, padding: 0 },
  action: { marginHorizontal: space.lg, marginTop: space.md },
});
