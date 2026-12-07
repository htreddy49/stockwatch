import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { addPurchase, deletePurchase, friendlyError, listPurchases } from '@/lib/api';
import { confirmAsync } from '@/lib/dialog';
import { formatDate, today, validateDate } from '@/lib/dates';
import { type Currency, currencySymbol, formatMoney, formatQuantity, parseNumber } from '@/lib/format';
import type { Purchase } from '@/lib/types';
import { radius, spacing, useColors } from '@/theme';
import { Banner, Button, TextField } from './ui';

interface Props {
  itemId: string;
  symbol: string;
  currency?: Currency;
  currentPrice?: number | null;
  /** Called after a purchase is added or removed, so the parent can reload the new average. */
  onChanged: () => void;
}

export function PurchaseList({ itemId, symbol, currency = 'USD', currentPrice, onChanged }: Props) {
  const c = useColors();
  const [purchases, setPurchases] = useState<Purchase[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [price, setPrice] = useState('');
  const [quantity, setQuantity] = useState('');
  const [date, setDate] = useState(today());
  const [errors, setErrors] = useState<Record<string, string | null>>({});
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setPurchases(await listPurchases(itemId));
      setError(null);
    } catch (e) {
      setError(friendlyError(e));
      setPurchases((p) => p ?? []);
    }
  }, [itemId]);

  useEffect(() => {
    let alive = true;
    listPurchases(itemId)
      .then((list) => alive && setPurchases(list))
      .catch((e) => {
        if (!alive) return;
        setError(friendlyError(e));
        setPurchases([]);
      });
    return () => {
      alive = false;
    };
  }, [itemId]);

  function resetForm() {
    setAdding(false);
    setPrice('');
    setQuantity('');
    setDate(today());
    setErrors({});
  }

  async function save() {
    const p = parseNumber(price);
    const q = parseNumber(quantity);
    const next = {
      price: p == null ? 'Enter the price you paid.' : Number.isNaN(p) || p <= 0 ? 'Enter a number above 0.' : null,
      quantity: q == null ? 'Enter how many shares.' : Number.isNaN(q) || q <= 0 ? 'Enter a number above 0.' : null,
      date: validateDate(date),
    };
    setErrors(next);
    if (next.price || next.quantity || next.date) return;

    setSaving(true);
    try {
      await addPurchase(itemId, { price: p!, quantity: q!, bought_on: date.trim() });
      resetForm();
      await load();
      onChanged();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setSaving(false);
    }
  }

  async function remove(purchase: Purchase) {
    const ok = await confirmAsync(
      'Remove this purchase?',
      `${formatQuantity(purchase.quantity)} shares of ${symbol} at ${formatMoney(purchase.price, currency)} on ${formatDate(purchase.bought_on)}. Your average cost will be recalculated.`,
      'Remove',
      true,
    );
    if (!ok) return;
    setDeletingId(purchase.id);
    try {
      await deletePurchase(purchase.id);
      await load();
      onChanged();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setDeletingId(null);
    }
  }

  const only = (purchases?.length ?? 0) <= 1;
  const field = (key: string, setter: (s: string) => void) => (t: string) => {
    setter(t);
    if (errors[key]) setErrors((e) => ({ ...e, [key]: null }));
  };

  return (
    <View style={{ gap: spacing.md }}>
      <Text style={{ fontSize: 18, fontWeight: '700', color: c.text }}>Purchases</Text>
      {error && <Banner>{error}</Banner>}

      {purchases === null ? (
        <ActivityIndicator color={c.primary} />
      ) : (
        <View style={{ backgroundColor: c.surface, borderColor: c.border, borderWidth: 1.5, borderRadius: radius.lg }}>
          {purchases.map((p, i) => (
            <View
              key={p.id}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: spacing.md,
                padding: spacing.md,
                paddingLeft: spacing.lg,
                borderTopWidth: i === 0 ? 0 : 1,
                borderTopColor: c.border,
              }}
            >
              <View style={{ flex: 1 }}>
                <Text style={{ color: c.text, fontSize: 15, fontWeight: '600' }}>
                  {formatQuantity(p.quantity)} {p.quantity === 1 ? 'share' : 'shares'} at {formatMoney(p.price, currency)}
                </Text>
                <Text style={{ color: c.textMuted, fontSize: 13 }}>
                  {formatDate(p.bought_on)} · cost {formatMoney(p.price * p.quantity, currency)}
                </Text>
              </View>
              {!only && (
                <Pressable
                  onPress={() => remove(p)}
                  disabled={deletingId !== null}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={`Remove purchase of ${formatQuantity(p.quantity)} shares at ${formatMoney(p.price, currency)}`}
                  style={({ pressed }) => ({ padding: spacing.sm, opacity: pressed ? 0.6 : 1 })}
                >
                  {deletingId === p.id ? <ActivityIndicator color={c.danger} /> : <Ionicons name="trash-outline" size={20} color={c.danger} />}
                </Pressable>
              )}
            </View>
          ))}
        </View>
      )}

      {adding ? (
        <View style={{ gap: spacing.md, backgroundColor: c.surfaceAlt, borderRadius: radius.lg, padding: spacing.lg }}>
          <Text style={{ fontSize: 15, fontWeight: '700', color: c.text }}>New purchase</Text>
          <TextField
            label="Price per share"
            prefix={currencySymbol(currency)}
            value={price}
            onChangeText={field('price', setPrice)}
            error={errors.price}
            keyboardType="decimal-pad"
            placeholder="0.00"
          />
          {!!currentPrice && (
            <Pressable onPress={() => field('price', setPrice)(currentPrice.toFixed(2))} style={{ alignSelf: 'flex-start' }}>
              <Text style={{ color: c.primary, fontWeight: '600' }}>Use today’s price ({formatMoney(currentPrice, currency)})</Text>
            </Pressable>
          )}
          <TextField
            label="Number of shares"
            value={quantity}
            onChangeText={field('quantity', setQuantity)}
            error={errors.quantity}
            keyboardType="decimal-pad"
            placeholder="e.g. 5"
          />
          <TextField
            label="Date"
            value={date}
            onChangeText={field('date', setDate)}
            error={errors.date}
            placeholder="YYYY-MM-DD"
            keyboardType="numbers-and-punctuation"
            maxLength={10}
          />
          <Button title="Save purchase" onPress={save} loading={saving} />
          <Button title="Cancel" variant="ghost" onPress={resetForm} disabled={saving} />
        </View>
      ) : (
        <Button title="Add another purchase" variant="secondary" icon="add" onPress={() => setAdding(true)} />
      )}
      {only && purchases !== null && purchases.length === 1 && !adding && (
        <Text style={{ color: c.textMuted, fontSize: 13 }}>Bought more? Add each purchase and we’ll work out your average cost.</Text>
      )}
    </View>
  );
}
