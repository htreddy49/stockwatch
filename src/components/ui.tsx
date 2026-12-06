import { Ionicons } from '@expo/vector-icons';
import { forwardRef, useState, type ComponentProps, type ReactNode } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputInstance,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { radius, spacing, useColors } from '@/theme';

/** Scrollable page that keeps inputs above the keyboard. */
export function Screen({ children, contentStyle }: { children: ReactNode; contentStyle?: StyleProp<ViewStyle> }) {
  const c = useColors();
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.background }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[{ padding: spacing.xl, gap: spacing.lg, flexGrow: 1, width: '100%', maxWidth: 560, alignSelf: 'center' }, contentStyle]}
      >
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';

export function Button({
  title,
  onPress,
  variant = 'primary',
  loading,
  disabled,
  icon,
}: {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  loading?: boolean;
  disabled?: boolean;
  icon?: ComponentProps<typeof Ionicons>['name'];
}) {
  const c = useColors();
  const bg = { primary: c.primary, secondary: c.surfaceAlt, danger: c.downBg, ghost: 'transparent' }[variant];
  const fg = { primary: c.primaryText, secondary: c.text, danger: c.danger, ghost: c.primary }[variant];
  const inactive = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      onPress={onPress}
      disabled={inactive}
      style={({ pressed }) => [styles.button, { backgroundColor: bg, opacity: inactive ? 0.55 : pressed ? 0.8 : 1 }]}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          {icon && <Ionicons name={icon} size={18} color={fg} />}
          <Text style={[styles.buttonText, { color: fg }]}>{title}</Text>
        </View>
      )}
    </Pressable>
  );
}

export const TextField = forwardRef<TextInputInstance, TextInputProps & { label: string; hint?: string; error?: string | null; prefix?: string }>(
  function TextField({ label, hint, error, prefix, secureTextEntry, style, ...props }, ref) {
    const c = useColors();
    const [hidden, setHidden] = useState(true);
    const [focused, setFocused] = useState(false);
    return (
      <View style={{ gap: 6 }}>
        <Text style={[styles.label, { color: c.text }]}>{label}</Text>
        <View
          style={[
            styles.inputWrap,
            { backgroundColor: c.surface, borderColor: error ? c.danger : focused ? c.primary : c.border },
          ]}
        >
          {prefix && <Text style={[styles.prefix, { color: c.textMuted }]}>{prefix}</Text>}
          <TextInput
            {...props}
            ref={ref}
            placeholderTextColor={c.textMuted}
            style={[styles.input, { color: c.text }, style]}
            secureTextEntry={secureTextEntry && hidden}
            onFocus={(e) => {
              setFocused(true);
              props.onFocus?.(e);
            }}
            onBlur={(e) => {
              setFocused(false);
              props.onBlur?.(e);
            }}
          />
          {secureTextEntry && (
            <Pressable onPress={() => setHidden((h) => !h)} accessibilityLabel={hidden ? 'Show password' : 'Hide password'} hitSlop={10}>
              <Ionicons name={hidden ? 'eye-outline' : 'eye-off-outline'} size={20} color={c.textMuted} />
            </Pressable>
          )}
        </View>
        {error ? (
          <Text style={{ color: c.danger, fontSize: 13 }}>{error}</Text>
        ) : hint ? (
          <Text style={{ color: c.textMuted, fontSize: 13 }}>{hint}</Text>
        ) : null}
      </View>
    );
  },
);

export function Banner({ kind = 'error', children }: { kind?: 'error' | 'success' | 'info'; children: ReactNode }) {
  const c = useColors();
  const map = {
    error: { bg: c.downBg, fg: c.down, icon: 'alert-circle' as const },
    success: { bg: c.upBg, fg: c.up, icon: 'checkmark-circle' as const },
    info: { bg: c.surfaceAlt, fg: c.textMuted, icon: 'information-circle' as const },
  }[kind];
  return (
    <View accessibilityRole="alert" style={[styles.banner, { backgroundColor: map.bg }]}>
      <Ionicons name={map.icon} size={18} color={map.fg} />
      <Text style={{ color: map.fg, flex: 1, fontSize: 14, lineHeight: 20 }}>{children}</Text>
    </View>
  );
}

/** Two-option toggle, e.g. "Watching" / "I own it". */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  const c = useColors();
  return (
    <View style={[styles.segmented, { backgroundColor: c.surfaceAlt }]} accessibilityRole="tablist">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(o.value)}
            style={[styles.segment, active && { backgroundColor: c.surface, shadowOpacity: 0.08 }]}
          >
            <Text style={{ fontWeight: '600', color: active ? c.text : c.textMuted }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Heading({ title, subtitle }: { title: string; subtitle?: string }) {
  const c = useColors();
  return (
    <View style={{ gap: 6, marginBottom: spacing.sm }}>
      <Text style={{ fontSize: 28, fontWeight: '700', color: c.text }}>{title}</Text>
      {subtitle && <Text style={{ fontSize: 15, color: c.textMuted, lineHeight: 21 }}>{subtitle}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  button: { minHeight: 50, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.lg },
  buttonText: { fontSize: 16, fontWeight: '600' },
  label: { fontSize: 14, fontWeight: '600' },
  inputWrap: { flexDirection: 'row', alignItems: 'center', borderWidth: 1.5, borderRadius: radius.md, paddingHorizontal: spacing.md, minHeight: 50 },
  prefix: { fontSize: 16, marginRight: 4 },
  input: { flex: 1, fontSize: 16, paddingVertical: spacing.md, outlineStyle: 'none' } as never,
  banner: { flexDirection: 'row', gap: spacing.sm, padding: spacing.md, borderRadius: radius.md, alignItems: 'flex-start' },
  segmented: { flexDirection: 'row', borderRadius: radius.md, padding: 4 },
  segment: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    borderRadius: radius.sm,
    shadowColor: '#000',
    shadowOpacity: 0,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
  },
});
