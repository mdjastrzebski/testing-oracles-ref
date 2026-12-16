import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet } from 'react-native';

import { Banner, Button, Card, TextField } from '@/components/ui';
import { signUp } from '@/data/api';
import { useColors, useT } from '@/state/prefs';
import { useAppState, useDispatch } from '@/state/store';
import { email, password, required, validate, type Errors } from '@/state/validation';
import { space } from '@/theme/tokens';

type Field = 'name' | 'email' | 'password';

export default function SignUpScreen() {
  const t = useT();
  const colors = useColors();
  const dispatch = useDispatch();
  const { users } = useAppState();
  const [values, setValues] = useState<Record<Field, string>>({ name: '', email: '', password: '' });
  const [errors, setErrors] = useState<Errors<Field>>({});
  const [taken, setTaken] = useState(false);
  const [busy, setBusy] = useState(false);

  const set = (field: Field) => (text: string) => {
    setValues((v) => ({ ...v, [field]: text }));
    setErrors((e) => ({ ...e, [field]: undefined }));
    setTaken(false);
  };
  const error = (field: Field) => (errors[field] ? t(errors[field]) : undefined);

  async function submit() {
    const found = validate(values, { name: required, email, password });
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setBusy(true);
    const result = await signUp(users, values);
    setBusy(false);
    if (typeof result === 'string') {
      setTaken(true);
      return;
    }
    dispatch({ type: 'users/add', user: result });
    router.back();
  }

  return (
    <KeyboardAvoidingView
      style={[styles.screen, { backgroundColor: colors.background }]}
      behavior="padding">
      <ScrollView
        testID="sign-up"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled">
        {taken ? <Banner testID="sign-up-error" tone="error" message={t('auth.error.emailTaken')} /> : null}
        <Card style={styles.card}>
          <TextField
            testID="sign-up-name"
            label={t('auth.name')}
            value={values.name}
            onChangeText={set('name')}
            error={error('name')}
            textContentType="name"
          />
          <TextField
            testID="sign-up-email"
            label={t('auth.email')}
            value={values.email}
            onChangeText={set('email')}
            error={error('email')}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            textContentType="emailAddress"
          />
          <TextField
            testID="sign-up-password"
            label={t('auth.password')}
            value={values.password}
            onChangeText={set('password')}
            error={error('password')}
            secureTextEntry
            textContentType="newPassword"
          />
        </Card>
        <Button testID="sign-up-submit" label={t('auth.signUp')} loading={busy} onPress={submit} />
        <Button
          testID="sign-up-sign-in"
          variant="ghost"
          label={t('auth.haveAccount')}
          onPress={() => router.replace('/sign-in')}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: space.lg, gap: space.lg },
  card: { padding: space.lg, gap: space.md },
});
