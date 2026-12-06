import { useState } from 'react';
import { Banner, Button, Heading, Screen, TextField } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { authErrorMessage, validateEmail, validatePassword } from '@/lib/validation';

// Reset with a 6-digit code from the email (no deep links needed, works on web and mobile).
export default function ForgotPasswordScreen() {
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function sendCode() {
    const err = validateEmail(email);
    if (err) return setError(err);
    setError(null);
    setLoading(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim());
    setLoading(false);
    if (error) return setError(authErrorMessage(error));
    setInfo(`If an account exists for ${email.trim()}, a 6-digit code is on its way.`);
    setStep('code');
  }

  async function resetPassword() {
    if (!/^\d{6,10}$/.test(code.trim())) return setError('Enter the code from the email.');
    const pwErr = validatePassword(password);
    if (pwErr) return setError(pwErr);
    setError(null);
    setLoading(true);
    const { error: otpError } = await supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'recovery' });
    if (otpError) {
      setLoading(false);
      return setError(authErrorMessage(otpError));
    }
    // verifyOtp signed the user in; set the new password. The app then opens the watchlist.
    const { error } = await supabase.auth.updateUser({ password });
    setLoading(false);
    if (error) setError(authErrorMessage(error));
  }

  return (
    <Screen>
      <Heading
        title="Reset password"
        subtitle={step === 'email' ? 'We’ll email you a code to set a new password.' : 'Enter the code from the email and choose a new password.'}
      />
      {error && <Banner>{error}</Banner>}
      {info && !error && <Banner kind="success">{info}</Banner>}

      {step === 'email' ? (
        <>
          <TextField
            label="Email"
            value={email}
            onChangeText={setEmail}
            placeholder="you@example.com"
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            returnKeyType="send"
            onSubmitEditing={sendCode}
          />
          <Button title="Send code" onPress={sendCode} loading={loading} />
        </>
      ) : (
        <>
          <TextField
            label="Code"
            value={code}
            onChangeText={setCode}
            placeholder="123456"
            keyboardType="number-pad"
            autoComplete="one-time-code"
            textContentType="oneTimeCode"
            maxLength={10}
          />
          <TextField
            label="New password"
            value={password}
            onChangeText={setPassword}
            hint="At least 8 characters, with a letter and a number."
            secureTextEntry
            autoComplete="new-password"
            textContentType="newPassword"
            returnKeyType="go"
            onSubmitEditing={resetPassword}
          />
          <Button title="Set new password" onPress={resetPassword} loading={loading} />
          <Button title="Send a new code" variant="ghost" onPress={sendCode} disabled={loading} />
        </>
      )}
    </Screen>
  );
}
