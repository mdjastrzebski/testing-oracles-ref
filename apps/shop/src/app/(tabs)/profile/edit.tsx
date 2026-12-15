import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet } from 'react-native';

import { Button, Card, TextField } from '@/components/ui';
import { useColors, useT } from '@/state/prefs';
import { useCurrentUser, useDispatch } from '@/state/store';
import type { Profile } from '@/state/types';
import { email, required, validate, type Errors } from '@/state/validation';
import { space } from '@/theme/tokens';

export default function EditProfileScreen() {
  const t = useT();
  const colors = useColors();
  const dispatch = useDispatch();
  const user = useCurrentUser();
  const [values, setValues] = useState<Profile>({
    name: user?.name ?? '',
    email: user?.email ?? '',
    phone: user?.phone ?? '',
  });
  const [errors, setErrors] = useState<Errors<keyof Profile>>({});

  function set(field: keyof Profile) {
    return (text: string) => {
      setValues((v) => ({ ...v, [field]: text }));
      if (errors[field]) setErrors((e) => ({ ...e, [field]: undefined }));
    };
  }

  function save() {
    const found = validate(values, { name: required, email });
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    dispatch({
      type: 'profile/set',
      profile: { name: values.name.trim(), email: values.email.trim(), phone: values.phone.trim() },
    });
    router.back();
  }

  const error = (field: keyof Profile) => (errors[field] ? t(errors[field]) : undefined);

  return (
    <KeyboardAvoidingView
      style={[styles.screen, { backgroundColor: colors.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 100 : 0}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled">
        <Card style={styles.card}>
          <TextField
            testID="edit-profile-name"
            label={t('editProfile.name')}
            value={values.name}
            onChangeText={set('name')}
            error={error('name')}
            textContentType="name"
          />
          <TextField
            testID="edit-profile-email"
            label={t('editProfile.email')}
            value={values.email}
            onChangeText={set('email')}
            error={error('email')}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            textContentType="emailAddress"
          />
          <TextField
            testID="edit-profile-phone"
            label={t('editProfile.phone')}
            value={values.phone}
            onChangeText={set('phone')}
            keyboardType="phone-pad"
            textContentType="telephoneNumber"
          />
        </Card>
        <Button testID="edit-profile-save" label={t('common.save')} onPress={save} style={styles.save} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingVertical: space.lg },
  card: { marginHorizontal: space.lg, padding: space.lg, gap: space.md },
  save: { marginHorizontal: space.lg, marginTop: space.xl },
});
