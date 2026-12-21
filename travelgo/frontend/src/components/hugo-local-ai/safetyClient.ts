/**
 * Gọi API an toàn du lịch (T025, hợp đồng mục 1 và 6). Dùng fetch trực tiếp, không in SĐT/GPS ra console.
 */
import type { RiskLevel, WaitHours } from './safetyLogic';

export interface EmergencyContact { ten: string; sdt: string; quanHe: string; dongY: boolean }
export interface ConsentShare { enabled: boolean; ageOrConditions?: string }
export interface EmergencyMe {
  phoneVerified: boolean; emergencyLocked: boolean; accountLocked: boolean; openRequestId: string | null;
  usedToday: number; maxPerDay: number; trust: { score: number; label: string };
  consentShare: ConsentShare; contacts: EmergencyContact[];
}
export interface TripContact { ten: string; sdt: string; dongY: boolean }
export interface CreateTripInput {
  diDau: string; loTrinh: string; veTruoc: string; mucRuiRo: RiskLevel; thoiGianCho: WaitHours;
  contacts: TripContact[]; lastPos?: { lat: number; lon: number };
}
export interface SafetyTrip {
  id: string; token?: string; diDau: string; loTrinh: string; veTruoc: string; mucRuiRo: RiskLevel;
  thoiGianCho: number; trangThai: string; viTriCuoi?: { lat: number; lon: number; at: string } | null;
  batDau?: string;
}
export interface TripSummary { quangDuongKm: number; thoiGianPhut: number; diemDaQua: string[] }
export interface RelativeInfo {
  tenKhach: string; sdtKhach: string; viTriCuoi: { lat: number; lon: number; at: string } | null;
  loTrinh: string; veTruoc: string; diDau: string; trangThai: string;
}

export class SafetyError extends Error {
  constructor(message: string, public code?: string, public status?: number) { super(message); }
}

async function call<T>(method: string, path: string, body?: unknown, auth = true): Promise<T> {
  const token = auth ? localStorage.getItem('travelgo_token') : null;
  const response = await fetch(`/api/ai-local/${path}`, {
    method,
    headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data || data.ok === false) {
    throw new SafetyError(data?.message || 'Chưa gửi được. Kiểm tra mạng rồi thử lại nhé.', data?.code, response.status);
  }
  return data as T;
}

export const EmergencyApi = {
  me: () => call<{ ok: true } & EmergencyMe>('GET', 'emergency/me'),
  saveProfile: (consentShare: ConsentShare, contacts: EmergencyContact[]) => call<{ ok: true }>('PUT', 'emergency/profile', { consentShare, contacts }),
};

export const SafetyApi = {
  create: (input: CreateTripInput) => call<{ ok: true; id: string; token: string }>('POST', 'safety/trips', input),
  mine: () => call<{ ok: true; trips: SafetyTrip[] }>('GET', 'safety/trips/mine'),
  ping: (id: string, lat: number, lon: number, batteryPct?: number) => call<{ ok: true; trangThai?: string }>('POST', `safety/trips/${encodeURIComponent(id)}/ping`, { lat, lon, ...(batteryPct != null ? { batteryPct } : {}) }),
  safe: (id: string) => call<{ ok: true }>('POST', `safety/trips/${encodeURIComponent(id)}/safe`, {}),
  needHelp: (id: string) => call<{ ok: true }>('POST', `safety/trips/${encodeURIComponent(id)}/need-help`, {}),
  complete: (id: string) => call<{ ok: true } & Partial<TripSummary>>('POST', `safety/trips/${encodeURIComponent(id)}/complete`, {}),
};

/** Trang người thân: không cần đăng nhập, theo token. */
export const RelativeApi = {
  get: (token: string) => call<{ ok: true } & RelativeInfo>('GET', `safety/relative/${encodeURIComponent(token)}`, undefined, false),
  safe: (token: string) => call<{ ok: true }>('POST', `safety/relative/${encodeURIComponent(token)}/safe`, {}, false),
  rescue: (token: string) => call<{ ok: true }>('POST', `safety/relative/${encodeURIComponent(token)}/rescue`, {}, false),
};

export function getPosition(timeoutMs = 10_000): Promise<{ lat: number; lon: number } | null> {
  return new Promise(resolve => {
    if (!('geolocation' in navigator)) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      p => resolve({ lat: p.coords.latitude, lon: p.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 30_000 },
    );
  });
}

export async function batteryPct(): Promise<number | undefined> {
  try {
    const nav = navigator as Navigator & { getBattery?: () => Promise<{ level: number }> };
    const b = await nav.getBattery?.();
    return b ? Math.round(b.level * 100) : undefined;
  } catch { return undefined; }
}
