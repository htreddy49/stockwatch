import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, Switch, Text, View } from 'react-native';
import { fetchQuotes, friendlyError } from '@/lib/api';
import { currencySymbol, formatMoney, formatPercent, formatQuantity, formatSignedMoney, parseNumber, plLabel } from '@/lib/format';
import { currencyOf, profitLoss, quoteKey } from '@/lib/rules';
import type { Exchange, Quote, Status, WatchlistInput, WatchlistItem } from '@/lib/types';
import { radius, spacing, useColors } from '@/theme';
import { Banner, Button, Segmented, TextField } from './ui';

interface Props {
  symbol: string;
  name: string | null;
  /** US by default; NSE/BSE stocks also need their Upstox instrument key. */
  exchange?: Exchange;
  instrumentKey?: string | null;
  initial?: WatchlistItem;
  submitLabel: string;
  onSubmit: (input: WatchlistInput) => Promise<void>;
  footer?: ReactNode;
}

const toText = (n: number | null | undefined) => (n == null ? '' : String(n));

export function StockForm({ symbol, name, exchange = 'US', instrumentKey = null, initial, submitLabel, onSubmit, footer }: Props) {
  const c = useColors();
  const cur = currencyOf(exchange);
  const key = quoteKey({ exchange, symbol, instrument_key: instrumentKey });
  const [quote, setQuote] = useState<Quote | null | undefined>(undefined);
  const [status, setStatus] = useState<Status>(initial?.status ?? 'watching');
  const [buyTarget, setBuyTarget] = useState(toText(initial?.buy_target));
  const [buyPrice, setBuyPrice] = useState(toText(initial?.buy_price));
  const [quantity, setQuantity] = useState(toText(initial?.quantity));
  const [sellTarget, setSellTarget] = useState(toText(initial?.sell_target));
  const [alertEnabled, setAlertEnabled] = useState(initial?.alert_enabled ?? true);
  const [errors, setErrors] = useState<Record<string, string | null>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    fetchQuotes([key])
      .then(({ quotes }) => alive && setQuote(quotes[key] ?? null))
      .catch(() => alive && setQuote(null));
    return () => {
      alive = false;
    };
  }, [key]);

  const price = quote?.price;
  // An owned stock with purchases: its average cost and shares come from the purchase list.
  const fromPurchases = status === 'owned' && initial?.status === 'owned' && (initial.purchase_count ?? 0) > 0;
  // Editing a field clears its error straight away.
  const field = (key: string, setter: (s: string) => void) => (text: string) => {
    setter(text);
    if (errors[key]) setErrors((e) => ({ ...e, [key]: null }));
  };
  const fill = (key: string, setter: (s: string) => void, factor: number) => price && field(key, setter)((price * factor).toFixed(2));

  // Live profit/loss preview while typing.
  const bp = fromPurchases ? initial!.buy_price : parseNumber(buyPrice);
  const qty = fromPurchases ? initial!.quantity : parseNumber(quantity);
  const preview =
    status === 'owned' && price && bp && qty && !Number.isNaN(bp) && !Number.isNaN(qty)
      ? profitLoss({ status, buy_price: bp, quantity: qty, buy_target: null, sell_target: null }, price)
      : null;

  async function submit() {
    const e: Record<string, string | null> = {};
    const positive = (text: string, label: string, required: boolean) => {
      const n = parseNumber(text);
      if (n == null) return required ? `Enter ${label}.` : null;
      if (Number.isNaN(n) || n <= 0) return `Enter a number above 0.`;
      if (n > 10_000_000) return 'That number is too large.';
      return null;
    };

    if (status === 'watching') {
      e.buyTarget = positive(buyTarget, 'the price you want to buy at', true);
    } else {
      if (!fromPurchases) {
        e.buyPrice = positive(buyPrice, 'the price you paid', true);
        e.quantity = positive(quantity, 'how many shares you have', true);
      }
      e.sellTarget = positive(sellTarget, 'a sell price', false);
    }
    setErrors(e);
    if (Object.values(e).some(Boolean)) return;

    const input: WatchlistInput = {
      symbol,
      name,
      exchange,
      instrument_key: exchange === 'US' ? null : instrumentKey,
      status,
      // Keep the other mode's numbers so switching back and forth doesn't lose them.
      buy_target: parseNumber(buyTarget),
      buy_price: parseNumber(buyPrice),
      quantity: parseNumber(quantity),
      sell_target: parseNumber(sellTarget),
      alert_enabled: alertEnabled,
    };
    // Discard invalid leftovers from the hidden mode.
    for (const k of ['buy_target', 'buy_price', 'quantity', 'sell_target'] as const) {
      const v = input[k];
      if (v != null && (Number.isNaN(v) || v <= 0)) input[k] = null;
    }

    setFormError(null);
    setSaving(true);
    try {
      await onSubmit(input);
    } catch (err) {
      setFormError(friendlyError(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={{ gap: spacing.lg }}>
      {/* Current price */}
      <View style={{ backgroundColor: c.surface, borderColor: c.border, borderWidth: 1.5, borderRadius: radius.lg, padding: spacing.lg }}>
        <Text style={{ fontSize: 22, fontWeight: '800', color: c.text }}>
          {symbol}
          {exchange !== 'US' && <Text style={{ fontSize: 14, fontWeight: '700', color: c.textMuted }}>  {exchange}</Text>}
        </Text>
        {!!name && <Text style={{ color: c.textMuted }} numberOfLines={1}>{name}</Text>}
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm, marginTop: spacing.sm }}>
          <Text style={{ fontSize: 26, fontWeight: '700', color: c.text }}>
            {quote === undefined ? '…' : quote ? formatMoney(quote.price, cur) : 'Price unavailable'}
          </Text>
          {quote && (
            <Text style={{ color: quote.change >= 0 ? c.up : c.down, fontWeight: '600' }}>
              {quote.change >= 0 ? '▲' : '▼'} {formatSignedMoney(quote.change, cur)} ({formatPercent(quote.changePercent)}) today
            </Text>
          )}
        </View>
      </View>

      {formError && <Banner>{formError}</Banner>}

      <View style={{ gap: spacing.sm }}>
        <Text style={{ fontSize: 14, fontWeight: '600', color: c.text }}>Do you own this stock?</Text>
        <Segmented
          value={status}
          onChange={setStatus}
          options={[
            { value: 'watching', label: 'No, watching' },
            { value: 'owned', label: 'Yes, I own it' },
          ]}
        />
      </View>

      {status === 'watching' ? (
        <View style={{ gap: spacing.sm }}>
          {initial?.status === 'owned' && (initial.purchase_count ?? 0) > 0 && (
            <Banner kind="info">
              Sold all your shares? Saving as “watching” clears your {initial.purchase_count === 1 ? 'purchase' : `${initial.purchase_count} purchases`} for this stock.
            </Banner>
          )}
          <TextField
            label="I want to buy at"
            prefix={currencySymbol(cur)}
            value={buyTarget}
            onChangeText={field('buyTarget', setBuyTarget)}
            error={errors.buyTarget}
            hint="We’ll alert you when the price drops to this."
            keyboardType="decimal-pad"
            placeholder="0.00"
          />
          <View style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' }}>
            <Chip enabled={!!price} label="−5%" onPress={() => fill('buyTarget', setBuyTarget, 0.95)} />
            <Chip enabled={!!price} label="−10%" onPress={() => fill('buyTarget', setBuyTarget, 0.9)} />
            <Chip enabled={!!price} label="−20%" onPress={() => fill('buyTarget', setBuyTarget, 0.8)} />
          </View>
        </View>
      ) : (
        <>
          {fromPurchases ? (
            <View style={{ backgroundColor: c.surface, borderColor: c.border, borderWidth: 1.5, borderRadius: radius.lg, padding: spacing.lg, flexDirection: 'row', gap: spacing.lg }}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: c.textMuted, fontSize: 13 }}>{initial!.purchase_count > 1 ? 'Average cost' : 'Bought at'}</Text>
                <Text style={{ color: c.text, fontSize: 18, fontWeight: '700' }}>{formatMoney(initial!.buy_price, cur)}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ color: c.textMuted, fontSize: 13 }}>Shares</Text>
                <Text style={{ color: c.text, fontSize: 18, fontWeight: '700' }}>{formatQuantity(initial!.quantity ?? 0)}</Text>
              </View>
            </View>
          ) : (
            <>
            <View style={{ gap: spacing.sm }}>
              <TextField
                label="I bought at"
                prefix={currencySymbol(cur)}
                value={buyPrice}
                onChangeText={field('buyPrice', setBuyPrice)}
                error={errors.buyPrice}
                keyboardType="decimal-pad"
                placeholder="0.00"
              />
              <View style={{ flexDirection: 'row' }}>
                <Chip enabled={!!price} label="Use today’s price" onPress={() => fill('buyPrice', setBuyPrice, 1)} />
              </View>
            </View>
            <TextField
              label="Number of shares"
              value={quantity}
              onChangeText={field('quantity', setQuantity)}
              error={errors.quantity}
              keyboardType="decimal-pad"
              placeholder="e.g. 10"
            />
            </>
          )}
          {preview && (
            <Banner kind={plLabel(preview.amount) === 'Loss' ? 'error' : plLabel(preview.amount) === 'Profit' ? 'success' : 'info'}>
              {plLabel(preview.amount) === 'Break-even'
                ? 'At today’s price you’re at break-even.'
                : `At today’s price you’re at a ${plLabel(preview.amount).toLowerCase()} of ${formatSignedMoney(preview.amount, cur)} (${formatPercent(preview.percent)}).`}
            </Banner>
          )}
          <View style={{ gap: spacing.sm }}>
            <TextField
              label="I want to sell at (optional)"
              prefix={currencySymbol(cur)}
              value={sellTarget}
              onChangeText={field('sellTarget', setSellTarget)}
              error={errors.sellTarget}
              hint="We’ll alert you when the price rises to this."
              keyboardType="decimal-pad"
              placeholder="0.00"
            />
            <View style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' }}>
              <Chip enabled={!!price} label="+5%" onPress={() => fill('sellTarget', setSellTarget, 1.05)} />
              <Chip enabled={!!price} label="+10%" onPress={() => fill('sellTarget', setSellTarget, 1.1)} />
              <Chip enabled={!!price} label="+20%" onPress={() => fill('sellTarget', setSellTarget, 1.2)} />
            </View>
          </View>
        </>
      )}

      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 15, fontWeight: '600', color: c.text }}>Price alert</Text>
          <Text style={{ fontSize: 13, color: c.textMuted }}>Notify me when my price is reached</Text>
        </View>
        <Switch value={alertEnabled} onValueChange={setAlertEnabled} trackColor={{ true: c.primary }} thumbColor="#FFFFFF" accessibilityLabel="Price alert" />
      </View>

      <Button title={submitLabel} onPress={submit} loading={saving} />
      {footer}
    </View>
  );
}

function Chip({ label, onPress, enabled }: { label: string; onPress: () => void; enabled: boolean }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      disabled={!enabled}
      accessibilityRole="button"
      style={({ pressed }) => ({
        paddingHorizontal: spacing.md,
        paddingVertical: 6,
        borderRadius: radius.pill,
        backgroundColor: c.surfaceAlt,
        opacity: !enabled ? 0.4 : pressed ? 0.7 : 1,
      })}
    >
      <Text style={{ color: c.text, fontSize: 13, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}
