const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function formatMoney(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '—';
  return money.format(n);
}

/** "+$1.23" / "−$1.23" */
export function formatSignedMoney(n: number): string {
  if (Math.round(n * 100) === 0) n = 0;
  const sign = n > 0 ? '+' : n < 0 ? '−' : '';
  return `${sign}${money.format(Math.abs(n))}`;
}

/** "+1.23%" / "−1.23%" */
export function formatPercent(n: number): string {
  const sign = n > 0 ? '+' : n < 0 ? '−' : '';
  return `${sign}${Math.abs(n).toFixed(2)}%`;
}

export function formatQuantity(n: number): string {
  return Number(n).toLocaleString('en-US', { maximumFractionDigits: 6 });
}

/** Parse a user-typed price/quantity. Returns null for empty, NaN for invalid. */
export function parseNumber(text: string): number | null {
  const cleaned = text.replace(/[$,\s]/g, '');
  if (cleaned === '') return null;
  if (!/^\d*\.?\d+$|^\d+\.$/.test(cleaned)) return NaN;
  return Number(cleaned);
}

/** "Profit" / "Loss" / "Break-even" for a P/L amount (rounded to cents). */
export function plLabel(amount: number): 'Profit' | 'Loss' | 'Break-even' {
  const cents = Math.round(amount * 100);
  return cents > 0 ? 'Profit' : cents < 0 ? 'Loss' : 'Break-even';
}
