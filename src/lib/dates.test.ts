import assert from 'node:assert/strict';
import { test } from 'node:test';
import { today, validateDate } from './dates.ts';

test('today is YYYY-MM-DD', () => {
  assert.match(today(), /^\d{4}-\d{2}-\d{2}$/);
});

test('validateDate', () => {
  assert.equal(validateDate('2026-03-15'), null);
  assert.equal(validateDate(today()), null);
  assert.equal(validateDate('2024-02-29'), null); // leap day
  assert.match(validateDate('2025-02-29')!, /doesn’t exist/);
  assert.match(validateDate('2026-13-01')!, /doesn’t exist/);
  assert.match(validateDate('15/03/2026')!, /format/);
  assert.match(validateDate('2999-01-01')!, /future/);
  assert.match(validateDate('1850-01-01')!, /too far back/);
});
