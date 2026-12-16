import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type ViewStyle,
} from 'react-native';

import { bug } from '@/bugs';
import { useColors } from '@/state/prefs';
import { MIN_TOUCH, radius, space, type } from '@/theme/tokens';

type Variant = keyof typeof type;

export function AppText({
  variant = 'body',
  muted,
  color,
  style,
  ...rest
}: TextProps & { variant?: Variant; muted?: boolean; color?: string }) {
  const colors = useColors();
  return (
    <Text
      {...rest}
      style={[type[variant], { color: color ?? (muted ? colors.textMuted : colors.text) }, style]}
    />
  );
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled,
  loading,
  testID,
  accessibilityLabel,
  style,
}: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'ghost';
  disabled?: boolean;
  loading?: boolean;
  testID?: string;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const colors = useColors();
  const inactive = disabled || loading;
  const background =
    variant === 'primary' ? colors.primary : variant === 'secondary' ? colors.surfaceMuted : 'transparent';
  const labelColor = bug('button-label-faint') ? '#8FB0FF' : colors.onPrimary;
  const foreground = variant === 'primary' ? labelColor : colors.primary;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: background, opacity: inactive ? 0.5 : pressed ? 0.8 : 1 },
        style,
      ]}>
      {loading ? (
        <ActivityIndicator color={foreground} />
      ) : (
        <AppText variant="bodyStrong" color={foreground} numberOfLines={1}>
          {label}
        </AppText>
      )}
    </Pressable>
  );
}

export function TextField({
  label,
  error,
  testID,
  ...input
}: TextInputProps & { label: string; error?: string; testID: string }) {
  const colors = useColors();
  return (
    <View style={styles.field}>
      <AppText variant="caption" muted>
        {label}
      </AppText>
      <TextInput
        testID={testID}
        accessibilityLabel={label}
        placeholderTextColor={colors.textMuted}
        {...input}
        style={[
          styles.input,
          {
            color: colors.text,
            backgroundColor: colors.surface,
            borderColor: error ? colors.danger : colors.border,
          },
        ]}
      />
      {error ? (
        <AppText testID={`${testID}-error`} variant="caption" color={colors.danger}>
          {error}
        </AppText>
      ) : null}
    </View>
  );
}

export function Chip({
  label,
  selected,
  onPress,
  testID,
  disabled,
  accessibilityLabel,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  testID?: string;
  disabled?: boolean;
  accessibilityLabel?: string;
}) {
  const colors = useColors();
  const highlighted = selected && !bug('chip-selection-hidden');
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected, disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.chip,
        {
          backgroundColor: highlighted ? colors.primary : colors.surface,
          borderColor: highlighted ? colors.primary : colors.border,
          opacity: disabled ? 0.4 : 1,
        },
      ]}>
      <AppText
        variant="bodyStrong"
        color={highlighted ? colors.onPrimary : colors.text}
        numberOfLines={1}
        style={disabled ? { textDecorationLine: 'line-through' } : undefined}>
        {label}
      </AppText>
    </Pressable>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  testID,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  testID: string;
}) {
  const colors = useColors();
  return (
    <View
      testID={testID}
      accessibilityRole="radiogroup"
      style={[styles.segmented, { backgroundColor: colors.surfaceMuted }]}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            testID={`${testID}-${option.value}`}
            accessibilityRole="radio"
            accessibilityLabel={option.label}
            accessibilityState={{ checked: selected }}
            onPress={() => onChange(option.value)}
            style={[styles.segment, selected && { backgroundColor: colors.surface }]}>
            <AppText variant={selected ? 'bodyStrong' : 'body'} numberOfLines={1}>
              {option.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Stepper({
  value,
  onChange,
  min = 1,
  max = 10,
  testID,
  decreaseLabel,
  increaseLabel,
}: {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  testID: string;
  decreaseLabel: string;
  increaseLabel: string;
}) {
  const colors = useColors();
  return (
    <View style={[styles.stepper, { borderColor: colors.border }]}>
      <Pressable
        testID={`${testID}-decrease`}
        accessibilityRole="button"
        accessibilityLabel={decreaseLabel}
        onPress={() => onChange(value - 1)}
        disabled={value <= min}
        style={[
          styles.stepperButton,
          bug('tiny-decrease') && { width: 20, height: 20 },
          value <= min && { opacity: 0.4 },
        ]}>
        <AppText variant="title">−</AppText>
      </Pressable>
      <AppText testID={`${testID}-value`} variant="bodyStrong" style={styles.stepperValue}>
        {value}
      </AppText>
      <Pressable
        testID={`${testID}-increase`}
        accessibilityRole="button"
        accessibilityLabel={increaseLabel}
        onPress={() => onChange(value + 1)}
        disabled={value >= max}
        style={[styles.stepperButton, value >= max && { opacity: 0.4 }]}>
        <AppText variant="title">+</AppText>
      </Pressable>
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const colors = useColors();
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }, style]}>
      {children}
    </View>
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <AppText variant="caption" muted style={styles.sectionTitle} accessibilityRole="header">
      {typeof children === 'string' ? children.toUpperCase() : children}
    </AppText>
  );
}

export function ListRow({
  title,
  value,
  onPress,
  testID,
  last,
}: {
  title: string;
  value?: string;
  onPress?: () => void;
  testID?: string;
  last?: boolean;
}) {
  const colors = useColors();
  return (
    <Pressable
      testID={testID}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={value ? `${title}, ${value}` : title}
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [
        styles.row,
        !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
        pressed && { backgroundColor: colors.surfaceMuted },
      ]}>
      <AppText style={styles.rowTitle}>{title}</AppText>
      {value ? (
        <AppText muted numberOfLines={1} style={styles.rowValue}>
          {value}
        </AppText>
      ) : null}
      {onPress ? <AppText muted>›</AppText> : null}
    </Pressable>
  );
}

export function SwitchRow({
  title,
  value,
  onChange,
  testID,
  last,
}: {
  title: string;
  value: boolean;
  onChange: (value: boolean) => void;
  testID: string;
  last?: boolean;
}) {
  const colors = useColors();
  return (
    <View
      style={[
        styles.row,
        !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
      ]}>
      <AppText style={bug('switch-off-screen') ? undefined : styles.rowTitle}>{title}</AppText>
      <Switch testID={testID} accessibilityLabel={title} value={value} onValueChange={onChange} />
    </View>
  );
}

export function EmptyState({
  title,
  body,
  action,
  testID,
}: {
  title: string;
  body: string;
  action?: ReactNode;
  testID?: string;
}) {
  return (
    <View testID={testID} style={styles.empty}>
      <AppText variant="title" style={styles.center}>
        {title}
      </AppText>
      <AppText muted style={styles.center}>
        {body}
      </AppText>
      {action}
    </View>
  );
}

export function Loading({ label, testID }: { label: string; testID?: string }) {
  const colors = useColors();
  return (
    <View testID={testID} style={styles.empty} accessibilityLabel={label}>
      <ActivityIndicator color={colors.primary} />
    </View>
  );
}

export function Pill({ label, tone, testID }: { label: string; tone: 'info' | 'success' | 'warning'; testID?: string }) {
  const colors = useColors();
  const color = tone === 'success' ? colors.success : tone === 'warning' ? colors.warning : colors.primary;
  return (
    <View testID={testID} accessible accessibilityLabel={label} style={[styles.pill, { borderColor: color }]}>
      <AppText variant="caption" color={color} style={{ fontWeight: '600' }}>
        {label}
      </AppText>
    </View>
  );
}

/** An inline message, such as a payment error or a confirmation notice. */
export function Banner({
  message,
  tone,
  testID,
}: {
  message: string;
  tone: 'error' | 'success' | 'info';
  testID?: string;
}) {
  const colors = useColors();
  const color = tone === 'error' ? colors.danger : tone === 'success' ? colors.success : colors.primary;
  return (
    <View
      testID={testID}
      accessible
      accessibilityRole={tone === 'error' ? 'alert' : 'text'}
      accessibilityLabel={message}
      style={[styles.banner, { borderColor: color, backgroundColor: colors.surface }]}>
      <AppText color={color}>{message}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { borderWidth: 1, borderRadius: radius.md, padding: space.md },
  button: {
    minHeight: MIN_TOUCH + 4,
    borderRadius: radius.md,
    paddingHorizontal: space.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  field: { gap: space.xs },
  input: {
    minHeight: MIN_TOUCH,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    fontSize: 16,
  },
  chip: {
    minHeight: 36,
    paddingHorizontal: space.lg,
    borderRadius: radius.pill,
    borderWidth: 1,
    justifyContent: 'center',
  },
  segmented: { flexDirection: 'row', borderRadius: radius.md, padding: 3, gap: 3 },
  segment: {
    flex: 1,
    minHeight: 36,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.sm,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: radius.md,
    alignSelf: 'flex-start',
  },
  stepperButton: { width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  stepperValue: { minWidth: 28, textAlign: 'center' },
  card: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  sectionTitle: { marginTop: space.xl, marginBottom: space.sm, marginHorizontal: space.lg, letterSpacing: 0.5 },
  row: {
    minHeight: MIN_TOUCH + 8,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    gap: space.md,
  },
  rowTitle: { flex: 1 },
  rowValue: { maxWidth: '45%' },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xxl, gap: space.md },
  center: { textAlign: 'center' },
  pill: {
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: space.sm,
    paddingVertical: 2,
    alignSelf: 'flex-start',
  },
});
