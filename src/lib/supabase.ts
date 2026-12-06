import { createClient, type SupportedStorage } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';
import { AppState, Platform } from 'react-native';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';

export const supabaseUrl = url;
export const supabaseAnonKey = anonKey;

export const supabaseConfigured = /^https?:\/\//.test(url) && anonKey.length > 20;

/**
 * Session storage for iOS/Android in the device's encrypted keychain/keystore.
 * SecureStore values are limited to ~2KB and a Supabase session can be larger,
 * so the value is split into chunks.
 */
const CHUNK = 1800;
const opts: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK };

const secureChunkedStorage: SupportedStorage = {
  async getItem(key) {
    const count = await SecureStore.getItemAsync(`${key}.n`, opts);
    if (!count) return null;
    const parts: string[] = [];
    for (let i = 0; i < Number(count); i++) {
      const part = await SecureStore.getItemAsync(`${key}.${i}`, opts);
      if (part == null) return null;
      parts.push(part);
    }
    return parts.join('');
  },
  async setItem(key, value) {
    const old = Number((await SecureStore.getItemAsync(`${key}.n`, opts)) ?? 0);
    const n = Math.ceil(value.length / CHUNK);
    for (let i = 0; i < n; i++) {
      await SecureStore.setItemAsync(`${key}.${i}`, value.slice(i * CHUNK, (i + 1) * CHUNK), opts);
    }
    await SecureStore.setItemAsync(`${key}.n`, String(n), opts);
    for (let i = n; i < old; i++) await SecureStore.deleteItemAsync(`${key}.${i}`, opts);
  },
  async removeItem(key) {
    const n = Number((await SecureStore.getItemAsync(`${key}.n`, opts)) ?? 0);
    for (let i = 0; i < n; i++) await SecureStore.deleteItemAsync(`${key}.${i}`, opts);
    await SecureStore.deleteItemAsync(`${key}.n`, opts);
  },
};

export const supabase = createClient(
  supabaseConfigured ? url : 'http://localhost:54321',
  supabaseConfigured ? anonKey : 'not-configured-placeholder-key',
  {
    auth: {
      // On web the browser's localStorage is used (the default).
      storage: Platform.OS === 'web' ? undefined : secureChunkedStorage,
      autoRefreshToken: true,
      persistSession: true,
      // PKCE: the Google/Apple redirect carries a one-time code, exchanged for a session using a
      // secret that never left this device.
      flowType: 'pkce',
      // On web the redirect lands back on the page and the client exchanges the code itself.
      // On mobile the code is exchanged in src/lib/socialAuth.ts.
      detectSessionInUrl: Platform.OS === 'web',
    },
  },
);

// On mobile, only refresh tokens while the app is in the foreground.
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}
