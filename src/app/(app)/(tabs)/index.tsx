import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useMemo } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, Text, View } from 'react-native';
import { StockCard } from '@/components/StockCard';
import { Banner, Button } from '@/components/ui';
import { type Currency, formatMoney, formatPercent, formatSignedMoney, plLabel } from '@/lib/format';
import { currencyOf, profitLoss, quoteKey } from '@/lib/rules';
import { useWatchlist } from '@/lib/useWatchlist';
import { radius, spacing, useColors } from '@/theme';

export default function WatchlistScreen() {
  const c = useColors();
  const { items, quotes, error, quoteError, refreshing, refresh, updatedAt } = useWatchlist();

  // Portfolio totals across owned stocks that have a price, one per currency ($ for US, ₹ for India).
  const totals = useMemo(() => {
    const sums: Partial<Record<Currency, { cost: number; value: number }>> = {};
    for (const item of items ?? []) {
      const q = quotes[quoteKey(item)];
      const pl = q ? profitLoss(item, q.price) : null;
      if (!pl) continue;
      const cur = currencyOf(item.exchange);
      const sum = (sums[cur] ??= { cost: 0, value: 0 });
      sum.cost += pl.cost;
      sum.value += pl.value;
    }
    return (Object.entries(sums) as [Currency, { cost: number; value: number }][]).map(([currency, { cost, value }]) => ({
      currency,
      value,
      amount: value - cost,
      percent: cost ? ((value - cost) / cost) * 100 : 0,
    }));
  }, [items, quotes]);

  if (items === null) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator size="large" color={c.primary} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <FlatList
        data={items}
        keyExtractor={(i) => i.id}
        contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: 110, width: '100%', maxWidth: 640, alignSelf: 'center', flexGrow: 1 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={c.primary} />}
        ListHeaderComponent={
          <View style={{ gap: spacing.md }}>
            {error && <Banner>{error}</Banner>}
            {quoteError && !error && <Banner>Prices couldn’t be updated: {quoteError}</Banner>}
            {totals.length > 0 && (
              <View style={{ backgroundColor: c.surface, borderColor: c.border, borderWidth: 1.5, borderRadius: radius.lg, padding: spacing.lg, gap: spacing.md }}>
                {totals.map((total) => (
                  <View key={total.currency}>
                    <Text style={{ color: c.textMuted, fontSize: 13 }}>
                      {totals.length > 1 ? (total.currency === 'INR' ? 'My Indian stocks are worth' : 'My US stocks are worth') : 'My stocks are worth'}
                    </Text>
                    <Text style={{ color: c.text, fontSize: 28, fontWeight: '800', marginVertical: 2 }}>{formatMoney(total.value, total.currency)}</Text>
                    <Text style={{ color: total.amount >= 0 ? c.up : c.down, fontSize: 15, fontWeight: '700' }}>
                      {plLabel(total.amount)} {formatSignedMoney(total.amount, total.currency)} ({formatPercent(total.percent)})
                    </Text>
                  </View>
                ))}
              </View>
            )}
            {updatedAt && items.length > 0 && (
              <Text style={{ color: c.textMuted, fontSize: 12, textAlign: 'center' }}>
                Prices updated {updatedAt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} · pull down to refresh
              </Text>
            )}
          </View>
        }
        renderItem={({ item }) => (
          <StockCard
            item={item}
            quote={quotes[quoteKey(item)]}
            onPress={() => router.push({ pathname: '/edit/[id]', params: { id: item.id } })}
          />
        )}
        ListEmptyComponent={
          !error ? (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, padding: spacing.xl }}>
              <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: c.surfaceAlt, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="eye-outline" size={34} color={c.primary} />
              </View>
              <Text style={{ fontSize: 20, fontWeight: '700', color: c.text }}>Your watchlist is empty</Text>
              <Text style={{ fontSize: 15, color: c.textMuted, textAlign: 'center', lineHeight: 21 }}>
                Add a stock you want to buy or one you already own. We’ll tell you when it hits your price.
              </Text>
              <View style={{ alignSelf: 'stretch', marginTop: spacing.sm }}>
                <Button title="Add your first stock" icon="add" onPress={() => router.push('/add')} />
              </View>
            </View>
          ) : undefined
        }
      />

      {items.length > 0 && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add stock"
          onPress={() => router.push('/add')}
          style={({ pressed }) => ({
            position: 'absolute',
            right: spacing.xl,
            bottom: spacing.xl,
            width: 60,
            height: 60,
            borderRadius: 30,
            backgroundColor: c.primary,
            alignItems: 'center',
            justifyContent: 'center',
            opacity: pressed ? 0.85 : 1,
            shadowColor: '#000',
            shadowOpacity: 0.2,
            shadowRadius: 8,
            shadowOffset: { width: 0, height: 4 },
            elevation: 6,
          })}
        >
          <Ionicons name="add" size={32} color="#fff" />
        </Pressable>
      )}
    </View>
  );
}
