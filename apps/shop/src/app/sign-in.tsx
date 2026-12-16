import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet } from 'react-native';

import { Banner, Button, Card, TextField } from '@/components/ui';
import { signIn } from '@/data/api';
import { useColors, useT } from '@/state/prefs';
import { useAppState, useDispatch } from '@/state/store';
import { email, required, validate, type Errors } from '@/state/validation';
import { space } from '@/theme/tokens';

type Field = 'email' | 'password';

export default function SignInScreen() {
  const t = useT();
  const colors = useColors();
  const dispatch = useDispatch();
  const { users } = useAppState();
  const [values, setValues] = useState<Record<Field, string>>({ email: '', password: '' });
  const [errors, setErrors] = useState<Errors<Field>>({});
  const [authError, setAuthError] = useState(false);
  const [busy, setBusy] = useState(false);

  const set = (field: Field) => (text: string) => {
    setValues((v) => ({ ...v, [field]: text }));
    setErrors((e) => ({ ...e, [field]: undefined }));
    setAuthError(false);
  };
  const error = (field: Field) => (errors[field] ? t(errors[field]) : undefined);

  async function submit() {
    const found = validate(values, { email, password: required });
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setBusy(true);
    const result = await signIn(users, values.email, values.password);
    setBusy(false);
    if (typeof result === 'string') {
      setAuthError(true);
      return;
    }
    dispatch({ type: 'auth/signIn', userId: result.id });
    router.back();
  }

  return (
    <KeyboardAvoidingView
      style={[styles.screen, { backgroundColor: colors.background }]}
      behavior="padding">
      <ScrollView
        testID="sign-in"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled">
        {authError ? <Banner testID="sign-in-error" tone="error" message={t('auth.error.invalid')} /> : null}
        <Card style={styles.card}>
          <TextField
            testID="sign-in-email"
            label={t('auth.email')}
            value={values.email}
            onChangeText={set('email')}
            error={error('email')}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            textContentType="username"
          />
          <TextField
            testID="sign-in-password"
            label={t('auth.password')}
            value={values.password}
            onChangeText={set('password')}
            error={error('password')}
            secureTextEntry
            textContentType="password"
          />
        </Card>
        <Button testID="sign-in-submit" label={t('auth.signIn')} loading={busy} onPress={submit} />
        <Button
          testID="sign-in-create-account"
          variant="ghost"
          label={t('auth.noAccount')}
          onPress={() => router.replace('/sign-up')}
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
