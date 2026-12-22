/**
 * Dự báo thời tiết theo ngày và theo buổi cho các điểm đến của HuGo, lấy từ Open-Meteo (miễn phí, không cần API key).
 * - Chỉ đọc, giới hạn kích thước phản hồi, có timeout và cache ngắn để không gọi lặp.
 * - Tắt bằng WEATHER_PROVIDER=off (ví dụ khi chạy offline); khi tắt hoặc lỗi, nơi gọi tự quay về tư vấn theo mùa.
 */
import { externalJson } from './externalJson.js';

export type DayPart = 'sang' | 'chieu' | 'toi';
export type PartWeather = { part: DayPart; code: number; summary: string; temp: number; rainProbability: number; rainMm: number };
export type DailyWeather = {
  date: string; // YYYY-MM-DD theo giờ Việt Nam
  code: number;
  summary: string;
  tMin: number;
  tMax: number;
  feelsMin: number;
  feelsMax: number;
  rainProbability: number | null;
  rainMm: number;
  windMaxKmh: number;
  gustMaxKmh: number;
  uvMax: number | null;
  sunrise?: string; // HH:mm
  sunset?: string;
  parts: PartWeather[];
};
export type CityForecast = { city: string; fetchedAt: string; days: DailyWeather[] };

/** Tọa độ trung tâm, khóa là catalogName trong vietnam.ts. */
const COORDS: Record<string, [number, number]> = {
  'Hà Nội': [21.0285, 105.8542],
  'Hạ Long': [20.9516, 107.0794],
  'Sa Pa': [22.3364, 103.8438],
  'Sapa': [22.3364, 103.8438],
  'Đà Nẵng': [16.0544, 108.2022],
  'Hội An': [15.8801, 108.338],
  'Huế': [16.4637, 107.5909],
  'Đà Lạt': [11.9404, 108.4583],
  'Quy Nhơn': [13.782, 109.2196],
  'Nha Trang': [12.2388, 109.1967],
  'Thành phố Hồ Chí Minh': [10.7769, 106.7009],
  'Hồ Chí Minh': [10.7769, 106.7009],
  'Phú Quốc': [10.2899, 103.984],
  'Vũng Tàu': [10.346, 107.0843],
};
export const COASTAL_CITIES = new Set(['Hạ Long', 'Đà Nẵng', 'Hội An', 'Quy Nhơn', 'Nha Trang', 'Phú Quốc', 'Vũng Tàu']);
export const HIGHLAND_CITIES = new Set(['Sa Pa', 'Sapa', 'Đà Lạt']);
export const FORECAST_DAYS = 16;

export const weatherEnabled = () => String(process.env.WEATHER_PROVIDER || 'open-meteo').toLowerCase() !== 'off';
export const hasWeatherCoords = (city?: string) => !!city && !!COORDS[city];

/** Mã thời tiết WMO → mô tả tiếng Việt. */
export function describeWeatherCode(code: number): string {
  if (code === 0) return 'Trời quang, nắng';
  if (code === 1) return 'Nắng, ít mây';
  if (code === 2) return 'Có mây, nắng gián đoạn';
  if (code === 3) return 'Nhiều mây, âm u';
  if (code === 45 || code === 48) return 'Có sương mù';
  if (code >= 51 && code <= 57) return 'Mưa phùn';
  if (code === 61 || code === 80) return 'Mưa nhẹ';
  if (code === 63 || code === 81) return 'Mưa vừa';
  if (code === 65 || code === 82) return 'Mưa to';
  if (code === 66 || code === 67) return 'Mưa lạnh';
  if (code >= 71 && code <= 77) return 'Có tuyết/băng giá';
  if (code === 85 || code === 86) return 'Mưa tuyết';
  if (code >= 95) return 'Dông, sét';
  return 'Thời tiết thay đổi';
}
/** Độ "xấu" của mã thời tiết để chọn mã đại diện cho một buổi. */
const severity = (code: number) => (code >= 95 ? 9 : code === 65 || code === 82 ? 8 : code === 63 || code === 81 ? 7 : code >= 61 ? 6 : code >= 51 ? 5 : code === 45 || code === 48 ? 4 : code);

/** Ngày hôm nay theo giờ Việt Nam (UTC+7), dạng YYYY-MM-DD. */
export function vnToday(now = new Date()): string {
  return new Date(now.getTime() + 7 * 3600_000).toISOString().slice(0, 10);
}

const PART_HOURS: Record<DayPart, [number, number]> = { sang: [6, 11], chieu: [12, 17], toi: [18, 22] };

const TTL_MS = 30 * 60_000;
const cache = new Map<string, { at: number; value: CityForecast }>();
export const clearWeatherCache = () => cache.clear();

export async function getCityForecast(city: string, opts: { fetcher?: typeof fetch; signal?: AbortSignal; timeoutMs?: number; now?: Date } = {}): Promise<CityForecast | null> {
  if (!weatherEnabled()) return null;
  const coords = COORDS[city];
  if (!coords) return null;
  const now = opts.now || new Date();
  const hit = cache.get(city);
  if (hit && now.getTime() - hit.at < TTL_MS) return hit.value;

  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.searchParams.set('latitude', String(coords[0]));
  url.searchParams.set('longitude', String(coords[1]));
  url.searchParams.set('daily', 'weather_code,temperature_2m_max,temperature_2m_min,apparent_temperature_max,apparent_temperature_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,wind_gusts_10m_max,uv_index_max,sunrise,sunset');
  url.searchParams.set('hourly', 'temperature_2m,precipitation_probability,precipitation,weather_code');
  url.searchParams.set('timezone', 'Asia/Ho_Chi_Minh');
  url.searchParams.set('forecast_days', String(FORECAST_DAYS));

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 4000);
  const onAbort = () => controller.abort();
  opts.signal?.addEventListener('abort', onAbort, { once: true });
  try {
    const json = await externalJson(opts.fetcher || fetch, url.toString(), { signal: controller.signal, headers: { accept: 'application/json' } }, 400_000);
    const value = parseForecast(city, json, now);
    if (!value) return null;
    cache.set(city, { at: now.getTime(), value });
    return value;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener('abort', onAbort);
  }
}

const num = (v: unknown, fallback = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const hhmm = (v: unknown) => (typeof v === 'string' && /T\d{2}:\d{2}/.test(v) ? v.slice(11, 16) : undefined);

/** Ghép dữ liệu ngày và theo giờ (gộp thành sáng/chiều/tối). Tách riêng để test. */
export function parseForecast(city: string, json: any, now = new Date()): CityForecast | null {
  const d = json?.daily;
  if (!d || !Array.isArray(d.time)) return null;
  const h = json?.hourly;
  const byDate = new Map<string, { hour: number; temp: number; prob: number; rain: number; code: number }[]>();
  if (h && Array.isArray(h.time)) {
    h.time.forEach((t: string, i: number) => {
      if (typeof t !== 'string' || t.length < 13) return;
      const date = t.slice(0, 10), hour = Number(t.slice(11, 13));
      const list = byDate.get(date) || [];
      list.push({ hour, temp: num(h.temperature_2m?.[i]), prob: num(h.precipitation_probability?.[i]), rain: num(h.precipitation?.[i]), code: num(h.weather_code?.[i]) });
      byDate.set(date, list);
    });
  }
  const days: DailyWeather[] = d.time.map((date: string, i: number) => {
    const code = num(d.weather_code?.[i]);
    const prob = d.precipitation_probability_max?.[i];
    const uv = d.uv_index_max?.[i];
    const hours = byDate.get(String(date)) || [];
    const parts: PartWeather[] = [];
    for (const part of Object.keys(PART_HOURS) as DayPart[]) {
      const [a, b] = PART_HOURS[part];
      const xs = hours.filter((x) => x.hour >= a && x.hour <= b);
      if (!xs.length) continue;
      const worst = xs.reduce((m, x) => (severity(x.code) > severity(m.code) ? x : m), xs[0]);
      parts.push({
        part,
        code: worst.code,
        summary: describeWeatherCode(worst.code),
        temp: Math.round(xs.reduce((s, x) => s + x.temp, 0) / xs.length),
        rainProbability: Math.round(Math.max(...xs.map((x) => x.prob))),
        rainMm: Math.round(xs.reduce((s, x) => s + x.rain, 0) * 10) / 10,
      });
    }
    return {
      date: String(date),
      code,
      summary: describeWeatherCode(code),
      tMin: Math.round(num(d.temperature_2m_min?.[i])),
      tMax: Math.round(num(d.temperature_2m_max?.[i])),
      feelsMin: Math.round(num(d.apparent_temperature_min?.[i], num(d.temperature_2m_min?.[i]))),
      feelsMax: Math.round(num(d.apparent_temperature_max?.[i], num(d.temperature_2m_max?.[i]))),
      rainProbability: typeof prob === 'number' ? Math.round(prob) : null,
      rainMm: Math.round(num(d.precipitation_sum?.[i]) * 10) / 10,
      windMaxKmh: Math.round(num(d.wind_speed_10m_max?.[i])),
      gustMaxKmh: Math.round(num(d.wind_gusts_10m_max?.[i], num(d.wind_speed_10m_max?.[i]))),
      uvMax: typeof uv === 'number' ? Math.round(uv) : null,
      sunrise: hhmm(d.sunrise?.[i]),
      sunset: hhmm(d.sunset?.[i]),
      parts,
    };
  }).filter((x: DailyWeather) => /^\d{4}-\d{2}-\d{2}$/.test(x.date));
  return days.length ? { city, fetchedAt: now.toISOString(), days } : null;
}
