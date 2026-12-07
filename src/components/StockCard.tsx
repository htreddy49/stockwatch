import { Ionicons } from '@expo/vector-icons';
import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatMoney, formatPercent, formatQuantity, formatSignedMoney, plLabel } from '@/lib/format';
import { activeTarget, currencyOf, distanceToTarget, isTargetHit, profitLoss } from '@/lib/rules';
import type { Quote, WatchlistItem } from '@/lib/types';
import { radius, spacing, useColors } from '@/theme';

interface Props {
  item: WatchlistItem;
  quote: Quote | null | undefined; // undefined = still loading, null = unavailable
  onPress: () => void;
}

function StockCardImpl({ item, quote, onPress }: Props) {
  const c = useColors();
  const cur = currencyOf(item.exchange);
  const price = quote?.price;
  const target = activeTarget(item);
  const pl = price != null ? profitLoss(item, price) : null;
  const hit = !!item.alert_triggered_at || (price != null && isTargetHit(item, price));
  const distance = price != null ? distanceToTarget(item, price) : null;

  const dayUp = (quote?.change ?? 0) >= 0;
  const dayColor = quote ? (dayUp ? c.up : c.down) : c.textMuted;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${item.symbol}, ${price != null ? formatMoney(price, cur) : 'price loading'}. Tap to edit.`}
      style={({ pressed }) => [styles.card, { backgroundColor: c.surface, borderColor: hit ? c.warn : c.border, opacity: pressed ? 0.85 : 1 }]}
    >
      {/* Row 1: symbol + price */}
      <View style={styles.row}>
        <View style={{ flex: 1, gap: 2 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <Text style={[styles.symbol, { color: c.text }]}>{item.symbol}</Text>
            {item.exchange !== 'US' && (
              <View style={[styles.tag, { borderWidth: 1, borderColor: c.border }]}>
                <Text style={{ fontSize: 11, fontWeight: '700', color: c.textMuted }}>{item.exchange}</Text>
              </View>
            )}
            <View style={[styles.tag, { backgroundColor: item.status === 'owned' ? c.upBg : c.surfaceAlt }]}>
              <Text style={{ fontSize: 11, fontWeight: '700', color: item.status === 'owned' ? c.up : c.textMuted }}>
                {item.status === 'owned' ? 'OWNED' : 'WATCHING'}
              </Text>
            </View>
          </View>
          {!!item.name && (
            <Text numberOfLines={1} style={{ color: c.textMuted, fontSize: 13 }}>
              {item.name}
            </Text>
          )}
        </View>
        <View style={{ alignItems: 'flex-end', gap: 2 }}>
          <Text style={[styles.price, { color: c.text }]}>
            {quote === undefined ? '…' : quote === null ? '—' : formatMoney(quote.price, cur)}
          </Text>
          {quote ? (
            <Text style={{ color: dayColor, fontSize: 13, fontWeight: '600' }}>
              {dayUp ? '▲' : '▼'} {formatSignedMoney(quote.change, cur)} ({formatPercent(quote.changePercent)})
            </Text>
          ) : (
            <Text style={{ color: c.textMuted, fontSize: 13 }}>{quote === null ? 'Price unavailable' : 'Loading'}</Text>
          )}
        </View>
      </View>

      {/* Owned: position + profit/loss */}
      {item.status === 'owned' && item.buy_price != null && item.quantity != null && (
        <View style={[styles.plBox, { backgroundColor: pl ? (pl.amount >= 0 ? c.upBg : c.downBg) : c.surfaceAlt }]}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: c.textMuted, fontSize: 12 }}>
              {formatQuantity(item.quantity)} {item.quantity === 1 ? 'share' : 'shares'}
              {item.purchase_count > 1 ? ` · avg. cost ${formatMoney(item.buy_price, cur)}` : ` bought at ${formatMoney(item.buy_price, cur)}`}
            </Text>
            <Text style={{ color: pl ? (pl.amount >= 0 ? c.up : c.down) : c.textMuted, fontSize: 17, fontWeight: '700', marginTop: 2 }}>
              {pl ? `${plLabel(pl.amount)} ${formatSignedMoney(pl.amount, cur)} (${formatPercent(pl.percent)})` : 'Profit / loss: —'}
            </Text>
          </View>
          {pl && (
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={{ color: c.textMuted, fontSize: 12 }}>Value</Text>
              <Text style={{ color: c.text, fontSize: 15, fontWeight: '600' }}>{formatMoney(pl.value, cur)}</Text>
            </View>
          )}
        </View>
      )}

      {/* Target line */}
      {target ? (
        hit ? (
          <View style={[styles.targetRow, styles.hitRow, { backgroundColor: c.warnBg }]}>
            <Ionicons name="flag" size={16} color={c.warn} />
            <Text style={{ color: c.warn, fontWeight: '700', flex: 1 }}>
              {target.kind === 'buy' ? 'Buy' : 'Sell'} target reached · {formatMoney(target.price, cur)}
            </Text>
          </View>
        ) : (
          <View style={styles.targetRow}>
            <Ionicons
              name={item.alert_enabled ? 'notifications-outline' : 'notifications-off-outline'}
              size={16}
              color={c.textMuted}
            />
            <Text style={{ color: c.textMuted, flex: 1 }}>
              {target.kind === 'buy' ? 'Buy' : 'Sell'} at <Text style={{ color: c.text, fontWeight: '600' }}>{formatMoney(target.price, cur)}</Text>
              {distance != null && ` · ${Math.abs(distance).toFixed(1)}% ${distance < 0 ? 'below' : 'above'} now`}
            </Text>
          </View>
        )
      ) : item.status === 'owned' ? (
        <View style={styles.targetRow}>
          <Ionicons name="add-circle-outline" size={16} color={c.primary} />
          <Text style={{ color: c.primary }}>Set a sell price to get an alert</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

export const StockCard = memo(StockCardImpl);

const styles = StyleSheet.create({
  card: { borderWidth: 1.5, borderRadius: radius.lg, padding: spacing.lg, gap: spacing.md },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  symbol: { fontSize: 20, fontWeight: '800', letterSpacing: 0.3 },
  tag: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  price: { fontSize: 20, fontWeight: '700', fontVariant: ['tabular-nums'] },
  plBox: { flexDirection: 'row', alignItems: 'center', padding: spacing.md, borderRadius: radius.md, gap: spacing.md },
  targetRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  hitRow: { padding: spacing.sm, borderRadius: radius.sm },
});
