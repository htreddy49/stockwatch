import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { fetchQuotes, friendlyError, listItems } from './api';
import { quoteKey } from './rules';
import type { Quote, WatchlistItem } from './types';

const REFRESH_MS = 30_000;

export function useWatchlist() {
  const [items, setItems] = useState<WatchlistItem[] | null>(null);
  const [quotes, setQuotes] = useState<Record<string, Quote | null>>({});
  const [error, setError] = useState<string | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const itemsRef = useRef<WatchlistItem[]>([]);

  const loadQuotes = useCallback(async (list: WatchlistItem[]) => {
    const keys = [...new Set(list.map(quoteKey))];
    if (!keys.length) return;
    try {
      const { quotes: q, warning } = await fetchQuotes(keys);
      setQuotes((prev) => ({ ...prev, ...q }));
      setQuoteError(warning ?? null);
      setUpdatedAt(new Date());
    } catch (e) {
      setQuoteError(friendlyError(e));
    }
  }, []);

  const load = useCallback(async () => {
    try {
      const list = await listItems();
      itemsRef.current = list;
      setItems(list);
      setError(null);
      await loadQuotes(list);
    } catch (e) {
      setError(friendlyError(e));
      setItems((prev) => prev ?? []);
    }
  }, [loadQuotes]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  // Reload whenever the screen comes back into view (e.g. after adding/editing a stock),
  // then keep prices fresh while it stays visible and the app is in the foreground.
  useFocusEffect(
    useCallback(() => {
      load();
      const timer = setInterval(() => {
        if (AppState.currentState === 'active') loadQuotes(itemsRef.current);
      }, REFRESH_MS);
      return () => clearInterval(timer);
    }, [load, loadQuotes]),
  );

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') load();
    });
    return () => sub.remove();
  }, [load]);

  return { items, quotes, error, quoteError, refreshing, refresh, updatedAt };
}
