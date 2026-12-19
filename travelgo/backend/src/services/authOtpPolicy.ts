import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';

export type OtpPurpose = 'registration' | 'login' | 'password_reset';
export const generateOtpCode = () => randomInt(0, 1_000_000).toString().padStart(6, '0');
export const validOtpCode = (value: unknown): value is string => typeof value === 'string' && /^\d{6}$/.test(value);
export function otpCodeHmac(key: Buffer, id: string, userId: string, purpose: OtpPurpose, code: string): Buffer {
  return createHmac('sha256', key).update('code\0').update(`${id}:${userId}:${purpose}:${code}`).digest();
}
export function otpCodeMatches(stored: Buffer, candidate: Buffer): boolean {
  return stored.length === 32 && candidate.length === 32 && timingSafeEqual(stored, candidate);
}
