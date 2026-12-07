import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatMoney, formatPercent, formatSignedMoney, parseNumber } from './format.ts';

test('parseNumber accepts what people type', () => {
  assert.equal(parseNumber(''), null);
  assert.equal(parseNumber('  '), null);
  assert.equal(parseNumber('123.45'), 123.45);
  assert.equal(parseNumber('$1,234.5'), 1234.5);
  assert.equal(parseNumber('.5'), 0.5);
  assert.equal(parseNumber('10.'), 10);
  assert.ok(Number.isNaN(parseNumber('abc')));
  assert.ok(Number.isNaN(parseNumber('1.2.3')));
  assert.ok(Number.isNaN(parseNumber('-5')));
});

test('formatting', () => {
  assert.equal(formatMoney(1234.5), '$1,234.50');
  assert.equal(formatMoney(null), '—');
  assert.equal(formatSignedMoney(12.3), '+$12.30');
  assert.equal(formatSignedMoney(-12.3), '−$12.30');
  assert.equal(formatPercent(-1.234), '−1.23%');
  assert.equal(formatPercent(0), '0.00%');
});

test('rupee formatting uses Indian digit grouping', () => {
  assert.equal(formatMoney(123456.5, 'INR'), '₹1,23,456.50');
  assert.equal(formatSignedMoney(-50, 'INR'), '−₹50.00');
  assert.equal(parseNumber('₹1,23,456.5'), 123456.5);
});

test('plLabel and zero handling', async () => {
  const { plLabel } = await import('./format.ts');
  assert.equal(plLabel(0.001), 'Break-even');
  assert.equal(plLabel(-0.004), 'Break-even');
  assert.equal(plLabel(0.01), 'Profit');
  assert.equal(plLabel(-5), 'Loss');
  assert.equal(formatSignedMoney(-0.001), '$0.00');
});
