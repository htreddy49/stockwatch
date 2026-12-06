import { useEffect, useState, type ReactNode } from 'react';
import { Platform, Switch, Text, View } from 'react-native';
import { Banner, Button, Screen } from '@/components/ui';
import { useAuth } from '@/context/AuthProvider';
import { deleteAccount, friendlyError } from '@/lib/api';
import { confirmAsync } from '@/lib/dialog';
import { registerForPush, unregisterPush } from '@/lib/notifications';
import { getPushEnabled, setPushEnabled } from '@/lib/prefs';
import { supabase } from '@/lib/supabase';
import { radius, spacing, useColors } from '@/theme';

export default function SettingsScreen() {
  const c = useColors();
  const { session, signOut } = useAuth();
  const [push, setPush] = useState(true);
  const [pushNote, setPushNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'logout' | 'delete' | null>(null);

  useEffect(() => {
    getPushEnabled().then(setPush);
  }, []);

  async function togglePush(next: boolean) {
    setPush(next);
    await setPushEnabled(next);
    if (next) {
      const res = await registerForPush();
      setPushNote(res.ok ? null : res.message);
    } else {
      await unregisterPush().catch(() => {});
      setPushNote(null);
    }
  }

  async function onLogout() {
    setBusy('logout');
    await signOut();
  }

  async function onDelete() {
    const ok = await confirmAsync(
      'Delete account?',
      'This permanently deletes your account, watchlist and alerts. This can’t be undone.',
      'Delete',
      true,
    );
    if (!ok) return;
    setBusy('delete');
    try {
      await deleteAccount();
      await supabase.auth.signOut({ scope: 'local' });
    } catch (e) {
      setError(friendlyError(e));
      setBusy(null);
    }
  }

  return (
    <Screen>
      {error && <Banner>{error}</Banner>}

      <Row>
        <Text style={{ color: c.textMuted, fontSize: 13 }}>Signed in as</Text>
        <Text style={{ color: c.text, fontSize: 16, fontWeight: '600' }}>{session?.user.email}</Text>
      </Row>

      <Row>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: c.text, fontSize: 16, fontWeight: '600' }}>Price alerts on this device</Text>
            <Text style={{ color: c.textMuted, fontSize: 13 }}>Get a notification when a buy or sell price is reached.</Text>
          </View>
          <Switch value={push} onValueChange={togglePush} disabled={Platform.OS === 'web'} trackColor={{ true: c.primary }} thumbColor="#FFFFFF" accessibilityLabel="Price alerts on this device" />
        </View>
        {Platform.OS === 'web' && <Text style={{ color: c.textMuted, fontSize: 13 }}>Notifications are available in the iOS and Android apps.</Text>}
        {pushNote && <Banner kind="info">{pushNote}</Banner>}
      </Row>

      <Row>
        <Text style={{ color: c.text, fontSize: 16, fontWeight: '600' }}>How it works</Text>
        <Text style={{ color: c.textMuted, fontSize: 14, lineHeight: 20 }}>
          • Watching a stock? Set the price you want to buy at. We alert you when it drops to it.{'\n'}
          • Own a stock? Enter what you paid and how many shares. You’ll see your profit or loss live, and can set a sell price for an alert.{'\n'}
          • Prices are checked every minute during US market hours (9:30am–4pm ET, Mon–Fri). Each alert fires once until you change the target.
        </Text>
      </Row>

      <View style={{ gap: spacing.md, marginTop: spacing.sm }}>
        <Button title="Log out" variant="secondary" icon="log-out-outline" onPress={onLogout} loading={busy === 'logout'} />
        <Button title="Delete account" variant="danger" icon="trash-outline" onPress={onDelete} loading={busy === 'delete'} />
      </View>

      <Text style={{ color: c.textMuted, fontSize: 12, textAlign: 'center', marginTop: spacing.lg }}>
        Prices from Finnhub may be delayed. This app is for tracking only, not financial advice.
      </Text>
    </Screen>
  );
}

function Row({ children }: { children: ReactNode }) {
  const c = useColors();
  return (
    <View style={{ backgroundColor: c.surface, borderColor: c.border, borderWidth: 1.5, borderRadius: radius.lg, padding: spacing.lg, gap: spacing.sm }}>
      {children}
    </View>
  );
}
