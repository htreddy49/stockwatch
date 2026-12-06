import assert from 'node:assert/strict';
import { test } from 'node:test';
import { activeTarget, distanceToTarget, isTargetHit, isUsMarketOpen, profitLoss, type Position } from './rules.ts';

const watching = (buy_target: number | null): Position => ({ status: 'watching', buy_target, buy_price: null, quantity: null, sell_target: null });
const owned = (buy_price: number, quantity: number, sell_target: number | null = null): Position => ({
  status: 'owned', buy_target: null, buy_price, quantity, sell_target,
});

test('watching: buy alert fires when the price drops to or below the target', () => {
  assert.equal(isTargetHit(watching(100), 101), false);
  assert.equal(isTargetHit(watching(100), 100), true);
  assert.equal(isTargetHit(watching(100), 95.5), true);
});

test('owned: sell alert fires when the price rises to or above the target', () => {
  assert.equal(isTargetHit(owned(80, 10, 120), 119.99), false);
  assert.equal(isTargetHit(owned(80, 10, 120), 120), true);
  assert.equal(isTargetHit(owned(80, 10, 120), 130), true);
});

test('owned without a sell target, and the other mode\'s leftover numbers, never alert', () => {
  assert.equal(activeTarget(owned(80, 10)), null);
  assert.equal(isTargetHit(owned(80, 10), 1), false);
  // An owned item that still has an old buy_target must not fire a buy alert.
  assert.equal(isTargetHit({ ...owned(80, 10, 200), buy_target: 150 }, 100), false);
  assert.equal(isTargetHit({ ...watching(50), sell_target: 60 }, 70), false);
});

test('bad prices never trigger', () => {
  assert.equal(isTargetHit(watching(100), 0), false);
  assert.equal(isTargetHit(watching(100), NaN), false);
});

test('profit and loss', () => {
  assert.deepEqual(profitLoss(owned(100, 10), 120), { amount: 200, percent: 20, cost: 1000, value: 1200 });
  const loss = profitLoss(owned(100, 4), 75)!;
  assert.equal(loss.amount, -100);
  assert.equal(loss.percent, -25);
  assert.equal(profitLoss(watching(100), 120), null);
});

test('distance to target is relative to the current price', () => {
  assert.equal(distanceToTarget(watching(90), 100), -10);
  assert.equal(distanceToTarget(owned(50, 1, 110), 100), 10);
});

test('US market hours, in New York time', () => {
  assert.equal(isUsMarketOpen(new Date('2026-12-07T14:30:00Z')), true); // Mon 09:30 EST
  assert.equal(isUsMarketOpen(new Date('2026-12-07T14:29:00Z')), false); // Mon 09:29 EST
  assert.equal(isUsMarketOpen(new Date('2026-12-07T20:59:00Z')), true); // Mon 15:59 EST
  assert.equal(isUsMarketOpen(new Date('2026-12-07T21:00:00Z')), false); // Mon 16:00 EST
  assert.equal(isUsMarketOpen(new Date('2026-07-06T13:30:00Z')), true); // Mon 09:30 EDT (summer)
  assert.equal(isUsMarketOpen(new Date('2026-12-06T16:00:00Z')), false); // Sunday
});
