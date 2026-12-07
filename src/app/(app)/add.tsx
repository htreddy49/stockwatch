import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { StockForm } from '@/components/StockForm';
import { Banner, Screen, Segmented, TextField } from '@/components/ui';
import { createItem, friendlyError, searchSymbols } from '@/lib/api';
import type { Market, SymbolMatch } from '@/lib/types';
import { radius, spacing, useColors } from '@/theme';

export default function AddStockScreen() {
  const c = useColors();
  const [market, setMarket] = useState<Market>('US');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SymbolMatch[]>([]);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<Pick<SymbolMatch, 'symbol' | 'exchange' | 'instrument_key'> & { name: string | null } | null>(null);

  // Search as the user types (debounced).
  useEffect(() => {
    const q = query.trim();
    if (!q) return;
    let alive = true;
    const t = setTimeout(async () => {
      setSearching(true);
      try {
        const r = await searchSymbols(q, market);
        if (alive) {
          setResults(r);
          setError(null);
        }
      } catch (e) {
        if (alive) setError(friendlyError(e));
      } finally {
        if (alive) setSearching(false);
      }
    }, 350);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [query, market]);

  if (picked) {
    return (
      <Screen>
        <StockForm
          symbol={picked.symbol}
          name={picked.name}
          exchange={picked.exchange}
          instrumentKey={picked.instrument_key}
          submitLabel="Add to watchlist"
          onSubmit={async (input) => {
            await createItem(input);
            router.back();
          }}
          footer={
            <Pressable onPress={() => setPicked(null)} style={{ alignSelf: 'center', padding: spacing.sm }}>
              <Text style={{ color: c.primary, fontWeight: '600' }}>Choose a different stock</Text>
            </Pressable>
          }
        />
      </Screen>
    );
  }

  const hasQuery = query.trim().length > 0;
  const shown = hasQuery ? results : [];
  const typed = query.trim().toUpperCase();
  // Typing a bare ticker only works for US stocks; Indian ones need the Upstox instrument key from search.
  const typedIsTicker = market === 'US' && /^[A-Z0-9.\-]{1,15}$/.test(typed) && !shown.some((r) => r.symbol === typed);

  return (
    <Screen>
      <Segmented
        value={market}
        onChange={(m) => {
          setMarket(m);
          setResults([]);
          setError(null);
        }}
        options={[
          { value: 'US', label: 'US stocks' },
          { value: 'IN', label: 'India (NSE/BSE)' },
        ]}
      />
      <TextField
        label="Find a stock"
        value={query}
        onChangeText={setQuery}
        placeholder={market === 'US' ? 'Company name or ticker, e.g. Apple or AAPL' : 'Company name or symbol, e.g. Reliance'}
        autoFocus
        autoCapitalize="characters"
        autoCorrect={false}
        returnKeyType="search"
      />
      {hasQuery && error && <Banner>{error}</Banner>}
      {hasQuery && searching && <ActivityIndicator color={c.primary} />}

      <View style={{ gap: spacing.sm }}>
        {shown.map((r) => (
          <Pressable
            key={r.instrument_key ?? r.symbol}
            onPress={() => setPicked({ symbol: r.symbol, name: r.name, exchange: r.exchange, instrument_key: r.instrument_key })}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: spacing.md,
              padding: spacing.md,
              borderRadius: radius.md,
              backgroundColor: c.surface,
              borderWidth: 1,
              borderColor: c.border,
              opacity: pressed ? 0.8 : 1,
            })}
          >
            <Text style={{ fontWeight: '800', fontSize: 16, color: c.text, minWidth: 64 }}>{r.symbol}</Text>
            <Text style={{ color: c.textMuted, flex: 1 }} numberOfLines={1}>
              {r.name}
            </Text>
            {r.exchange !== 'US' && <Text style={{ color: c.textMuted, fontSize: 12, fontWeight: '700' }}>{r.exchange}</Text>}
            <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
          </Pressable>
        ))}

        {!searching && typedIsTicker && (
          <Pressable onPress={() => setPicked({ symbol: typed, name: null, exchange: 'US', instrument_key: null })} style={{ padding: spacing.md }}>
            <Text style={{ color: c.primary, fontWeight: '600' }}>Use “{typed}” as the ticker</Text>
          </Pressable>
        )}
      </View>
    </Screen>
  );
}
