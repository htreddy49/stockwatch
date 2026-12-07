import { useEffect, useState, type ReactNode } from 'react';
import { Platform, Switch, Text, View } from 'react-native';
import { Banner, Button, Screen } from '@/components/ui';
import { useAuth } from '@/context/AuthProvider';
import { deleteAccount, friendlyError, getUpstoxStatus, requestUpstoxLogin } from '@/lib/api';
import { confirmAsync } from '@/lib/dialog';
import { registerForPush, unregisterPush } from '@/lib/notifications';
import { getPushEnabled, setPushEnabled } from '@/lib/prefs';
import { supabase } from '@/lib/supabase';
import type { UpstoxStatus } from '@/lib/types';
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

      <UpstoxCard />

      <Row>
        <Text style={{ color: c.text, fontSize: 16, fontWeight: '600' }}>How it works</Text>
        <Text style={{ color: c.textMuted, fontSize: 14, lineHeight: 20 }}>
          • Watching a stock? Set the price you want to buy at. We alert you when it drops to it.{'\n'}
          • Own a stock? Enter what you paid and how many shares. You’ll see your profit or loss live, and can set a sell price for an alert.{'\n'}
          • Prices are checked every minute while the market is open: US 9:30am–4pm ET, India (NSE/BSE) 9:15am–3:30pm IST, Mon–Fri. Each alert fires once until you change the target.
        </Text>
      </Row>

      <View style={{ gap: spacing.md, marginTop: spacing.sm }}>
        <Button title="Log out" variant="secondary" icon="log-out-outline" onPress={onLogout} loading={busy === 'logout'} />
        <Button title="Delete account" variant="danger" icon="trash-outline" onPress={onDelete} loading={busy === 'delete'} />
      </View>

      <Text style={{ color: c.textMuted, fontSize: 12, textAlign: 'center', marginTop: spacing.lg }}>
        US prices from Finnhub, Indian prices from Upstox; they may be delayed. This app is for tracking only, not financial advice.
      </Text>
    </Screen>
  );
}

/**
 * Upstox tokens last one day. Each weekday at 8:45am IST the server asks Upstox to send you an
 * approval request; once you approve it in the Upstox app, Indian prices work until 3:30am.
 * Only the account set as UPSTOX_OWNER_EMAIL on the server sees this card.
 */
function UpstoxCard() {
  const c = useColors();
  const [status, setStatus] = useState<UpstoxStatus | null>(null);
  const [note, setNote] = useState<{ kind: 'info' | 'error' | 'success'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    getUpstoxStatus()
      .then((s) => alive && setStatus(s))
      .catch(() => alive && setStatus({ available: false }));
    return () => {
      alive = false;
    };
  }, []);

  if (!status?.available) return null;

  async function request() {
    setBusy(true);
    try {
      await requestUpstoxLogin();
      setNote({ kind: 'success', text: 'Request sent. Approve it in the Upstox app (or the link Upstox sends you); Indian prices start working within a minute.' });
    } catch (e) {
      setNote({ kind: 'error', text: friendlyError(e) });
    } finally {
      setBusy(false);
    }
  }

  async function check() {
    try {
      setStatus(await getUpstoxStatus());
    } catch (e) {
      setNote({ kind: 'error', text: friendlyError(e) });
    }
  }

  const until = status.expires_at ? new Date(status.expires_at).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : null;
  return (
    <Row>
      <Text style={{ color: c.text, fontSize: 16, fontWeight: '600' }}>Indian stocks (Upstox)</Text>
      <Text style={{ color: status.connected ? c.up : c.warn, fontSize: 14, fontWeight: '600' }}>
        {status.connected ? `Connected until ${until}` : 'Not connected today'}
      </Text>
      <Text style={{ color: c.textMuted, fontSize: 13, lineHeight: 18 }}>
        Upstox logins last one day. Every weekday at 8:45am IST you’ll get an approval request from Upstox; approve it to get Indian prices and alerts.
      </Text>
      {note && <Banner kind={note.kind}>{note.text}</Banner>}
      {!status.connected && <Button title="Request Upstox login now" variant="secondary" icon="key-outline" onPress={request} loading={busy} />}
      <Button title="Check connection" variant="secondary" icon="refresh" onPress={check} />
    </Row>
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
