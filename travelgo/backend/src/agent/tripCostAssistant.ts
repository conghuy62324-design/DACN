/**
 * Trả lời câu hỏi về tiền của một chuyến đi bằng số tính từ dữ liệu, không để mô hình ngôn ngữ tự đoán số.
 * Nhớ câu trước: "chi phí đi Đà Lạt 3N2Đ 2 người" → "còn 4 người thì sao" → "nếu đi máy bay?".
 */
import { DESTINATIONS, resolveLocation } from '../geography/vietnam.js';
import { moneyMentions, normalizeVietnamese, travelLocations } from './vietnameseNormalizer.js';
import { CLASS_LABEL, coachFare, FARE_DATE, ROWS, STOPS, STOP_OF, stopsIn } from '../data/coachFares.js';
import { operatorFare, operatorIn, operatorsOn, routesOf, runsRoute, type CoachOperator, type OperatorFare } from '../data/coachOperators.js';
import { intercityOptions, quickEstimate, RATES, shortVnd, TIERS, type IntercityMode, type QuickAsk, type Tier, type TripCost } from '../services/tripCostService.js';

export interface CostDraft { from?: string; to?: string; days: number; daysStated: boolean; adults: number; children: number; peopleStated: boolean; wanted?: IntercityMode; budget: number | null;
  /** Câu hỏi giá vé hoặc tiền xăng vừa rồi, để "còn 4 người thì sao" trả lời tiếp đúng chuyện đó. */
  ride?: string }
export type CostAnswer = { reply: string; draft: CostDraft };

const vnd = (n: number) => `${Math.round(n).toLocaleString('vi-VN')} ₫`;

/** Phương tiện đi giữa hai nơi khách nói rõ. */
export function intercityMode(norm: string): IntercityMode | undefined {
  if (/\b(?:may bay|bay)\b/.test(norm) && !/\b(?:khong|ko) (?:di )?(?:may )?bay\b/.test(norm)) return 'plane';
  if (/\b(?:xe khach|xe giuong nam|xe do|limousine|xe lien tinh)\b/.test(norm) || operatorIn(norm)) return 'coach';
  if (/\b(?:xe hoi|xe gia dinh|o to|xe rieng|tu lai)\b/.test(norm)) return 'car';
  if (/\bxe may\b/.test(norm)) return 'motorbike';
  return undefined;
}

/** Số tiền khách có cho cả nhóm; "mỗi người 3 triệu" được nhân lên. */
export function statedBudget(norm: string, people: number): number | null {
  const found = moneyMentions(norm).find(m => m.amount >= 300_000 && m.scope !== 'listing' && !m.relative);
  if (!found) return null;
  const each = found.scope === 'person' || /\b(?:moi nguoi|moi ban|mot nguoi|1 nguoi|dau nguoi)\b/.test(norm);
  return found.amount * (each ? people : 1);
}

const COST = /\b(?:chi phi|kinh phi|du toan|tong tien|tong chi|ton kem|(?:het|ton|mat|can|khoang|chung|tam) (?:khoang |khong |tam |chung )?bao nhieu(?! (?:tieng|gio|phut|km|cay so|ngay|dem|lau))|bao nhieu tien|bao nhieu 1 nguoi|du khong|co du|du tien|du di)\b/;
const WHERE = /\b(?:di dau|di duoc dau|di nhung dau|noi nao|cho nao|diem nao|dia diem nao)\b/;
const SERVICE = /\b(?:khach san|ks|phong|resort|homestay|villa|tour|ve|quan|nha hang|mon|taxi|thue xe|an sang|gui xe)\b/;
const PLAN = /\b(?:lap|len|tao|xay dung|thiet ke|viet|lam|sap xep)\s+(?:\S+\s+){0,3}(?:lich|ke hoach)\b|\blich trinh\b/;

function readSlots(norm: string, draft: CostDraft): { draft: CostDraft; changed: boolean; toChanged: boolean } {
  const next = { ...draft };
  const locs = travelLocations(norm, 'destination');
  const from = locs.find(l => l.role === 'departureCity')?.geo.catalogName;
  const to = locs.find(l => l.role === 'destinationCity')?.geo.catalogName ?? locs.find(l => l.geo.catalogName !== from)?.geo.catalogName;
  const pair = norm.match(/\btu\s+([a-z][a-z\s]{1,30}?)\s+(?:toi|den|di|sang|ra|vao|len|xuong)\s+([a-z][a-z\s]{1,30}?)(?:\s+(?:ngay|tu|trong|cho|bang|het|ton|mat|can|khoang|\d)|$)/);
  const a = pair && resolveLocation(pair[1].trim()), b = pair && resolveLocation(pair[2].trim());
  if (a && a.id !== 'all') next.from = a.catalogName; else if (from) next.from = from;
  if (b && b.id !== 'all') next.to = b.catalogName; else if (to) next.to = to;
  const days = norm.match(/\b(\d{1,2})\s*(?:ngay|n)\b/), nights = norm.match(/\b(\d{1,2})\s*dem\b/);
  if (days && +days[1] >= 1 && +days[1] <= 30) { next.days = +days[1]; next.daysStated = true; }
  else if (nights && +nights[1] >= 1 && +nights[1] <= 29) { next.days = +nights[1] + 1; next.daysStated = true; }
  else if (/\bcuoi tuan\b/.test(norm)) { next.days = 2; next.daysStated = true; }
  const kids = norm.match(/\b(\d{1,2})\s*(?:tre em|tre nho|tre|be|dua nho|chau)\b/), adults = norm.match(/\b(\d{1,2})\s*nguoi lon\b/);
  const all = [...norm.matchAll(/\b(\d{1,2})\s*(?:nguoi|khach|ban|thanh vien)\b/g)].find(m => +m[1] !== 1 || !/\b(?:cho|tinh|moi|mot)?\s*1 nguoi\b.*\bbao nhieu\b|\bbao nhieu (?:tien )?1 nguoi\b/.test(norm));
  // "2 ngày 1 đêm 1 người bao nhiêu tiền": không có số người nào khác thì "1 người" là cả nhóm, không phải "giá mỗi người".
  const solo = !all && /\b1\s*nguoi\b/.test(norm) && !/\b(?:moi|tinh|tren|dau|chia)\s*(?:1|mot)\s*nguoi\b/.test(norm) ? 1 : undefined;
  if (adults) next.adults = +adults[1]; else if (all) next.adults = +all[1]; else if (solo) next.adults = solo;
  else if (/\b(?:nguoi yeu|cap doi|vo chong|hai nguoi)\b/.test(norm)) next.adults = 2;
  else if (/\b(?:mot minh|solo)\b/.test(norm)) next.adults = 1;
  if (kids) next.children = +kids[1];
  if (adults || all || solo || kids || /\b(?:nguoi yeu|cap doi|vo chong|hai nguoi|mot minh|solo)\b/.test(norm)) next.peopleStated = true;
  next.adults = Math.min(30, Math.max(1, next.adults)); next.children = Math.min(20, Math.max(0, next.children));
  next.wanted = intercityMode(norm) ?? next.wanted;
  const money = statedBudget(norm, next.adults + next.children);
  if (money) next.budget = money;
  const keys = ['from', 'to', 'days', 'adults', 'children', 'wanted', 'budget'] as const;
  return { draft: next, changed: keys.some(k => next[k] !== draft[k]), toChanged: next.to !== draft.to };
}

const who = (d: CostDraft) => `${d.adults} người lớn${d.children ? `, ${d.children} trẻ em` : ''}`;
const trip = (d: CostDraft) => `${d.days} ngày${d.days > 1 ? ` ${d.days - 1} đêm` : ''}`;
const breakdown = (cost: TripCost) => cost.lines.map(l => `- ${l.label}: **${vnd(l.vnd)}** (${l.note})`).join('\n');

/** Câu tóm tắt chi phí đi kèm lịch trình vừa lập. */
export function planCostText(cost: TripCost): string {
  let text = `**Chi phí trọn chuyến cho cả nhóm khoảng ${shortVnd(cost.total)}** (tầm ${shortVnd(cost.perPerson)}/người), đã gồm đi và về, phòng, ăn uống, vé và dự phòng.`;
  if (!cost.lines.some(l => l.key === 'intercity') && cost.assumptions.some(a => a.startsWith('Chưa tính tiền đi và về'))) text = text.replace('đã gồm đi và về, phòng', 'chưa gồm tiền đi và về; đã gồm phòng');
  if (cost.budget) text += cost.overBudget
    ? `\nVượt ngân sách ${shortVnd(cost.budget)} của bạn khoảng **${shortVnd(cost.overBudget)}**.`
    : `\nVừa ngân sách ${shortVnd(cost.budget)} của bạn, còn dư khoảng **${shortVnd(cost.budget - cost.total)}**.`;
  const peak = cost.assumptions.find(a => a.startsWith('Ngày đi trúng'));
  if (peak) text += `\n${peak}`;
  if (cost.tips.length && (cost.overBudget || !cost.budget)) text += `\n\nBạn có thể cân nhắc:\n${cost.tips.slice(0, 3).map(t => `- ${t}`).join('\n')}`;
  return text;
}

async function destinationReply(d: CostDraft, catalog: any[]): Promise<string | null> {
  const ask: QuickAsk = { from: d.from, to: d.to!, days: d.days, adults: d.adults, children: d.children, wanted: d.wanted, transportation: d.wanted === 'motorbike' ? 'motorbike' : undefined, budget: d.budget };
  const entries: [Tier, TripCost][] = [];
  for (const tier of Object.keys(TIERS) as Tier[]) { const cost = await quickEstimate(ask, tier, catalog); if (cost) entries.push([tier, cost]); }
  if (entries.length < 3) return null;
  const [save, mid, comfort] = entries.map(e => e[1]);
  const best = d.budget ? [...entries].reverse().find(([, c]) => c.total <= d.budget!) : undefined;
  const shown = best?.[1] ?? (d.budget ? save : mid), shownTier = best?.[0] ?? (d.budget ? 'save' : 'mid');
  let text = '';
  if (d.budget) text = best
    ? `**${shortVnd(d.budget)} đủ** cho chuyến ${d.to} ${trip(d)}, ${who(d)}: mức ${TIERS[best[0]].label.toLowerCase()} hết khoảng **${shortVnd(shown.total)}**, còn dư ${shortVnd(d.budget - shown.total)}.`
    : `**${shortVnd(d.budget)} hơi thiếu** cho chuyến ${d.to} ${trip(d)}, ${who(d)}: đi tiết kiệm cũng cần khoảng **${shortVnd(save.total)}**, thiếu chừng ${shortVnd(save.total - d.budget)}.`;
  else text = `Chuyến ${d.to} ${trip(d)}, ${who(d)}${d.from ? `, đi từ ${d.from}` : ''} hết khoảng **${shortVnd(mid.total)}** nếu chi vừa phải, tầm ${shortVnd(mid.perPerson)}/người.`;
  text += `\n\n${entries.map(([t, c]) => `- ${TIERS[t].label}: **${shortVnd(c.total)}** cả nhóm (${shortVnd(c.perPerson)}/người)`).join('\n')}`;
  text += `\n\nChi tiết mức ${TIERS[shownTier].label.toLowerCase()}:\n${breakdown(shown)}`;
  if (shown.alternatives.length > 1) text += `\n\nĐi và về cho cả nhóm: ${shown.alternatives.map(a => `${a.label.toLowerCase()} ~${shortVnd(a.vnd)} (${Math.round(a.hours)} giờ/lượt)`).join('; ')}.`;
  const guesses = [!d.daysStated && '3 ngày 2 đêm', !d.peopleStated && '2 người lớn'].filter(Boolean);
  if (guesses.length) text += `\n\nMình đang tạm tính cho ${guesses.join(', ')}; bạn nhắn lại số ngày, số người thật để mình tính đúng hơn.`;
  if (!d.from) text += `\n\nMức này **chưa gồm tiền đi và về**. Bạn xuất phát từ đâu để mình cộng thêm?`;
  text += `\n\nGiá phòng lấy từ HuGo; vé xe khách tham khảo giá tháng ${FARE_DATE}, xăng tính ${vnd(RATES.fuelPerLitre)}/lít (đang dao động 20–25 nghìn); vé máy bay và ăn uống là ước lượng. Dịp lễ thường cao hơn. ${comfort.total > mid.total ? 'Bạn muốn mình lên lịch trình chi tiết theo mức nào?' : ''}`;
  return text.trim();
}

async function whereReply(d: CostDraft, catalog: any[]): Promise<string | null> {
  const rows: { city: string; tier: Tier; cost: TripCost }[] = [];
  for (const geo of DESTINATIONS) {
    if (d.from && resolveLocation(d.from)?.catalogName === geo.catalogName) continue;
    for (const tier of ['comfort', 'mid', 'save'] as Tier[]) {
      const cost = await quickEstimate({ from: d.from, to: geo.catalogName, days: d.days, adults: d.adults, children: d.children, wanted: d.wanted, budget: d.budget }, tier, catalog, true);
      if (cost && cost.total <= d.budget!) { rows.push({ city: geo.catalogName, tier, cost }); break; }
    }
  }
  const order: Tier[] = ['comfort', 'mid', 'save'];
  rows.sort((a, b) => order.indexOf(a.tier) - order.indexOf(b.tier) || a.cost.total - b.cost.total);
  const head = `Với **${shortVnd(d.budget!)}** cho ${who(d)}, ${trip(d)}${d.from ? `, đi từ ${d.from}` : ''}`;
  const notes = [!d.daysStated && 'đang tạm tính 3 ngày 2 đêm', !d.peopleStated && 'đang tạm tính 2 người', !d.from && 'chưa gồm tiền đi và về vì chưa biết bạn xuất phát từ đâu'].filter(Boolean);
  const tail = `${notes.length ? `\n\nLưu ý: ${notes.join('; ')}. Bạn nhắn thêm để mình tính sát hơn.` : ''}\n\nĐây là mức ước lượng. Bạn thích nơi nào, mình lên lịch trình luôn.`;
  if (!rows.length) return `${head} thì hơi eo hẹp: chưa có điểm đến nào vừa, kể cả mức tiết kiệm. Bạn thử bớt một ngày hoặc chọn nơi gần hơn.${tail}`;
  return `${head}, bạn đi được:\n\n${rows.slice(0, 6).map((r, i) => `${i + 1}. **${r.city}**: khoảng ${shortVnd(r.cost.total)}, mức ${TIERS[r.tier].label.toLowerCase()}`).join('\n')}${tail}`;
}

const FARE = /\b(?:ve xe|xe khach|xe giuong nam|giuong nam|xe do|limousine)\b/, FUEL = /\b(?:gia xang|tien xang|xang (?:bao nhieu|het|ton))\b/, PRICE = /\b(?:gia|bao nhieu|may tien|het|ton)\b/;

const price = (f: OperatorFare) => `${f.low === f.high ? `${f.current ? 'từ ' : ''}**${vnd(f.low)}**` : `**${vnd(f.low)} – ${vnd(f.high)}**`} (${f.current ? 'giá tháng ' : 'giá cũ, '}${f.date})`;
const contact = (o: CoachOperator) => [o.phone && `tổng đài **${o.phone}**`, o.web && `trang ${o.web}`].filter(Boolean).join(', ');
const CAUTION = 'Đây là giá công khai mình chép lại, chưa kiểm tra còn chỗ; giá cũ thì nay thường đã cao hơn. HuGo chưa bán vé xe khách, bạn đặt trực tiếp với nhà xe nhé.';

/** "Xe Phương Trang đi Đà Lạt bao nhiêu?", "số tổng đài Thành Bưởi", "nhà xe nào chạy Hà Nội – Sa Pa?" */
function operatorReply(operator: CoachOperator | undefined, a?: string, b?: string, people?: number): string | null {
  if (a && b) {
    const all = operatorsOn(a, b), mine = operator && operatorFare(operator, a, b), others = all.filter(f => f.operator !== operator), names = `${STOPS[a][0]} – ${STOPS[b][0]}`;
    const list = (rows: OperatorFare[]) => rows.slice(0, 6).map(f => `- ${f.operator.name}: ${price(f)}${f.operator.phone ? `, gọi ${f.operator.phone}` : ''}`).join('\n');
    if (!operator) return all.length ? `Nhà xe chạy tuyến **${names}** mà mình có giá, một chiều mỗi người:\n${list(all)}\n\nMình xếp giá mới trước, không phải xếp hạng chất lượng. ${CAUTION}` : null;
    let text = mine ? `Vé xe **${operator.name}** tuyến **${names}**: ${price(mine)}, một chiều mỗi người.`
      : runsRoute(operator, a, b) ? `**${operator.name}** có chạy tuyến **${names}** nhưng mình chưa có giá mới của riêng nhà xe. Mặt bằng chung tuyến này khoảng **${vnd(coachFare(a, b, 0).mid)}** một chiều mỗi người.`
      : `Mình chưa có giá **${operator.name}** cho tuyến **${names}**, nên chưa chắc nhà xe có chạy tuyến này.`;
    const each = mine ? mine.low : runsRoute(operator, a, b) ? coachFare(a, b, 0).mid : 0;
    if (people && each) text += ` ${people} người khứ hồi hết khoảng **${shortVnd(each * 2 * people)}**.`;
    if (mine?.current) { const was = operator.old?.[`${a}-${b}`] ?? operator.old?.[`${b}-${a}`]; if (was) text += ` Hồi ${operator.oldDate} giá khoảng ${vnd(was[0] * 1000)}.`; }
    if (contact(operator)) text += `\n\nĐặt vé hoặc hỏi giờ chạy: ${contact(operator)}.`;
    if (others.length) text += `\n\nNhà xe khác cùng tuyến:\n${list(others)}`;
    return `${text}\n\n${CAUTION}`;
  }
  if (!operator) return null;
  const routes = routesOf(operator).filter(([x, y]) => !a || x === a || y === a);
  let text = `**${operator.name}**${contact(operator) ? `: ${contact(operator)}` : ''}.`;
  if (routes.length) text += `\n\nGiá một chiều mỗi người trên các tuyến mình có:\n${routes.slice(0, 10).map(([x, y]) => `- ${STOPS[x][0]} – ${STOPS[y][0]}: ${price(operatorFare(operator, x, y)!)}`).join('\n')}${routes.length > 10 ? `\n- và ${routes.length - 10} tuyến khác` : ''}`;
  else text += a ? `\n\nMình chưa có giá nhà xe này đi ${STOPS[a][0]}.` : '\n\nMình chưa có giá vé theo tuyến của nhà xe này, bạn gọi tổng đài để hỏi nhé.';
  return `${text}\n\n${CAUTION}${a ? '' : ' Bạn đi từ đâu tới đâu để mình báo đúng tuyến?'}`;
}

/** "Vé xe Sài Gòn đi Đà Lạt bao nhiêu?", "tiền xăng đi Vũng Tàu hết bao nhiêu?" */
async function rideReply(norm: string, home?: string): Promise<{ reply: string; from?: string; to?: string; people?: number } | null> {
  // "3 ngày 2 đêm ... đi xe khách hết bao nhiêu" là hỏi cả chuyến (có phòng, ăn), không phải chỉ giá vé.
  const wholeTrip = /\b(?:\d{1,2}\s*(?:ngay|n|dem)|chi phi|tong (?:chi|tien|cong)|tron chuyen|ca chuyen|ngan sach)\b/.test(norm) && !/\b(?:ve xe|gia ve)\b/.test(norm);
  const fuel = FUEL.test(norm), operator = fuel || wholeTrip ? undefined : operatorIn(norm), which = !fuel && !wholeTrip && /\b(?:nha xe|hang xe)\b/.test(norm), fare = !fuel && !wholeTrip && FARE.test(norm) && PRICE.test(norm);
  if (!fuel && !fare && !operator && !which || /\b(?:tour|khach san|thue)\b/.test(norm)) return null;
  const stops = stopsIn(norm), start = home && STOP_OF[resolveLocation(home)?.id ?? ''];
  if (stops.length === 1 && start && start !== stops[0]) stops.unshift(start);
  const litre = `Xăng đang dao động khoảng **${(RATES.fuelLow / 1000)}.000–${RATES.fuelHigh / 1000}.000đ/lít**; mình tính ở mức giữa ${vnd(RATES.fuelPerLitre)}.`;
  if (operator && stops.length < 2) { const reply = operatorReply(operator, stops[0]); return reply ? { reply } : null; }
  if (stops.length < 2) return fuel ? { reply: `${litre} Bạn cho mình biết đi từ đâu tới đâu, mình tính tiền xăng cả chuyến.` }
    : stops.length ? { reply: `Bạn đi xe khách tới ${STOPS[stops[0]][0]} từ đâu? Mình báo giá vé theo từng loại xe.` } : null;
  const stated = norm.match(/\b(\d{1,2})\s*(?:nguoi|khach|ban|ve)\b/), people = stated ? Math.min(30, Math.max(1, +stated[1])) : undefined;
  if (operator || which) {
    const reply = operatorReply(operator, stops[0], stops[1], people);
    if (reply) return { reply, from: resolveLocation(STOPS[stops[0]][0])?.catalogName, to: resolveLocation(STOPS[stops[1]][0])?.catalogName, people };
  }
  const [a, b] = stops, names = `${STOPS[a][0]} – ${STOPS[b][0]}`;
  const city = (key: string) => resolveLocation(STOPS[key][0])?.catalogName, from = city(a), to = city(b);
  const way = from && to ? await intercityOptions(from, to, { adults: people ?? 2, children: 0 }) : null;
  const row = ROWS.find(r => r[0] === a && r[1] === b || r[0] === b && r[1] === a), km = way?.km || row?.[2];
  const group = people ?? 2, others = (way?.options ?? []).filter(o => o.mode !== 'coach');
  if (!km) return { reply: fuel ? `${litre} Mình chưa có quãng đường ${names} để tính cả chuyến.` : `Mình chưa có giá vé tuyến ${names}. Bạn xem trực tiếp trên trang nhà xe giúp mình nhé.` };
  if (fuel) {
    // Khách tự nêu giá xăng ("xăng 23k/lít") và loại xe ("xe 7 chỗ"): tính đúng theo đó, không dùng mức chung.
    const said = norm.match(/\b(\d{2}(?:[.,]\d{1,3})?)\s*(?:k|nghin|ngan|000)\b(?:\s*(?:\/|mot|1|moi)?\s*lit)?/);
    const saidPrice = said && /\b(?:xang|dau|lit)\b/.test(norm) ? Math.round(parseFloat(said[1].replace(',', '.')) * (said[1].includes('.') && said[1].split('.')[1].length === 3 ? 1 : 1000)) : undefined;
    const perLitre = saidPrice && saidPrice >= 15000 && saidPrice <= 40000 ? saidPrice : undefined;
    const seats = norm.match(/\b(4|5|7|16|29|45)\s*cho\b/)?.[1];
    const car = seats ? ({ '4': [7, 'Ô tô 4–5 chỗ'], '5': [7, 'Ô tô 4–5 chỗ'], '7': [10, 'Xe 7 chỗ'], '16': [13, 'Xe 16 chỗ'], '29': [18, 'Xe 29 chỗ'], '45': [25, 'Xe 45 chỗ'] } as Record<string, [number, string]>)[seats] : undefined;
    const bikeOnly = !car && /\bxe may\b/.test(norm) && !/\b(?:o to|xe hoi|oto)\b/.test(norm);
    const cost = (per100: number, price: number) => 2 * km * per100 / 100 * price;
    const line = (label: string, per100: number) => perLitre
      ? `- ${label} (khoảng ${per100.toLocaleString('vi-VN')} lít/100 km, xăng ${vnd(perLitre)}/lít): **${shortVnd(cost(per100, perLitre))}** khứ hồi (khoảng ${Math.round(2 * km * per100 / 100)} lít)`
      : `- ${label} (khoảng ${per100.toLocaleString('vi-VN')} lít/100 km): **${shortVnd(cost(per100, RATES.fuelPerLitre))}** khứ hồi, trong khoảng ${shortVnd(cost(per100, RATES.fuelLow))} – ${shortVnd(cost(per100, RATES.fuelHigh))}`;
    const lines = car ? [line(car[1], car[0])] : bikeOnly ? [line('Xe máy', RATES.bikeLitresPer100Km)] : [line('Ô tô', RATES.carLitresPer100Km), line('Xe máy', RATES.bikeLitresPer100Km)];
    const split = car && people && people > 1 ? `\n\nChia ${people} người: khoảng **${shortVnd(cost(car[0], perLitre ?? RATES.fuelPerLitre) / people)}/người** tiền xăng.` : '';
    const head = perLitre ? `Mình tính theo giá xăng bạn đưa: **${vnd(perLitre)}/lít**.` : litre;
    return { reply: `${head}\n\nTiền xăng ${names}, khoảng ${Math.round(km).toLocaleString('vi-VN')} km mỗi lượt, tính cho một xe:\n${lines.join('\n')}${split}${bikeOnly ? '' : `\n\nÔ tô còn thêm phí đường bộ khoảng ${shortVnd(2 * km * RATES.carTollPerKm)} khứ hồi${car && +seats! >= 16 ? ' (xe lớn phí cao hơn)' : ''}.`}`, from, to, people };
  }
  const f = coachFare(a, b, km);
  let text = `Vé xe khách **${names}** (khoảng ${Math.round(row?.[2] ?? km).toLocaleString('vi-VN')} km), giá một chiều mỗi người:\n`;
  text += f.classes.length ? f.classes.map(c => `- ${CLASS_LABEL[c.kind]}: từ **${vnd(c.vnd)}**`).join('\n') + (f.low < f.mid ? `\n- Rẻ nhất từng thấy trên trang bán vé: khoảng ${vnd(f.low)}` : '')
    : f.listed ? `- Rẻ nhất trên trang bán vé: khoảng **${vnd(f.low)}**\n- Nên chuẩn bị khoảng **${vnd(f.mid)}** để dễ chọn giờ và chỗ` : `- Ước lượng theo quãng đường: **${vnd(f.low)} – ${vnd(f.high)}** (mình chưa tra được vé tuyến này)`;
  const runs = operatorsOn(a, b).slice(0, 3);
  if (runs.length) text += `\n\nNhà xe bạn có thể hỏi: ${runs.map(r => `${r.operator.name} ${r.current ? 'từ' : `(giá ${r.date})`} ${vnd(r.low)}${r.operator.phone ? `, gọi ${r.operator.phone}` : ''}`).join('; ')}.`;
  text += `\n\n${group} người khứ hồi hết khoảng **${shortVnd(f.mid * 2 * group)}**.`;
  if (others.length) text += ` So với cách khác: ${others.map(o => `${o.label.toLowerCase()} ~${shortVnd(o.vnd)}`).join('; ')}.`;
  return { reply: `${text}\n\nĐây là giá tham khảo tháng ${FARE_DATE}, mình chưa kiểm tra còn chỗ. Dịp Tết và lễ lớn nhà xe thường tăng 40–70%, bạn nên đặt sớm.`, from, to, people };
}

/** Đang hỏi vé xe mà nhắn "còn Thành Bưởi thì sao", "thế đi Nha Trang thì sao": ghép nhà xe, tuyến của câu trước. */
function rideFollowUp(norm: string, before?: string): string | undefined {
  if (!before || FUEL.test(before) || norm.length > 50 || !/\b(?:con|the|vay|neu|thi sao)\b/.test(norm) || /\b(?:khach san|nha hang|quan|an|choi|tour|lich|chi phi|chuyen|ngay|may bay|o to|xe may)\b/.test(norm)) return undefined;
  const now = stopsIn(norm), was = stopsIn(before), operator = operatorIn(norm) ?? operatorIn(`xe ${norm.replace(/^(?:con|the|vay|neu)(?: (?:di|xe|nha xe))* /, '')}`) ?? (now.length ? operatorIn(before) : undefined);
  if (!now.length && !operator) return undefined;
  const stops = now.length > 1 ? now : now.length && was.length ? [was[0] === now[0] ? was[1] ?? was[0] : was[0], now[0]] : was, word = (names: string) => names.split('|')[0].replace(/\(.*$/, '');
  return `gia ve xe ${operator ? word(operator.alias) : 'khach'} ${stops[0] ? `tu ${word(STOPS[stops[0]][1])}` : ''} ${stops[1] ? `di ${word(STOPS[stops[1]][1])}` : ''}`.replace(/\s+/g, ' ').trim();
}

/** null nghĩa là câu này không hỏi chi phí chuyến đi; để các phần khác trả lời. */
export async function answerTripCost(params: { message: string; draft?: CostDraft; from?: string; to?: string; lastCost?: TripCost; lastPlan?: any; catalog: () => Promise<any[]> }): Promise<CostAnswer | null> {
  const norm = normalizeVietnamese(params.message || '').normalized;
  if (PLAN.test(norm) && !(params.lastCost && COST.test(norm))) return null;
  const again = params.draft?.ride && norm.length <= 40 && /\b(?:con|the|vay|neu|thi sao)\b/.test(norm) && !/\b(?:chuyen|ngay|chi phi|tong)\b/.test(norm) ? norm.match(/\b\d{1,2} ?(?:nguoi|khach|ban)\b/)?.[0] : undefined;
  const question = again ? `${params.draft!.ride!.replace(/\b(?:cho )?\d{1,2} ?(?:nguoi|khach|ban|ve)\b/g, '')} ${again}` : norm;
  const ride = await rideReply(again ? question : rideFollowUp(norm, params.draft?.ride) ?? norm, params.draft?.from ?? params.from);
  if (ride) {
    const was: CostDraft = params.draft ?? { from: params.from, days: 3, daysStated: false, adults: 2, children: 0, peopleStated: false, budget: null };
    return { reply: ride.reply, draft: { ...was, from: ride.from ?? was.from, to: ride.to ?? was.to, ride: again ? question : rideFollowUp(norm, params.draft?.ride) ?? norm, ...(ride.people ? { adults: ride.people, children: 0, peopleStated: true } : {}) } };
  }
  const asksCost = COST.test(norm), money = moneyMentions(norm).some(m => m.amount >= 300_000);
  const asksWhere = money && WHERE.test(norm);
  const tripish = /\b(?:di|chuyen|du lich|\d+ ?(?:ngay|n|nguoi|dem))\b/.test(norm);
  const service = SERVICE.test(norm) && !/\bchi phi (?:di|chuyen|du lich|cho chuyen)\b|\bchuyen di\b|\btong\b/.test(norm);
  const followUp = !!params.draft && norm.length <= 70 && /\b(?:con|the|vay|neu|thi sao|doi|di)\b/.test(norm) && !service;
  if (service && !asksWhere || !(asksWhere || asksCost && tripish || followUp)) return null;

  const base: CostDraft = params.draft ?? { from: params.from, days: 3, daysStated: false, adults: 2, children: 0, peopleStated: false, budget: null };
  const read = readSlots(norm, base);
  // Đang có lịch trình và không nêu nơi khác, số ngày khác: nói về chính lịch đó.
  if (params.lastCost && params.lastPlan && !params.draft && asksCost && (!read.draft.to || read.draft.to === params.lastPlan.destinationCity) && !read.draft.daysStated && !read.draft.peopleStated && !asksWhere)
    return { reply: `${planCostText(params.lastCost)}\n\nChi tiết:\n${breakdown(params.lastCost)}\n\n${params.lastCost.assumptions.join(' ')}`, draft: base };
  if (!asksCost && !asksWhere && !read.changed) return null;
  const draft = { ...read.draft, ride: undefined };
  if (asksWhere && draft.budget && !travelLocations(norm, 'destination').some(l => l.role !== 'departureCity')) {
    const reply = await whereReply({ ...draft, to: undefined }, await params.catalog());
    return reply ? { reply, draft: { ...draft, to: undefined } } : null;
  }
  if (!draft.to) draft.to = params.to;
  if (!draft.to) {
    if (params.draft?.budget) { const reply = await whereReply(draft, await params.catalog()); return reply ? { reply, draft } : null; }
    return null;
  }
  const reply = await destinationReply(draft, await params.catalog());
  return reply ? { reply, draft } : null;
}
