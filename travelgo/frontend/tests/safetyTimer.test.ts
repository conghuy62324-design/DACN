import assert from 'node:assert/strict';
import {
  ARE_YOU_OK_TIMEOUT_MS, DEFAULT_WAIT_HOURS, PING_INTERVAL_MS, WAIT_HOURS, clampPingInterval, countdown, formatCountdown,
  isAreYouOkTimedOut, needAreYouOk, pingDue, pingOnEvent, resolveAreYouOk, shouldAskHome, shouldSuggestShorterWait,
} from '../src/components/hugo-local-ai/safetyLogic.ts';

let pass = 0;
const ok = (name: string, fn: () => void) => { fn(); pass++; console.log('PASS', name); };

ok('thời gian chờ: mặc định 24, chọn 24/12/6/3/1', () => {
  assert.equal(DEFAULT_WAIT_HOURS, 24);
  assert.deepEqual([...WAIT_HOURS], [24, 12, 6, 3, 1]);
});
ok('gợi ý ngắn hơn chỉ khi leo núi/biển + 24 giờ', () => {
  assert.equal(shouldSuggestShorterWait('nui_bien_dao', 24), true);
  assert.equal(shouldSuggestShorterWait('nui_bien_dao', 6), false);
  assert.equal(shouldSuggestShorterWait('pho', 24), false);
});
ok('đếm ngược', () => {
  const c = countdown(10_000_000 + 3_723_000, 10_000_000);
  assert.deepEqual([c.overdue, c.h, c.m, c.s], [false, 1, 2, 3]);
  assert.equal(formatCountdown(c), '01:02:03');
  const o = countdown(10_000_000, 10_000_000 + 61_000);
  assert.equal(o.overdue, true);
  assert.equal(formatCountdown(o), '-00:01:01');
  assert.equal(countdown(5, 5).overdue, false);
});
ok('nhắc "Bạn đã về chưa?"', () => {
  assert.equal(shouldAskHome('ACTIVE', 1000, 500), false);
  assert.equal(shouldAskHome('ACTIVE', 1000, 1500), true);
  assert.equal(shouldAskHome('OVERDUE_ASKED', 1000, 500), true);
  assert.equal(shouldAskHome('SAFE', 1000, 1500), false);
  assert.equal(shouldAskHome('COMPLETED', 1000, 1500), false);
});
ok('chu kỳ ping 5–10 phút', () => {
  assert.equal(clampPingInterval(60_000), 5 * 60_000);
  assert.equal(clampPingInterval(20 * 60_000), 10 * 60_000);
  assert.equal(clampPingInterval(7 * 60_000), 7 * 60_000);
  const base = { hiking: true, status: 'ACTIVE', visible: true };
  assert.equal(pingDue({ ...base, lastPingMs: null, nowMs: 1 }), true);
  assert.equal(pingDue({ ...base, lastPingMs: 0, nowMs: PING_INTERVAL_MS - 1 }), false);
  assert.equal(pingDue({ ...base, lastPingMs: 0, nowMs: PING_INTERVAL_MS }), true);
  assert.equal(pingDue({ ...base, hiking: false, lastPingMs: null, nowMs: 1 }), false);
  assert.equal(pingDue({ ...base, visible: false, lastPingMs: null, nowMs: 1 }), false);
  assert.equal(pingDue({ ...base, status: 'SAFE', lastPingMs: null, nowMs: 1 }), false);
  assert.equal(pingDue({ ...base, status: 'NOTIFIED_RELATIVES', lastPingMs: 0, nowMs: PING_INTERVAL_MS }), true);
});
ok('ping khi online / mở lại trang, không ping chuyến đã đóng', () => {
  for (const e of ['online', 'visible', 'load'] as const) {
    assert.equal(pingOnEvent(e, 'ACTIVE'), true);
    assert.equal(pingOnEvent(e, 'NOTIFIED_RELATIVES'), true);
    assert.equal(pingOnEvent(e, 'COMPLETED'), false);
  }
});
ok('hộp "Bạn ổn không?" hiện khi quá giờ/báo động, không hiện khi đã đóng', () => {
  assert.equal(needAreYouOk('ACTIVE', 1000, 500), false);
  assert.equal(needAreYouOk('ACTIVE', 1000, 1500), true);
  assert.equal(needAreYouOk('RESCUE_SENT', 1000, 500), true);
  assert.equal(needAreYouOk('SAFE', 1000, 1500), false);
});
ok('quy tắc 5 phút: chỉ [Tôi an toàn] tắt, còn lại giữ báo động và vẫn ping', () => {
  assert.equal(ARE_YOU_OK_TIMEOUT_MS, 300_000);
  assert.deepEqual(resolveAreYouOk('safe'), { sendSafe: true, keepAlarm: false, keepPinging: false });
  for (const a of ['help', 'timeout', null] as const) {
    assert.deepEqual(resolveAreYouOk(a), { sendSafe: false, keepAlarm: true, keepPinging: true });
  }
  assert.equal(isAreYouOkTimedOut(0, ARE_YOU_OK_TIMEOUT_MS - 1), false);
  assert.equal(isAreYouOkTimedOut(0, ARE_YOU_OK_TIMEOUT_MS), true);
});
ok('có mạng lại không tự tắt báo động', () => {
  // mô phỏng: báo động + online → ping, hộp hiện, chưa bấm gì thì vẫn báo động
  const status = 'NOTIFIED_RELATIVES';
  assert.equal(pingOnEvent('online', status), true);
  assert.equal(needAreYouOk(status, 0, 1), true);
  assert.equal(resolveAreYouOk('timeout').keepAlarm, true);
});
console.log(`${pass} tests passed`);
