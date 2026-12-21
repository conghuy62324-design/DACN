/**
 * Lệnh nói/gõ khi đang dẫn đường (T024). Khớp ở client, không gửi lên máy chủ.
 * vi/en bỏ dấu rồi so; ko/zh/ja giữ nguyên chữ.
 */
export type NavLang = 'vi' | 'en' | 'ko' | 'zh' | 'ja';
export type NavCommand =
  | { type: 'remaining' }
  | { type: 'mode'; mode: 'foot' | 'motorbike' | 'car' }
  | { type: 'stop' }
  | { type: 'other' };

const fold = (text: string, lang: NavLang) => {
  const lower = text.toLowerCase().trim();
  return lang === 'vi' || lang === 'en' ? lower.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd') : lower;
};

interface Rules { other: RegExp; stop: RegExp; foot: RegExp; motorbike: RegExp; car: RegExp; remaining: RegExp }
const RULES: Record<NavLang, Rules> = {
  vi: {
    other: /(di|den|toi|qua) (cho|quan|noi|nha hang) khac|(quan|cho|nha hang|noi|dia diem) khac|chon lai|doi quan|doi cho/,
    stop: /^(thoi|tat|huy|thoat)( roi| di| nhe| nha)?$|dung (dan duong|chi duong|lai|di)|tat (dan duong|chi duong|ban do)|ket thuc|huy (dan duong|chi duong)|khong di nua|dong ban do|thoi (khong|dung|di)\b/,
    foot: /di bo|bo hanh/,
    motorbike: /xe may|xe ga|\bmoto\b/,
    car: /o to|\boto\b|xe hoi|xe 4 cho|taxi/,
    remaining: /con bao (xa|lau|nhieu)|bao (xa|lau) nua|may (phut|km|cay so|met)|bao gio (toi|den)|khi nao (toi|den)|con may/,
  },
  en: {
    other: /(another|different|other|somewhere else|something else) (place|restaurant|spot|one|location)|somewhere else|go elsewhere/,
    stop: /\b(stop|cancel|quit|exit|end)\b|that'?s enough|never ?mind/,
    foot: /\b(walk|walking|on foot)\b/,
    motorbike: /\b(motorbike|motorcycle|scooter|bike|moped)\b/,
    car: /\b(car|driving|drive|taxi)\b/,
    remaining: /how (far|long|much (longer|further|farther|time))|\beta\b|time left|distance left|still to go|when (will|do) (i|we) (arrive|get there)/,
  },
  ko: {
    other: /다른 (곳|가게|식당|장소|데)|딴 (곳|데)/,
    stop: /중지|그만|종료|취소|멈춰|끄기|꺼 줘|꺼줘|안내 (끝|종료)/,
    foot: /도보|걸어서|걸어가|걷기/,
    motorbike: /오토바이|스쿠터|바이크/,
    car: /자동차|승용차|차로|운전|택시/,
    remaining: /얼마나 (남|걸|더)|몇 분|몇 킬로|거리|남았/,
  },
  zh: {
    other: /别的(地方|店|餐厅|馆子)|其他(地方|店|餐厅)|换(一)?(家|个地方)|另一家/,
    stop: /停止|结束|取消|不用了|关闭导航|退出|不去了/,
    foot: /步行|走路|走着/,
    motorbike: /摩托|电动车|骑车|电瓶车/,
    car: /开车|汽车|驾车|打车|出租车/,
    remaining: /还有多(远|久|少)|多长时间|还要多久|要多久|还要走多久|剩多少/,
  },
  ja: {
    other: /(他|ほか|別)の(場所|店|お店|レストラン|ところ)/,
    stop: /停止|止め|やめ|終了|キャンセル|ストップ|ナビを(切|終)/,
    foot: /徒歩|歩き|歩いて/,
    motorbike: /バイク|原付|スクーター/,
    car: /車|クルマ|自動車|タクシー/,
    remaining: /あと(どれ|何|どのくらい)|どのくらい|どれくらい|残り|距離/,
  },
};

/** Trả lệnh nếu câu nói khớp, không thì null. Thứ tự: đi chỗ khác, dừng, đổi phương tiện, còn bao xa. */
export function parseNavCommand(text: string, lang: NavLang): NavCommand | null {
  const input = fold(text, lang);
  if (!input) return null;
  if (lang === 'vi' && /^dừng( lại| đi| nhé)?[\s.!]*$/i.test(text.trim())) return { type: 'stop' };
  const r = RULES[lang] ?? RULES.vi;
  if (r.other.test(input)) return { type: 'other' };
  const modeWord = /(doi|chuyen|sang|bang|switch|change|use|go by|by|変|바꿔|바꾸|으로|换|改|切り替|にし|で行)/;
  if (r.stop.test(input) && !(r.foot.test(input) || r.motorbike.test(input) || r.car.test(input)) ) return { type: 'stop' };
  for (const mode of ['foot', 'motorbike', 'car'] as const) {
    if (r[mode].test(input) && (modeWord.test(input) || input.length <= 12)) return { type: 'mode', mode };
  }
  if (r.remaining.test(input)) return { type: 'remaining' };
  if (r.stop.test(input)) return { type: 'stop' };
  return null;
}
