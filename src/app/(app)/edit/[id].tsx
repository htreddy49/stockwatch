import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { PurchaseList } from '@/components/PurchaseList';
import { StockForm } from '@/components/StockForm';
import { Banner, Button, Screen } from '@/components/ui';
import { deleteItem, fetchQuotes, friendlyError, getItem, updateItem } from '@/lib/api';
import { confirmAsync } from '@/lib/dialog';
import { formatMoney } from '@/lib/format';
import { currencyOf, quoteKey } from '@/lib/rules';
import type { WatchlistItem } from '@/lib/types';
import { spacing, useColors } from '@/theme';

export default function EditStockScreen() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [item, setItem] = useState<WatchlistItem | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'rearm' | 'delete' | null>(null);
  const [price, setPrice] = useState<number | null>(null);

  useEffect(() => {
    getItem(id)
      .then(setItem)
      .catch((e) => {
        setError(friendlyError(e));
        setItem(null);
      });
  }, [id]);

  const key = item ? quoteKey(item) : null;
  useEffect(() => {
    if (!key) return;
    fetchQuotes([key])
      .then(({ quotes }) => setPrice(quotes[key]?.price ?? null))
      .catch(() => {});
  }, [key]);

  // After a purchase is added/removed the database recalculates the average; fetch it.
  async function reloadItem() {
    try {
      const fresh = await getItem(id);
      if (fresh) setItem(fresh);
    } catch (e) {
      setError(friendlyError(e));
    }
  }

  if (item === undefined) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator size="large" color={c.primary} />
      </View>
    );
  }

  if (item === null) {
    return (
      <Screen>
        <Banner>{error ?? 'This stock is no longer on your watchlist.'}</Banner>
        <Button title="Back to watchlist" onPress={() => router.back()} />
      </Screen>
    );
  }

  async function rearm() {
    setBusy('rearm');
    try {
      setItem(await updateItem(item!.id, { alert_triggered_at: null }));
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    const ok = await confirmAsync(`Remove ${item!.symbol}?`, 'It will be removed from your watchlist and its alert turned off.', 'Remove', true);
    if (!ok) return;
    setBusy('delete');
    try {
      await deleteItem(item!.id);
      router.back();
    } catch (e) {
      setError(friendlyError(e));
      setBusy(null);
    }
  }

  const triggered = item.alert_triggered_at ? new Date(item.alert_triggered_at) : null;

  return (
    <Screen>
      <Stack.Screen options={{ title: item.symbol }} />
      {error && <Banner>{error}</Banner>}
      {triggered && (
        <View style={{ gap: spacing.sm }}>
          <Banner kind="success">
            Your {item.status === 'owned' ? 'sell' : 'buy'} target was reached
            {item.alert_price != null ? ` at ${formatMoney(item.alert_price, currencyOf(item.exchange))}` : ''} on {triggered.toLocaleString()}. We won’t alert you again
            until you change the target or turn the alert back on.
          </Banner>
          <Button title="Turn alert back on" variant="secondary" icon="notifications-outline" onPress={rearm} loading={busy === 'rearm'} />
        </View>
      )}

      <StockForm
        key={item.id}
        symbol={item.symbol}
        name={item.name}
        exchange={item.exchange}
        instrumentKey={item.instrument_key}
        initial={item}
        submitLabel="Save changes"
        onSubmit={async (input) => {
          await updateItem(item.id, input);
          router.back();
        }}
        footer={
          <View style={{ gap: spacing.xl }}>
            {item.status === 'owned' && item.purchase_count > 0 && (
              <PurchaseList itemId={item.id} symbol={item.symbol} currency={currencyOf(item.exchange)} currentPrice={price} onChanged={reloadItem} />
            )}
            <Button title="Remove from watchlist" variant="danger" icon="trash-outline" onPress={remove} loading={busy === 'delete'} />
          </View>
        }
      />
    </Screen>
  );
}
