/**
 * Lớp "suy luận thời tiết" chạy trên server, không bịa số:
 * - chấm điểm từng ngày (0–100) và kết luận ĐẸP / ĐƯỢC / CẦN LƯU Ý / XẤU;
 * - đánh giá từng loại hoạt động (biển, ra đảo, leo núi, cáp treo, săn mây, dạo phố) theo mưa, dông, gió, sương, nhiệt;
 * - chọn buổi đẹp nhất trong ngày, ngày đẹp nhất trong khoảng;
 * - soát lịch trình: điểm ngoài trời rơi vào ngày/buổi xấu → đề xuất đổi ngày hoặc thay chỗ trong nhà.
 * Kết quả vừa dùng để tự soạn câu trả lời, vừa là "dữ kiện" đưa cho Gemini viết lời tư vấn.
 */
import { adviceText } from './travelAdvice.js';
import { COASTAL_CITIES, HIGHLAND_CITIES, type DailyWeather, type DayPart, type PartWeather } from '../services/weatherService.js';

export type Activity = 'beach' | 'island' | 'mountain' | 'cableCar' | 'cloudHunt' | 'city';
export type Fit = 'TOT' | 'DUOC' | 'KHONG_NEN';
export type Verdict = 'DEP' | 'DUOC' | 'CAN_LUU_Y' | 'XAU';
export type DayAssessment = {
  date: string;
  score: number;
  verdict: Verdict;
  bestPart?: DayPart;
  worstPart?: DayPart;
  risks: string[];
  activities: Partial<Record<Activity, Fit>>;
};
export type PlanConflict = { dayNumber: number; date: string; title: string; slot?: string; activity: Activity; fit: Fit; reason: string; betterDayNumber?: number };
export type Traveler = { kids: boolean; elderly: boolean };

export const ACTIVITY_LABEL: Record<Activity, string> = {
  beach: 'tắm biển', island: 'ra đảo, đi tàu/cano', mountain: 'leo núi, trekking, đi đèo', cableCar: 'đi cáp treo', cloudHunt: 'săn mây', city: 'dạo phố, tham quan ngoài trời',
};
export const VERDICT_LABEL: Record<Verdict, string> = { DEP: 'Đẹp', DUOC: 'Đi được', CAN_LUU_Y: 'Cần lưu ý', XAU: 'Xấu' };
export const PART_LABEL: Record<DayPart, string> = { sang: 'sáng', chieu: 'chiều', toi: 'tối' };
const FIT_LABEL: Record<Fit, string> = { TOT: 'tốt', DUOC: 'được', KHONG_NEN: 'không nên' };

const ACTIVITY_RE: [Activity, RegExp][] = [
  ['island', /\b(?:ra dao|di dao|hon \w+|cu lao|cano|tau cao toc|du thuyen|kayak|lan bien|lan ngam|ngam san ho|tour dao|tour \d dao|ky co|hon kho|ti top|hon thom|cham)\b/],
  ['beach', /\b(?:tam bien|di bien|bai bien|bai tam|bai sao|bai sau|bai truoc|my khe|an bang|bien|luot song|luot van)\b/],
  ['cableCar', /\b(?:cap treo|ba na|fansipan|cau vang|sun world|vinwonders|ho may)\b/],
  ['cloudHunt', /\b(?:san may|ngam may|bien may|cau dat|doi che)\b/],
  ['mountain', /\b(?:leo nui|trekking|trek|leo|dinh nui|langbiang|ham rong|deo|o quy ho|ma pi leng|thac|ban cat cat|ta van|son tra|ngu hanh son|nui)\b/],
  ['city', /\b(?:dao pho|di bo|pho co|pho di bo|cho dem|tham quan|check in|chup anh|cho noi|cong vien|ho guom|ho xuan huong|ho tay|quang truong)\b/],
];

/** Hoạt động khách nhắc trong câu hỏi hoặc trong tên điểm của lịch trình. */
export function activitiesIn(text: string): Activity[] {
  const t = adviceText(text);
  return ACTIVITY_RE.filter(([, re]) => re.test(t)).map(([a]) => a);
}
export function travelerIn(text: string): Traveler {
  const t = adviceText(text);
  const ages = [...t.matchAll(/\b(\d{1,2})\s*tuoi\b/g)].map((m) => Number(m[1]));
  return {
    kids: /\b(?:con nho|tre nho|tre em|em be|be nho|be \d|gia dinh co be|dan con|cho be)\b/.test(t) || ages.some((a) => a <= 10),
    elderly: /\b(?:ong ba|ong noi|ong ngoai|ba noi|ba ngoai|nguoi gia|nguoi lon tuoi|cao tuoi|bo me (?:gia|lon tuoi))\b/.test(t) || ages.some((a) => a >= 60),
  };
}

const isStorm = (code: number) => code >= 95;
const heavyRain = (d: { code: number; rainMm: number }) => d.code === 65 || d.code === 82 || d.rainMm >= 20;
const partRainy = (p: PartWeather) => p.rainProbability >= 60 || p.rainMm >= 2 || p.code >= 61;

function fitFor(activity: Activity, d: DailyWeather, city: string): { fit: Fit; why?: string } {
  const storm = isStorm(d.code) || d.parts.some((p) => isStorm(p.code));
  const heavy = heavyRain(d);
  const rainProb = d.rainProbability ?? 0;
  const morning = d.parts.find((p) => p.part === 'sang');
  const fog = d.code === 45 || d.code === 48 || d.parts.some((p) => p.code === 45 || p.code === 48);
  switch (activity) {
    case 'island':
      if (storm || d.gustMaxKmh >= 50 || d.windMaxKmh >= 40) return { fit: 'KHONG_NEN', why: storm ? 'có dông' : `gió ${d.windMaxKmh} km/h, giật tới ${d.gustMaxKmh} km/h, biển động` };
      if (heavy || d.windMaxKmh >= 28 || rainProb >= 70) return { fit: 'DUOC', why: d.windMaxKmh >= 28 ? `gió ${d.windMaxKmh} km/h, biển có thể động` : 'có thể mưa' };
      return { fit: 'TOT' };
    case 'beach':
      if (storm || heavy || d.windMaxKmh >= 40) return { fit: 'KHONG_NEN', why: storm ? 'có dông, sét' : heavy ? `mưa to ~${d.rainMm} mm` : `gió mạnh ${d.windMaxKmh} km/h, sóng lớn` };
      if (rainProb >= 60 || d.tMax <= 22 || d.windMaxKmh >= 28) return { fit: 'DUOC', why: d.tMax <= 22 ? `trời mát, cao nhất ${d.tMax}°C, nước biển lạnh` : rainProb >= 60 ? `khả năng mưa ${rainProb}%` : `gió ${d.windMaxKmh} km/h` };
      return { fit: 'TOT' };
    case 'mountain':
      if (storm || heavy) return { fit: 'KHONG_NEN', why: storm ? 'có dông, sét trên cao' : `mưa to ~${d.rainMm} mm, đường trơn, dễ sạt` };
      if (rainProb >= 60 || fog) return { fit: 'DUOC', why: fog ? 'có sương mù, tầm nhìn kém khi đi đèo' : `khả năng mưa ${rainProb}%, đường trơn` };
      return { fit: 'TOT' };
    case 'cableCar':
      if (storm || d.gustMaxKmh >= 60) return { fit: 'KHONG_NEN', why: storm ? 'cáp treo thường tạm dừng khi có dông' : `gió giật ${d.gustMaxKmh} km/h, cáp treo có thể tạm dừng` };
      if (rainProb >= 60 || fog || d.code === 3) return { fit: 'DUOC', why: fog || d.code === 3 ? 'nhiều mây/sương, trên cao có thể không thấy cảnh' : `khả năng mưa ${rainProb}%` };
      return { fit: 'TOT' };
    case 'cloudHunt': {
      if (!HIGHLAND_CITIES.has(city)) return { fit: 'DUOC', why: 'săn mây thường đẹp ở vùng cao như Đà Lạt, Sa Pa' };
      if (!morning) return { fit: 'DUOC' };
      if (morning.rainProbability >= 60 || isStorm(morning.code)) return { fit: 'KHONG_NEN', why: `sáng sớm khả năng mưa ${morning.rainProbability}%` };
      // Mây đẹp khi sáng mát, ẩm (đêm trước hoặc chiều trước có mưa) và sáng không mưa.
      return morning.temp <= 18 ? { fit: 'TOT', why: `sáng mát ~${morning.temp}°C, ít mưa` } : { fit: 'DUOC', why: 'sáng không lạnh, mây có thể mỏng' };
    }
    case 'city':
      if (storm || heavy) return { fit: 'DUOC', why: storm ? 'có dông, nên ưu tiên chỗ trong nhà' : `mưa to ~${d.rainMm} mm, nên ưu tiên chỗ trong nhà` };
      if (d.feelsMax >= 38) return { fit: 'DUOC', why: `nắng nóng, cảm giác ${d.feelsMax}°C` };
      return { fit: 'TOT' };
  }
}

/** Chấm điểm một ngày. */
export function assessDay(d: DailyWeather, city: string, traveler: Traveler = { kids: false, elderly: false }): DayAssessment {
  let score = 100;
  const risks: string[] = [];
  const rainProb = d.rainProbability ?? 0;
  const storm = isStorm(d.code) || d.parts.some((p) => isStorm(p.code));
  if (storm) { score -= 40; risks.push('Có dông, sét'); }
  if (heavyRain(d)) { score -= 30; risks.push(`Mưa to (~${d.rainMm} mm)`); }
  else if (rainProb >= 60) { score -= 18; risks.push(`Khả năng mưa cao (${rainProb}%)`); }
  else if (rainProb >= 30 || (d.code >= 51 && d.code <= 67)) { score -= 7; risks.push('Có thể mưa nhẹ rải rác'); }
  if (COASTAL_CITIES.has(city) && (d.windMaxKmh >= 40 || d.gustMaxKmh >= 55)) { score -= 20; risks.push(`Gió mạnh trên biển (${d.windMaxKmh} km/h, giật ${d.gustMaxKmh} km/h)`); }
  else if (d.gustMaxKmh >= 60) { score -= 12; risks.push(`Gió giật mạnh (${d.gustMaxKmh} km/h)`); }
  const coldLimit = traveler.kids || traveler.elderly ? 14 : 11;
  if (d.feelsMin <= coldLimit) { score -= d.feelsMin <= 6 ? 18 : 10; risks.push(`Lạnh, cảm giác thấp nhất ${d.feelsMin}°C`); }
  const hotLimit = traveler.kids || traveler.elderly ? 35 : 37;
  if (d.feelsMax >= hotLimit) { score -= 12; risks.push(`Nắng nóng, cảm giác cao nhất ${d.feelsMax}°C`); }
  if ((d.uvMax ?? 0) >= 8) { score -= 4; risks.push(`Tia UV rất cao (${d.uvMax})`); }
  if (d.code === 45 || d.code === 48 || d.parts.some((p) => p.code === 45 || p.code === 48)) { score -= 5; risks.push('Có sương mù, đi đèo cẩn thận'); }
  score = Math.max(0, Math.min(100, score));
  const verdict: Verdict = score >= 85 ? 'DEP' : score >= 65 ? 'DUOC' : score >= 45 ? 'CAN_LUU_Y' : 'XAU';
  const ranked = [...d.parts].sort((a, b) => (a.rainProbability + a.rainMm * 10 + (isStorm(a.code) ? 50 : 0)) - (b.rainProbability + b.rainMm * 10 + (isStorm(b.code) ? 50 : 0)));
  const activities: Partial<Record<Activity, Fit>> = {};
  const relevant: Activity[] = ['city', 'mountain', 'cableCar', ...(COASTAL_CITIES.has(city) ? (['beach', 'island'] as Activity[]) : []), ...(HIGHLAND_CITIES.has(city) ? (['cloudHunt'] as Activity[]) : [])];
  for (const a of relevant) activities[a] = fitFor(a, d, city).fit;
  return {
    date: d.date, score, verdict, risks, activities,
    bestPart: ranked.length > 1 && ranked[0].rainProbability + 15 < ranked[ranked.length - 1].rainProbability ? ranked[0].part : undefined,
    worstPart: ranked.length > 1 && partRainy(ranked[ranked.length - 1]) ? ranked[ranked.length - 1].part : undefined,
  };
}

export const fitReason = (activity: Activity, d: DailyWeather, city: string) => fitFor(activity, d, city);
export const fitLabel = (f: Fit) => FIT_LABEL[f];

/** Tổng kết khoảng ngày. */
export function summarizeRange(days: DailyWeather[], assessments: DayAssessment[]) {
  const best = [...assessments].sort((a, b) => b.score - a.score)[0];
  const worst = [...assessments].sort((a, b) => a.score - b.score)[0];
  const avg = Math.round(assessments.reduce((s, a) => s + a.score, 0) / Math.max(1, assessments.length));
  const overall: Verdict = worst && worst.verdict === 'XAU' && assessments.filter((a) => a.verdict === 'XAU').length >= Math.ceil(assessments.length / 2) ? 'XAU'
    : avg >= 85 ? 'DEP' : avg >= 65 ? 'DUOC' : 'CAN_LUU_Y';
  const minT = Math.min(...days.map((d) => d.feelsMin)), maxT = Math.max(...days.map((d) => d.feelsMax));
  return { best, worst, overall, avgScore: avg, feelsMin: minT, feelsMax: maxT };
}

const OUTDOOR_TITLE: [Activity, RegExp][] = [
  ['island', /\b(?:dao|hon |cu lao|du thuyen|cano|kayak|vinh)\b/],
  ['beach', /\b(?:bien|bai )\b/],
  ['cableCar', /\b(?:cap treo|ba na|fansipan|cau vang|sun world|vinwonders|ho may)\b/],
  ['cloudHunt', /\b(?:san may|cau dat|doi che)\b/],
  ['mountain', /\b(?:nui|deo|thac|langbiang|ham rong|ban |son tra|ngu hanh son|doi )\b/],
];
const SLOT_PART: Record<string, DayPart> = { morning: 'sang', lunch: 'chieu', afternoon: 'chieu', dinner: 'toi', evening: 'toi' };

/** Soát lịch trình: điểm ngoài trời rơi vào ngày/buổi xấu. */
export function planConflicts(plan: any, forecast: DailyWeather[], city: string): PlanConflict[] {
  const out: PlanConflict[] = [];
  const byDate = new Map(forecast.map((d) => [d.date, d]));
  const days: any[] = Array.isArray(plan?.days) ? plan.days : [];
  const scores = days.map((day) => { const w = byDate.get(String(day?.date || '').slice(0, 10)); return w ? assessDay(w, city).score : -1; });
  days.forEach((day, i) => {
    const w = byDate.get(String(day?.date || '').slice(0, 10));
    if (!w) return;
    for (const a of Array.isArray(day.activities) ? day.activities : []) {
      if (a?.category === 'food' || a?.category === 'hotel') continue;
      const title = String(a?.title || '');
      const activity = OUTDOOR_TITLE.find(([, re]) => re.test(adviceText(title)))?.[0];
      if (!activity) continue;
      const { fit, why } = fitFor(activity, w, city);
      const part = SLOT_PART[a?.timeSlot];
      const p = part ? w.parts.find((x) => x.part === part) : undefined;
      const slotRainy = p ? partRainy(p) : false;
      if (fit === 'TOT' && !slotRainy) continue;
      if (fit === 'DUOC' && !slotRainy) continue;
      // Tìm ngày khác trong lịch đẹp hơn rõ rệt cho hoạt động này.
      let better: number | undefined;
      days.forEach((other, j) => {
        if (j === i || scores[j] < 0) return;
        const ow = byDate.get(String(other?.date || '').slice(0, 10));
        if (ow && fitFor(activity, ow, city).fit === 'TOT' && (better === undefined || scores[j] > scores[better])) better = j;
      });
      out.push({
        dayNumber: i + 1, date: w.date, title, slot: part ? PART_LABEL[part] : undefined, activity, fit,
        reason: why || (p ? `buổi ${PART_LABEL[p.part]} khả năng mưa ${p.rainProbability}%` : 'thời tiết không thuận'),
        betterDayNumber: better !== undefined ? better + 1 : undefined,
      });
    }
  });
  return out.slice(0, 6);
}
