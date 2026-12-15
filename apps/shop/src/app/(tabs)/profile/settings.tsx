import Constants from 'expo-constants';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Card, ListRow, SectionTitle, Segmented, SwitchRow } from '@/components/ui';
import { useColors, useT } from '@/state/prefs';
import { useAppState, useDispatch } from '@/state/store';
import type { Appearance, Currency, Prefs } from '@/state/types';
import { space } from '@/theme/tokens';

export default function SettingsScreen() {
  const t = useT();
  const colors = useColors();
  const dispatch = useDispatch();
  const { prefs } = useAppState();
  const setPrefs = (p: Partial<Prefs>) => dispatch({ type: 'prefs/set', prefs: p });

  return (
    <ScrollView
      testID="settings"
      contentInsetAdjustmentBehavior="automatic"
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.content}>
      <SectionTitle>{t('settings.language')}</SectionTitle>
      <View style={styles.group}>
        <Segmented<Prefs['language']>
          testID="settings-language"
          value={prefs.language}
          onChange={(language) => setPrefs({ language })}
          options={[
            { value: 'system', label: t('settings.system') },
            { value: 'en', label: 'English' },
            { value: 'de', label: 'Deutsch' },
            { value: 'pl', label: 'Polski' },
          ]}
        />
      </View>

      <SectionTitle>{t('settings.appearance')}</SectionTitle>
      <View style={styles.group}>
        <Segmented<Appearance>
          testID="settings-appearance"
          value={prefs.appearance}
          onChange={(appearance) => setPrefs({ appearance })}
          options={[
            { value: 'system', label: t('settings.system') },
            { value: 'light', label: t('settings.light') },
            { value: 'dark', label: t('settings.dark') },
          ]}
        />
      </View>

      <SectionTitle>{t('settings.currency')}</SectionTitle>
      <View style={styles.group}>
        <Segmented<Currency>
          testID="settings-currency"
          value={prefs.currency}
          onChange={(currency) => setPrefs({ currency })}
          options={[
            { value: 'USD', label: 'USD $' },
            { value: 'EUR', label: 'EUR €' },
            { value: 'PLN', label: 'PLN zł' },
          ]}
        />
      </View>

      <SectionTitle>{t('settings.notifications')}</SectionTitle>
      <Card style={styles.group}>
        <SwitchRow
          testID="settings-notify-orders"
          title={t('settings.notify.orders')}
          value={prefs.notifications.orders}
          onChange={(value) => dispatch({ type: 'prefs/notification', key: 'orders', value })}
        />
        <SwitchRow
          testID="settings-notify-promotions"
          title={t('settings.notify.promotions')}
          value={prefs.notifications.promotions}
          onChange={(value) => dispatch({ type: 'prefs/notification', key: 'promotions', value })}
        />
        <SwitchRow
          testID="settings-notify-restock"
          title={t('settings.notify.restock')}
          value={prefs.notifications.restock}
          onChange={(value) => dispatch({ type: 'prefs/notification', key: 'restock', value })}
          last
        />
      </Card>

      <SectionTitle>{t('settings.about')}</SectionTitle>
      <Card style={styles.group}>
        <ListRow
          testID="settings-version"
          title={t('settings.version')}
          value={Constants.expoConfig?.version ?? '—'}
          last
        />
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: space.xxl },
  group: { marginHorizontal: space.lg },
});
