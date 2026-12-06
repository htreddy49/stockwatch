import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { type TextInputInstance } from 'react-native';
import { SocialButtons } from '@/components/SocialButtons';
import { Banner, Button, Heading, Screen, TextField } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { authErrorMessage, validateEmail, validatePassword } from '@/lib/validation';

export default function SignupScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<{ email?: string | null; password?: string | null; confirm?: string | null }>({});
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const pwRef = useRef<TextInputInstance>(null);
  const confirmRef = useRef<TextInputInstance>(null);

  async function onSignup() {
    const next = {
      email: validateEmail(email),
      password: validatePassword(password),
      confirm: password !== confirm ? 'Passwords don’t match.' : null,
    };
    setErrors(next);
    if (next.email || next.password || next.confirm) return;

    setError(null);
    setLoading(true);
    const { data, error } = await supabase.auth.signUp({ email: email.trim(), password });
    setLoading(false);
    if (error) return setError(authErrorMessage(error));
    // If email confirmation is off, a session comes back and the app opens straight away.
    if (!data.session) setSentTo(email.trim());
  }

  if (sentTo) {
    return (
      <Screen>
        <Heading title="Check your email" subtitle={`We sent a confirmation link to ${sentTo}. Open it, then come back and log in.`} />
        <Button title="Back to log in" onPress={() => router.replace('/login')} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Heading title="Create account" subtitle="It takes 30 seconds." />
      {error && <Banner>{error}</Banner>}
      <TextField
        label="Email"
        value={email}
        onChangeText={setEmail}
        error={errors.email}
        placeholder="you@example.com"
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
        returnKeyType="next"
        onSubmitEditing={() => pwRef.current?.focus()}
      />
      <TextField
        ref={pwRef}
        label="Password"
        value={password}
        onChangeText={setPassword}
        error={errors.password}
        hint="At least 8 characters, with a letter and a number."
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="next"
        onSubmitEditing={() => confirmRef.current?.focus()}
      />
      <TextField
        ref={confirmRef}
        label="Confirm password"
        value={confirm}
        onChangeText={setConfirm}
        error={errors.confirm}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="go"
        onSubmitEditing={onSignup}
      />
      <Button title="Create account" onPress={onSignup} loading={loading} />
      <SocialButtons onError={setError} />
    </Screen>
  );
}
