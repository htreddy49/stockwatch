import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '@/context/AuthProvider';
import { supabaseConfigured } from '@/lib/supabase';
import { useColors } from '@/theme';

function RootNavigator() {
  const { session, loading } = useAuth();
  const c = useColors();

  if (loading) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: c.background }}>
        <ActivityIndicator size="large" color={c.primary} />
      </View>
    );
  }

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.background } }}>
      {/* Signed in: the app. Signed out: login/sign-up only. */}
      <Stack.Protected guard={!!session}>
        <Stack.Screen name="(app)" />
      </Stack.Protected>
      <Stack.Protected guard={!session}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
      {/* Google/Apple return here; open whether signed in or not. */}
      <Stack.Screen name="auth/callback" />
    </Stack>
  );
}

function SetupNeeded() {
  const c = useColors();
  return (
    <View style={{ flex: 1, padding: 32, justifyContent: 'center', gap: 12, backgroundColor: c.background }}>
      <Text style={{ fontSize: 22, fontWeight: '700', color: c.text }}>Almost there</Text>
      <Text style={{ fontSize: 15, color: c.textMuted, lineHeight: 22 }}>
        Add EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY to a .env file (see .env.example and the README),
        then restart the app.
      </Text>
    </View>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <StatusBar style="auto" />
      {supabaseConfigured ? (
        <AuthProvider>
          <RootNavigator />
        </AuthProvider>
      ) : (
        <SetupNeeded />
      )}
    </SafeAreaProvider>
  );
}
