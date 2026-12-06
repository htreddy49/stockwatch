import { Ionicons } from '@expo/vector-icons';
import * as AppleAuthentication from 'expo-apple-authentication';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, useColorScheme, View } from 'react-native';
import {
  canUseNativeApple,
  enabledProviders,
  signInWithAppleNative,
  signInWithBrowser,
  type Provider,
} from '@/lib/socialAuth';
import { radius, spacing, useColors } from '@/theme';

/** "Continue with Apple / Google" plus an "or" divider. Renders nothing until a provider is enabled. */
export function SocialButtons({ onError }: { onError: (message: string | null) => void }) {
  const c = useColors();
  const scheme = useColorScheme();
  const [providers, setProviders] = useState<Record<Provider, boolean> | null>(null);
  const [nativeApple, setNativeApple] = useState(false);
  const [busy, setBusy] = useState<Provider | null>(null);

  useEffect(() => {
    let alive = true;
    Promise.all([enabledProviders(), canUseNativeApple()]).then(([p, native]) => {
      if (!alive) return;
      setProviders(p);
      setNativeApple(native);
    });
    return () => {
      alive = false;
    };
  }, []);

  if (!providers || (!providers.google && !providers.apple)) return null;

  async function run(provider: Provider) {
    onError(null);
    setBusy(provider);
    try {
      if (provider === 'apple' && nativeApple) await signInWithAppleNative();
      else await signInWithBrowser(provider);
      // On success the auth listener opens the watchlist.
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <View style={{ gap: spacing.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginVertical: spacing.xs }}>
        <View style={{ flex: 1, height: 1, backgroundColor: c.border }} />
        <Text style={{ color: c.textMuted }}>or</Text>
        <View style={{ flex: 1, height: 1, backgroundColor: c.border }} />
      </View>

      {providers.apple &&
        (nativeApple ? (
          // Apple requires its own button on iOS.
          <AppleAuthentication.AppleAuthenticationButton
            buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
            buttonStyle={
              scheme === 'dark' ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK
            }
            cornerRadius={radius.md}
            style={{ height: 50, width: '100%' }}
            onPress={() => run('apple')}
          />
        ) : (
          <ProviderButton
            label="Continue with Apple"
            icon="logo-apple"
            dark
            loading={busy === 'apple'}
            disabled={busy !== null}
            onPress={() => run('apple')}
          />
        ))}

      {providers.google && (
        <ProviderButton
          label="Continue with Google"
          icon="logo-google"
          loading={busy === 'google'}
          disabled={busy !== null}
          onPress={() => run('google')}
        />
      )}
    </View>
  );
}

function ProviderButton({
  label,
  icon,
  dark,
  loading,
  disabled,
  onPress,
}: {
  label: string;
  icon: 'logo-apple' | 'logo-google';
  dark?: boolean;
  loading: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const c = useColors();
  const scheme = useColorScheme();
  // Apple's guidelines: black button on light backgrounds, white on dark.
  const inverted = dark && scheme === 'dark';
  const bg = dark ? (inverted ? '#FFFFFF' : '#000000') : c.surface;
  const fg = dark ? (inverted ? '#000000' : '#FFFFFF') : c.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, busy: loading }}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => ({
        minHeight: 50,
        borderRadius: radius.md,
        borderWidth: dark ? 0 : 1.5,
        borderColor: c.border,
        backgroundColor: bg,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: spacing.sm,
        opacity: disabled && !loading ? 0.55 : pressed ? 0.8 : 1,
      })}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <>
          <Ionicons name={icon} size={20} color={fg} />
          <Text style={{ color: fg, fontSize: 16, fontWeight: '600' }}>{label}</Text>
        </>
      )}
    </Pressable>
  );
}
