import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

// Small per-device preferences (not secrets).
const KEY_PUSH = 'pref_push_enabled';

async function get(key: string): Promise<string | null> {
  if (Platform.OS === 'web') return globalThis.localStorage?.getItem(key) ?? null;
  return SecureStore.getItemAsync(key);
}

async function set(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') globalThis.localStorage?.setItem(key, value);
  else await SecureStore.setItemAsync(key, value);
}

export async function getPushEnabled(): Promise<boolean> {
  return (await get(KEY_PUSH)) !== 'false'; // on by default
}

export async function setPushEnabled(enabled: boolean): Promise<void> {
  await set(KEY_PUSH, String(enabled));
}
