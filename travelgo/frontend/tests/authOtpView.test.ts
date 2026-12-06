import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { OtpChallengeForm } from '../src/components/account/OtpChallengeForm.tsx';
import { AdminTeamPage } from '../src/pages/admin/AdminTeamPage.tsx';
import { OPERATIVE_ADMIN_PERMISSIONS, DEFERRED_ADMIN_PERMISSIONS } from '../src/services/adminTeamService.ts';
import { pendingOtp } from '../src/services/authService.ts';

test('pre-auth OTP response carries no authenticated session', () => {
  const pending = { challengeId: '123e4567-e89b-42d3-a456-426614174000', purpose: 'login',
    expiresAt: new Date(Date.now() + 300_000).toISOString(), resendAfterSeconds: 60 };
  assert.equal(pendingOtp(pending), true);
  assert.equal(pendingOtp({ ...pending, token: 'must-not-exist' }), false);
  assert.equal(pendingOtp({ ...pending, user: { id: 'must-not-exist' } }), false);
});
test('OTP view supports one-time-code autofill and expired state without storing a code', () => {
  const base = { challengeId: '123e4567-e89b-42d3-a456-426614174000', purpose: 'login' as const,
    resendAfterSeconds: 60 };
  const active = renderToStaticMarkup(React.createElement(OtpChallengeForm, { challenge: {
    ...base, expiresAt: new Date(Date.now() + 300_000).toISOString() }, onVerify: async () => {}, onResend: async () => {} }));
  assert.match(active, /autoComplete="one-time-code"|autoComplete="one-time-code"/i);
  assert.match(active, /maxLength="6"/i);
  const expired = renderToStaticMarkup(React.createElement(OtpChallengeForm, { challenge: {
    ...base, expiresAt: new Date(Date.now() - 1000).toISOString() }, onVerify: async () => {}, onResend: async () => {} }));
  assert.match(expired, /Mã đã hết hạn/);
  assert.match(expired, /Bắt đầu lại/);
});
test('AdminTeamPage exposes 8 operative permissions as active and marks 2 deferred permissions disabled', () => {
  assert.equal(OPERATIVE_ADMIN_PERMISSIONS.length, 8);
  assert.deepEqual([...DEFERRED_ADMIN_PERMISSIONS], ['MANAGE_TRAVEL_KNOWLEDGE', 'VIEW_AUDIT_LOGS']);
  const html = renderToStaticMarkup(React.createElement(AdminTeamPage));
  assert.match(html, /Quyền được cấp \(đang hoạt động\)/);
  assert.match(html, /Quyền tạm hoãn \(chưa mở cho ADMIN ủy quyền\)/);
  assert.match(html, /disabled=""[^>]*\/?><span>Quản lý kiến thức du lịch AI — Tạm hoãn/);
  assert.match(html, /disabled=""[^>]*\/?><span>Xem nhật ký toàn hệ thống — Tạm hoãn/);
});
test('recovery view describes conditional asynchronous delivery without confirming an email was sent', () => {
  const html = renderToStaticMarkup(React.createElement(OtpChallengeForm, { challenge: {
    challengeId: '123e4567-e89b-42d3-a456-426614174000', purpose: 'password_reset',
    expiresAt: new Date(Date.now() + 300_000).toISOString(), resendAfterSeconds: 60,
  }, onVerify: async () => {}, onResend: async () => {} }));
  assert.match(html, /Nếu địa chỉ đủ điều kiện/);
  assert.doesNotMatch(html, /mã 6 chữ số đã gửi/);
});
