import { Ionicons } from '@expo/vector-icons';
import { Link } from 'expo-router';
import { useRef, useState } from 'react';
import { Text, View, type TextInputInstance } from 'react-native';
import { SocialButtons } from '@/components/SocialButtons';
import { Banner, Button, Screen, TextField } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { authErrorMessage, validateEmail } from '@/lib/validation';
import { radius, spacing, useColors } from '@/theme';

export default function LoginScreen() {
  const c = useColors();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const passwordRef = useRef<TextInputInstance>(null);

  async function onLogin() {
    const emailErr = validateEmail(email);
    if (emailErr) return setError(emailErr);
    if (!password) return setError('Enter your password.');
    setError(null);
    setLoading(true);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setLoading(false);
    if (error) setError(authErrorMessage(error));
    // On success the auth listener swaps to the watchlist automatically.
  }

  return (
    <Screen contentStyle={{ justifyContent: 'center' }}>
      <View style={{ alignItems: 'center', gap: spacing.md, marginBottom: spacing.lg }}>
        <View style={{ width: 64, height: 64, borderRadius: radius.lg, backgroundColor: c.primary, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="trending-up" size={34} color="#fff" />
        </View>
        <Text style={{ fontSize: 30, fontWeight: '800', color: c.text }}>StockWatch</Text>
        <Text style={{ fontSize: 15, color: c.textMuted, textAlign: 'center' }}>Your stocks, your targets, alerts when it matters.</Text>
      </View>

      {error && <Banner>{error}</Banner>}

      <TextField
        label="Email"
        value={email}
        onChangeText={setEmail}
        placeholder="you@example.com"
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
        returnKeyType="next"
        onSubmitEditing={() => passwordRef.current?.focus()}
      />
      <TextField
        ref={passwordRef}
        label="Password"
        value={password}
        onChangeText={setPassword}
        placeholder="Your password"
        secureTextEntry
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={onLogin}
      />

      <Link href="/forgot-password" style={{ color: c.primary, fontWeight: '600', alignSelf: 'flex-end' }}>
        Forgot password?
      </Link>

      <Button title="Log in" onPress={onLogin} loading={loading} />
      <SocialButtons onError={setError} />

      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: spacing.sm }}>
        <Text style={{ color: c.textMuted }}>New here?</Text>
        <Link href="/signup" style={{ color: c.primary, fontWeight: '600' }}>
          Create an account
        </Link>
      </View>
    </Screen>
  );
}
