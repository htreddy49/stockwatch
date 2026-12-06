// Where Google/Apple send the user back to (stockwatch://auth/callback, or /auth/callback on web).
// Reachable signed in or out; once a session exists it forwards to the watchlist.

import { Redirect, router, useGlobalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Text, View } from 'react-native';
import { Button } from '@/components/ui';
import { useAuth } from '@/context/AuthProvider';
import { friendlyOAuthError } from '@/lib/oauthUrl';
import { completeOAuthRedirect } from '@/lib/socialAuth';
import { spacing, useColors } from '@/theme';

export default function AuthCallbackScreen() {
  const c = useColors();
  const { session } = useAuth();
  const params = useGlobalSearchParams<{ code?: string; error?: string; error_description?: string }>();
  const urlError = params.error_description || params.error;
  const [error, setError] = useState<string | null>(null);
  const [timedOut, setTimedOut] = useState(false);

  useEffect(() => {
    // Web: the Supabase client exchanges the code by itself (detectSessionInUrl).
    // Mobile: exchange it here, unless the sign-in screen already did (completeOAuthRedirect runs once per code).
    if (Platform.OS === 'web' || !params.code || session) return;
    completeOAuthRedirect(`stockwatch://auth/callback?code=${encodeURIComponent(params.code)}`).catch((e) =>
      setError(e instanceof Error ? e.message : String(e)),
    );
  }, [params.code, session]);

  useEffect(() => {
    const t = setTimeout(() => setTimedOut(true), 15_000);
    return () => clearTimeout(t);
  }, []);

  if (session) return <Redirect href="/" />;

  const message = error ?? (urlError ? friendlyOAuthError(urlError) : timedOut ? 'Sign-in didn’t finish. Please try again.' : null);

  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl, gap: spacing.lg, backgroundColor: c.background }}>
      {message ? (
        <>
          <Text style={{ color: c.text, fontSize: 17, textAlign: 'center' }}>{message}</Text>
          <View style={{ alignSelf: 'stretch', maxWidth: 400, width: '100%' }}>
            <Button title="Back to log in" onPress={() => router.replace('/login')} />
          </View>
        </>
      ) : (
        <>
          <ActivityIndicator size="large" color={c.primary} />
          <Text style={{ color: c.textMuted }}>Signing you in…</Text>
        </>
      )}
    </View>
  );
}
