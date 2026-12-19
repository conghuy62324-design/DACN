import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { LocalVerifiedHistoryStore } from '../agent/verifiedHistory.js';

test('accepted user messages renew the 15 minute window; polling does not', () => {
  let now = 1_800_000_000_000;
  const store = new LocalVerifiedHistoryStore(() => now);
  try {
    const first = store.begin('synthetic-owner', {action:'start',requestId:randomUUID()}, 'Xin chào', undefined, true);
    const m1 = first.metadata(); first.finish();
    now += 899_000;
    assert.equal(store.stats().sessions, 1);
    const second = store.begin('synthetic-owner', {action:'continue',id:m1.id,revision:m1.revision,requestId:randomUUID()}, 'Tôi muốn đi Vũng Tàu', undefined, true);
    const m2 = second.metadata(); second.finish();
    assert.equal(Date.parse(m2.expiresAt), now + 900_000);
    now += 899_000;
    assert.equal(store.stats().sessions, 1);
    now += 1_000;
    assert.equal(store.stats().sessions, 0);
    assert.throws(() => store.begin('synthetic-owner', {action:'continue',id:m2.id,revision:m2.revision,requestId:randomUUID()}, '30/11'));
  } finally { store.dispose(); }
});
