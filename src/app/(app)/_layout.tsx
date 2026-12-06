import * as Notifications from 'expo-notifications';
import { router, Stack } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { useColors } from '@/theme';

export default function AppLayout() {
  const c = useColors();

  // Tapping a price-alert notification opens that stock.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      const itemId = response.notification.request.content.data?.itemId;
      if (typeof itemId === 'string') router.push({ pathname: '/edit/[id]', params: { id: itemId } });
    });
    return () => sub.remove();
  }, []);

  return (
    <Stack
      screenOptions={{
        headerShadowVisible: false,
        headerStyle: { backgroundColor: c.background },
        headerTintColor: c.primary,
        headerTitleStyle: { color: c.text },
        contentStyle: { backgroundColor: c.background },
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="add" options={{ title: 'Add stock', presentation: 'modal' }} />
      <Stack.Screen name="edit/[id]" options={{ title: 'Edit stock' }} />
    </Stack>
  );
}
