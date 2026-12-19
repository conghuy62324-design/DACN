/**
 * Tìm đường và tìm tên nơi cho bản đồ của trợ lý (T010). Tọa độ đi trong body POST, không lưu, không ghi log.
 * GraphHopper chỉ nghe 127.0.0.1; trình duyệt luôn đi qua backend.
 */
import http from 'node:http';
import { QueryTypes } from 'sequelize';
import { sequelize } from '../config/database.js';
import { HttpError } from '../utils/httpError.js';

const routerPort = () => Number(process.env.HUGO_ROUTER_PORT || 8989);

export interface Point { lat: number; lon: number }

export function parsePoint(value: any): Point | null {
  const lat = value?.lat, lon = value?.lon;
  if (typeof lat !== 'number' || typeof lon !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
  return { lat, lon };
}

function getJson(path: string): Promise<{ status: number; body: any }> {
  return new Promise((resolve, reject) => {
    const req = http.get({ host: '127.0.0.1', port: routerPort(), path, timeout: 8000 }, (res) => {
      const chunks: Buffer[] = [];
      let size = 0;
      res.on('data', (c: Buffer) => {
        size += c.length;
        if (size > 8_000_000) { req.destroy(new Error('too large')); return; }
        chunks.push(c);
      });
      res.on('end', () => {
        try { resolve({ status: res.statusCode || 0, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) }); }
        catch (error) { reject(error); }
      });
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
  });
}

type Lang = 'vi' | 'en' | 'ko' | 'zh' | 'ja';
const LOCALES: Record<Lang, string> = { vi: 'vi', en: 'en', ko: 'ko', zh: 'zh_CN', ja: 'ja' };

/** Loại rẽ của GraphHopper (sign) -> câu ngắn cho từng ngôn ngữ: [vi, en, ko, zh, ja]. */
const SIGNS: Record<number, [string, string, string, string, string]> = {
  [-98]: ['Quay đầu', 'Make a U-turn', '유턴', '掉头', 'Uターン'],
  [-8]: ['Quay đầu bên trái', 'Make a U-turn', '유턴', '向左掉头', 'Uターン'],
  [-7]: ['Đi giữ bên trái', 'Keep left', '왼쪽 유지', '靠左行驶', '左側を進む'],
  [-3]: ['Rẽ gắt sang trái', 'Turn sharp left', '급좌회전', '向左急转', '左に急カーブ'],
  [-2]: ['Rẽ trái', 'Turn left', '좌회전', '左转', '左に曲がる'],
  [-1]: ['Rẽ nhẹ sang trái', 'Turn slight left', '왼쪽 방향', '稍向左转', '左へ少し曲がる'],
  0: ['Đi thẳng', 'Continue', '직진', '直行', '直進'],
  1: ['Rẽ nhẹ sang phải', 'Turn slight right', '오른쪽 방향', '稍向右转', '右へ少し曲がる'],
  2: ['Rẽ phải', 'Turn right', '우회전', '右转', '右に曲がる'],
  3: ['Rẽ gắt sang phải', 'Turn sharp right', '급우회전', '向右急转', '右に急カーブ'],
  4: ['Bạn đã đến nơi', 'You have arrived', '목적지에 도착했습니다', '您已到达', '目的地に到着しました'],
  5: ['Điểm dừng', 'Waypoint', '경유지', '途经点', '経由地'],
  6: ['Vào vòng xuyến', 'Enter the roundabout', '회전교차로 진입', '进入环岛', 'ロータリーに入る'],
  7: ['Đi giữ bên phải', 'Keep right', '오른쪽 유지', '靠右行驶', '右側を進む'],
  8: ['Quay đầu bên phải', 'Make a U-turn', '유턴', '向右掉头', 'Uターン'],
};
const LANG_INDEX: Record<Lang, number> = { vi: 0, en: 1, ko: 2, zh: 3, ja: 4 };
const ONTO: Record<Lang, (action: string, street: string) => string> = {
  vi: (a, s) => `${a} vào ${s}`,
  en: (a, s) => `${a} onto ${s}`,
  ko: (a, s) => `${s} 쪽으로 ${a}`,
  zh: (a, s) => `${a}，进入${s}`,
  ja: (a, s) => `${s}方面へ、${a}`,
};
const EXIT: Record<Lang, (n: number) => string> = {
  vi: n => `ra ở lối thứ ${n}`, en: n => `take exit ${n}`, ko: n => `${n}번째 출구로 나가기`, zh: n => `从第${n}个出口驶出`, ja: n => `${n}番目の出口で出る`,
};

function stepText(lang: Lang, sign: number, street: string, fallback: string, exit?: number): string {
  const row = SIGNS[sign];
  if (!row) return fallback;
  const action = row[LANG_INDEX[lang]];
  if (sign === 4 || sign === 5) return action;
  const base = street && sign !== 0 ? ONTO[lang](action, street) : street && sign === 0 && lang === 'vi' ? `${action} trên ${street}` : action;
  return sign === 6 && exit ? `${base}, ${EXIT[lang](exit)}` : base;
}

export async function findRoute(body: any) {
  const from = parsePoint(body?.from), to = parsePoint(body?.to);
  const profile = body?.profile === 'car' ? 'car' : 'foot';
  const lang: Lang = ['vi', 'en', 'ko', 'zh', 'ja'].includes(body?.locale) ? body.locale : 'vi';
  if (!from || !to) throw new HttpError(400, 'Tọa độ không hợp lệ.', 'ROUTE_POINT_INVALID');
  const search = new URLSearchParams([
    ['point', `${from.lat},${from.lon}`], ['point', `${to.lat},${to.lon}`],
    ['profile', profile], ['points_encoded', 'false'], ['instructions', 'true'], ['locale', LOCALES[lang]],
  ]);
  let answer: { status: number; body: any };
  try { answer = await getJson(`/route?${search}`); }
  catch { throw new HttpError(503, 'Dịch vụ tìm đường chưa bật.', 'ROUTER_UNAVAILABLE'); }
  const path = answer.body?.paths?.[0];
  if (answer.status !== 200 || !path) throw new HttpError(422, 'Không tìm được đường giữa hai điểm này.', 'ROUTE_NOT_FOUND');
  return {
    profile,
    meters: Math.round(path.distance),
    seconds: Math.round(path.time / 1000),
    points: (path.points.coordinates as number[][]).map(([lon, lat]) => [lat, lon]),
    steps: ((path.instructions ?? []) as any[]).map(i => {
      const street = typeof i.street_name === 'string' ? i.street_name : '';
      return {
        sign: Number(i.sign) || 0,
        text: stepText(lang, Number(i.sign) || 0, street, String(i.text ?? ''), Number(i.exit_number) || undefined),
        street,
        meters: Math.round(i.distance),
        seconds: Math.round(i.time / 1000),
        from: i.interval?.[0] ?? 0,
        to: i.interval?.[1] ?? 0,
      };
    }),
  };
}

export async function findPlacesByName(body: any) {
  const text = typeof body?.q === 'string' ? body.q.trim().replace(/[\\%_]/g, ' ') : '';
  if (text.length < 2 || text.length > 100) throw new HttpError(400, 'Gõ từ 2 đến 100 ký tự.', 'PLACE_QUERY_INVALID');
  return sequelize.query<{ ten: string; lat: number; lon: number }>(
    `SELECT ten, lat, lon FROM (
       SELECT ten, lat, lon, 0 AS uu_tien FROM osm.moc WHERE loai <> 'duong' AND unaccent(lower(ten)) LIKE '%' || unaccent(lower($1)) || '%'
       UNION ALL
       SELECT ten, lat, lon, 1 FROM osm.poi WHERE ten <> '' AND unaccent(lower(ten)) LIKE '%' || unaccent(lower($1)) || '%'
     ) x ORDER BY (unaccent(lower(ten)) = unaccent(lower($1))) DESC, uu_tien, length(ten) LIMIT 6`,
    { bind: [text], type: QueryTypes.SELECT },
  );
}
