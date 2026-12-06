import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';
import { friendlyOAuthError, parseOAuthRedirect } from './oauthUrl';
import { supabase, supabaseAnonKey, supabaseConfigured, supabaseUrl } from './supabase';

export type Provider = 'google' | 'apple';
export type SignInOutcome = 'signed-in' | 'cancelled' | 'redirecting';

/** Where Google/Apple send the user back to. Must be in Supabase's allowed redirect URLs. */
export function authRedirectUrl(): string {
  if (Platform.OS === 'web') return `${globalThis.location?.origin ?? ''}/auth/callback`;
  return Linking.createURL('auth/callback'); // stockwatch://auth/callback (or exp://… in Expo Go)
}

// A redirect can reach the app twice (the browser session result and the deep link route);
// each code may only be exchanged once.
const exchanges = new Map<string, Promise<void>>();

export function completeOAuthRedirect(url: string): Promise<void> {
  const { code, error } = parseOAuthRedirect(url);
  if (error) return Promise.reject(new Error(friendlyOAuthError(error)));
  if (!code) return Promise.reject(new Error('Sign-in didn’t return a code. Please try again.'));
  let p = exchanges.get(code);
  if (!p) {
    p = supabase.auth.exchangeCodeForSession(code).then(({ error: e }) => {
      if (e) throw new Error(friendlyOAuthError(e.message));
    });
    exchanges.set(code, p);
  }
  return p;
}

/** Google (all platforms) or Apple (Android/web) through the browser. */
export async function signInWithBrowser(provider: Provider): Promise<SignInOutcome> {
  const redirectTo = authRedirectUrl();

  if (Platform.OS === 'web') {
    const { error } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo } });
    if (error) throw new Error(friendlyOAuthError(error.message));
    return 'redirecting'; // the page navigates to Google/Apple
  }

  const { data, error } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo, skipBrowserRedirect: true } });
  if (error || !data.url) throw new Error(friendlyOAuthError(error?.message ?? 'Could not start sign-in.'));

  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (result.type !== 'success') return 'cancelled';
  await completeOAuthRedirect(result.url);
  return 'signed-in';
}

/** iPhone/iPad: the native "Sign in with Apple" sheet. */
export async function signInWithAppleNative(): Promise<SignInOutcome> {
  // Apple gets a hash of a one-time value; Supabase checks the token against the original.
  const rawNonce = Crypto.randomUUID();
  const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce);
  let credential: AppleAuthentication.AppleAuthenticationCredential;
  try {
    credential = await AppleAuthentication.signInAsync({
      requestedScopes: [AppleAuthentication.AppleAuthenticationScope.EMAIL, AppleAuthentication.AppleAuthenticationScope.FULL_NAME],
      nonce: hashedNonce,
    });
  } catch (e) {
    if ((e as { code?: string })?.code === 'ERR_REQUEST_CANCELED') return 'cancelled';
    throw e;
  }
  if (!credential.identityToken) throw new Error('Apple didn’t return a sign-in token. Please try again.');
  const { error } = await supabase.auth.signInWithIdToken({ provider: 'apple', token: credential.identityToken, nonce: rawNonce });
  if (error) throw new Error(friendlyOAuthError(error.message));
  return 'signed-in';
}

export async function canUseNativeApple(): Promise<boolean> {
  return Platform.OS === 'ios' && (await AppleAuthentication.isAvailableAsync().catch(() => false));
}

/**
 * Which providers are switched on in Supabase (public endpoint), so buttons only appear once
 * they're set up. Cached for the app session.
 */
let providersPromise: Promise<Record<Provider, boolean>> | null = null;
export function enabledProviders(): Promise<Record<Provider, boolean>> {
  if (!supabaseConfigured) return Promise.resolve({ google: false, apple: false });
  providersPromise ??= fetch(`${supabaseUrl}/auth/v1/settings`, { headers: { apikey: supabaseAnonKey } })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
    .then((s) => ({ google: !!s?.external?.google, apple: !!s?.external?.apple }))
    .catch(() => {
      providersPromise = null; // retry next time
      return { google: false, apple: false };
    });
  return providersPromise;
}
