export type Currency = 'USD' | 'INR';

const formatters: Record<Currency, Intl.NumberFormat> = {
  USD: new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 }),
  INR: new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2 }),
};

/** "$1,234.50" / "₹1,23,456.50" */
export function formatMoney(n: number | null | undefined, currency: Currency = 'USD'): string {
  if (n == null || !Number.isFinite(n)) return '—';
  return formatters[currency].format(n);
}

/** "+$1.23" / "−₹1.23" */
export function formatSignedMoney(n: number, currency: Currency = 'USD'): string {
  if (Math.round(n * 100) === 0) n = 0;
  const sign = n > 0 ? '+' : n < 0 ? '−' : '';
  return `${sign}${formatters[currency].format(Math.abs(n))}`;
}

/** "$" / "₹", for input prefixes. */
export function currencySymbol(currency: Currency = 'USD'): string {
  return currency === 'INR' ? '₹' : '$';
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
  const cleaned = text.replace(/[$₹,\s]/g, '');
  if (cleaned === '') return null;
  if (!/^\d*\.?\d+$|^\d+\.$/.test(cleaned)) return NaN;
  return Number(cleaned);
}

/** "Profit" / "Loss" / "Break-even" for a P/L amount (rounded to cents/paise). */
export function plLabel(amount: number): 'Profit' | 'Loss' | 'Break-even' {
  const cents = Math.round(amount * 100);
  return cents > 0 ? 'Profit' : cents < 0 ? 'Loss' : 'Break-even';
}
