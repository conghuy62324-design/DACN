import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseVietnameseTravelDates, readVietnameseConversation, naturalQuestion, vietnamToday } from '../agent/vietnameseConversation.js';

const now = Date.parse('2026-11-29T03:00:00Z');
test('Vietnamese clock and yearless future dates', () => {
  assert.equal(vietnamToday(now), '2026-11-29');
  for (const message of ['30/11', '30-11', '30 thang11', 'ngay30/11'])
    assert.equal(parseVietnameseTravelDates(message, now).startDate, '2026-11-30', message);
  assert.deepEqual(parseVietnameseTravelDates('01/11', now).pendingYear, {day:1,month:11});
});
test('explicit dates, year crossing and invalid calendar dates', () => {
  for (const message of ['30/11/2026', '30-11-2026', '30.11.2026', '2026-11-30', '30 thang11 nam2026'])
    assert.equal(parseVietnameseTravelDates(message, now).startDate, '2026-11-30', message);
  assert.deepEqual(parseVietnameseTravelDates('31/12/2026 den 02/01/2027', now), {startDate:'2026-12-31',endDate:'2027-01-02'});
  assert.deepEqual(parseVietnameseTravelDates('31/12 den 02/01', now), {startDate:'2026-12-31',endDate:'2027-01-02'});
  assert.ok(parseVietnameseTravelDates('30/02/2026', now).error);
});
test('single date fills the pending end slot and duration fills one night', () => {
  assert.deepEqual(parseVietnameseTravelDates('01/12', now, '2026-11-30', 'endDate'), {endDate:'2026-12-01'});
  const read = readVietnameseConversation('2 ngay1 dem', {startDate:'2026-11-30'}, {}, {awaiting:'endDate'}, now);
  assert.match(read.interpretation.canonical, /2026-12-01/);
  const state = {};
  assert.match(naturalQuestion(state, {destinationCity:'Vũng Tàu',departureCity:'Hồ Chí Minh',adults:2,startDate:'2026-11-30'}, {}, now) || '', /ngày đi 2026-11-30/);
  assert.equal((state as any).awaiting, 'endDate');
});
test('three turn destination, party and yearless date keeps earlier slots', () => {
  const first=readVietnameseConversation('Tôi muốn đi Vũng Tàu',{}, {}, {},now);
  assert.match(first.interpretation.canonical,/Điểm đến: Vũng Tàu/);
  const second=readVietnameseConversation('2 người lớn',{destinationCity:'Vũng Tàu'}, {}, first.state,now);
  assert.match(second.interpretation.canonical,/Số người lớn: 2/);
  const third=readVietnameseConversation('30\/11',{destinationCity:'Vũng Tàu',adults:2}, {}, second.state,now);
  assert.match(third.interpretation.canonical,/Ngày bắt đầu: 2026-11-30/);
  assert.match(naturalQuestion(third.state,{destinationCity:'Vũng Tàu',adults:2,startDate:'2026-11-30'}, {},now)||'',/ngày đi 2026-11-30/);
});
test('past yearless date waits for explicit year, and departure date stays fixed on return reply', () => {
  const pending=readVietnameseConversation('01\/11',{}, {}, {},now);
  assert.deepEqual(pending.state.datesWithoutYear,{day:1,month:11});
  assert.equal((naturalQuestion(pending.state,{}, {},now)||'').includes('năm'),true);
  const confirmed=readVietnameseConversation('2027',{}, {},pending.state,now);
  assert.match(confirmed.interpretation.canonical,/2027-11-01/);
  const ret=readVietnameseConversation('01\/12',{startDate:'2026-11-30'}, {},{awaiting:'endDate'},now);
  assert.match(ret.interpretation.canonical,/Ngày kết thúc: 2026-12-01/);
  assert.doesNotMatch(ret.interpretation.canonical,/Ngày bắt đầu:/);
});
