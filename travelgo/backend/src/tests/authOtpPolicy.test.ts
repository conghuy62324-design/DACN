import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateOtpCode, otpCodeHmac, otpCodeMatches, validOtpCode } from '../services/authOtpPolicy.js';
import { createSmtpOtpTransport, smtpConfigured } from '../services/authOtpMail.js';

const key = Buffer.alloc(32, 7);
test('OTP is six numeric digits and never embedded in stored HMAC', () => {
  for (let i = 0; i < 100; i++) {
    const code = generateOtpCode();
    assert.match(code, /^\d{6}$/);
    const digest = otpCodeHmac(key, 'challenge', 'account', 'login', code);
    assert.equal(digest.length, 32);
    assert.equal(digest.includes(Buffer.from(code)), false);
  }
});
test('HMAC is bound to challenge, account, purpose and code', () => {
  const digest = otpCodeHmac(key, 'challenge', 'account', 'login', '123456');
  assert.equal(otpCodeMatches(digest, otpCodeHmac(key, 'challenge', 'account', 'login', '123456')), true);
  for (const other of [
    otpCodeHmac(key, 'other', 'account', 'login', '123456'),
    otpCodeHmac(key, 'challenge', 'other', 'login', '123456'),
    otpCodeHmac(key, 'challenge', 'account', 'registration', '123456'),
    otpCodeHmac(key, 'challenge', 'account', 'password_reset', '123456'),
    otpCodeHmac(key, 'challenge', 'account', 'login', '123457')])
    assert.equal(otpCodeMatches(digest, other), false);
  assert.equal(otpCodeMatches(Buffer.alloc(31), digest), false);
});
test('OTP input rejects nonnumeric, short and overlong values', () => {
  assert.equal(validOtpCode('000000'), true);
  for (const value of ['12345', '1234567', '12345a', 123456, null]) assert.equal(validOtpCode(value), false);
});
test('mail transport fails closed without private SMTP configuration', () => {
  assert.equal(smtpConfigured({}), false);
  assert.throws(() => createSmtpOtpTransport({}), /AUTH_MAIL_UNCONFIGURED/);
});
