import { User } from '../types';
import { api } from './api';

interface AuthResult {
  user: User;
  token: string;
}
export interface PendingOtp { challengeId: string; purpose: 'registration' | 'login'; expiresAt: string; resendAfterSeconds: number }
export const pendingOtp = (v: any): v is PendingOtp => v && typeof v.challengeId === 'string' &&
  ['registration', 'login'].includes(v.purpose) && Number.isFinite(Date.parse(v.expiresAt)) &&
  Number.isInteger(v.resendAfterSeconds) && v.resendAfterSeconds >= 0 && v.user === undefined && v.token === undefined;
function otpChallenge(value: any, purpose: string) {
  if (!value || typeof value.challengeId !== 'string' || !/^[a-f0-9-]{36}$/i.test(value.challengeId) ||
      value.purpose !== purpose || !Number.isFinite(Date.parse(value.expiresAt)) ||
      !Number.isInteger(value.resendAfterSeconds) || value.resendAfterSeconds < 0 || value.token !== undefined)
    throw Error('Phản hồi mã xác thực không hợp lệ.');
  return value;
}
function authResult(value: any): AuthResult | PendingOtp {
  if (pendingOtp(value)) return value;
  if (value && typeof value.token === 'string' && value.token.length > 20 &&
      typeof value.user?.id === 'string' && typeof value.user?.email === 'string' &&
      Array.isArray(value.user?.roles)) return value as AuthResult;
  throw Error('Phản hồi xác thực không hợp lệ.');
}

export const AuthService = {
  async login(email: string, password: string): Promise<AuthResult | PendingOtp> {
    const response: any = await api.post('/auth/login', { email, password });
    return authResult(response.data);
  },

  async register(input: { fullName: string; email: string; password: string; phone?: string }): Promise<AuthResult | PendingOtp> {
    const response: any = await api.post('/auth/register', input);
    return authResult(response.data);
  },

  async verifyLogin(challengeId: string, code: string): Promise<AuthResult> {
    const response: any = await api.post('/auth/login/verify', { challengeId, code });
    const value = authResult(response.data);
    if (pendingOtp(value)) throw Error('Chưa hoàn tất OTP đăng nhập.');
    return value;
  },
  async verifyRegistration(challengeId: string, code: string): Promise<void> {
    await api.post('/auth/register/verify', { challengeId, code });
  },
  async requestRegistrationVerification(email: string, password: string): Promise<PendingOtp> {
    const response: any = await api.post('/auth/register/verification', { email, password });
    return otpChallenge(response.data, 'registration');
  },
  async resendOtp(challengeId: string, purpose: PendingOtp['purpose']): Promise<PendingOtp> {
    const response: any = await api.post('/auth/otp/resend', { challengeId, purpose });
    return otpChallenge(response.data, purpose);
  },
  async forgotPassword(email: string): Promise<{ accepted: boolean; challengeId: string }> {
    const response: any = await api.post('/auth/password/forgot', { email });
    return response.data;
  },
  async verifyPasswordReset(challengeId: string, code: string): Promise<{ grantId: string; resetAuthorization: string }> {
    const response: any = await api.post('/auth/password/reset/verify', { challengeId, code });
    return response.data;
  },
  async resetPassword(grantId: string, resetAuthorization: string, newPassword: string): Promise<void> {
    await api.post('/auth/password/reset', { grantId, resetAuthorization, newPassword });
  },

  async me(): Promise<User> {
    const response: any = await api.get('/auth/me');
    return response.data;
  },

  async getProfileExtras(): Promise<{ bio: string; gender: string; birthDate: string; coverUrl: string }> {
    const response: any = await api.get('/auth/profile/extras');
    return response.data || { bio: '', gender: '', birthDate: '', coverUrl: '/images/travel/hue-1920.webp' };
  },

  async updateProfile(payload: {
    fullName?: string;
    phone?: string;
    avatarUrl?: string;
    bio?: string;
    gender?: string;
    birthDate?: string;
    coverUrl?: string;
  }): Promise<{ user: User; extras: { bio: string; gender: string; birthDate: string; coverUrl: string } }> {
    const response: any = await api.put('/auth/profile', payload);
    return response.data;
  },
};
