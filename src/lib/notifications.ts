import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { supabase } from './supabase';

let currentToken: string | null = null;

if (Platform.OS !== 'web') {
  // Show alerts as a banner even while the app is open.
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

export type PushResult =
  | { ok: true; token: string }
  | { ok: false; reason: 'web' | 'simulator' | 'denied' | 'no-project-id' | 'error'; message: string };

/** Ask for permission, get this device's Expo push token and save it for the signed-in user. */
export async function registerForPush(): Promise<PushResult> {
  if (Platform.OS === 'web') {
    return { ok: false, reason: 'web', message: 'Push alerts work in the iOS and Android apps.' };
  }
  if (!Device.isDevice) {
    return { ok: false, reason: 'simulator', message: 'Push alerts need a real phone, not a simulator.' };
  }

  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('price-alerts', {
        name: 'Price alerts',
        // eslint-disable-next-line import/namespace -- exported at runtime; the lint resolver misses it
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 250, 250, 250],
      });
    }

    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') {
      ({ status } = await Notifications.requestPermissionsAsync());
    }
    if (status !== 'granted') {
      return { ok: false, reason: 'denied', message: 'Notifications are turned off for StockWatch in your phone settings.' };
    }

    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    if (!projectId) {
      return { ok: false, reason: 'no-project-id', message: 'Push is not set up yet (run `eas init` to add a project ID).' };
    }

    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    const { error } = await supabase.rpc('register_push_token', { p_token: token, p_platform: Platform.OS });
    if (error) throw error;
    currentToken = token;
    return { ok: true, token };
  } catch (e) {
    return { ok: false, reason: 'error', message: e instanceof Error ? e.message : String(e) };
  }
}

/** Stop sending alerts to this device (called on sign-out and when alerts are switched off). */
export async function unregisterPush(): Promise<void> {
  if (!currentToken) return;
  await supabase.from('push_tokens').delete().eq('token', currentToken);
  currentToken = null;
}
