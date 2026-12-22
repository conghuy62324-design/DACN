/**
 * Chi phí trọn chuyến cho cả nhóm: đi lại giữa hai nơi, đi lại tại chỗ, phòng, ăn uống, vé tham quan, dự phòng.
 * Phòng lấy giá trong danh mục HuGo; quãng đường lấy từ máy chủ tìm đường. Vé xe khách lấy theo tuyến ở data/coachFares.ts.
 * Đơn giá còn lại là MỨC GIẢ ĐỊNH ở RATES; sửa ở một chỗ này khi giá thay đổi.
 */
import { resolveLocation } from '../geography/vietnam.js';
import { coachFare, FARE_DATE, fareByDistance, peakOf, STOP_OF } from '../data/coachFares.js';
import { loadRoadTimes } from './roadNetworkService.js';

export const RATES = {
  fuelPerLitre: 22_500, fuelLow: 20_000, fuelHigh: 25_000, // xăng dao động 20–25 nghìn, tính ở mức giữa
  carLitresPer100Km: 8, carTollPerKm: 1_000, carSeats: 5,
  bikeLitresPer100Km: 2.2,
  planeBase: 1_500_000, planePerKm: 1_000, // khứ hồi một khách
  ferryPerson: 280_000, ferryCar: 1_100_000, // một lượt, đất liền – Phú Quốc
  taxiPerKm: 15_000, bigTaxiPerKm: 18_000, airportTaxi: 250_000,
  bikeRentPerDay: 150_000,
  breakfastAndDrinks: 90_000,
  contingency: 0.1,
};
const childShare = 0.7;

export type IntercityMode = 'plane' | 'coach' | 'car' | 'motorbike';
export interface Party { adults: number; children: number }
export interface IntercityOption { mode: IntercityMode; label: string; vnd: number; hours: number; note: string }
export interface CostLine { key: 'intercity' | 'local' | 'lodging' | 'food' | 'tickets' | 'reserve'; label: string; vnd: number; note: string }
export interface TripCost {
  total: number; low: number; high: number; perPerson: number;
  lines: CostLine[];
  budget: number | null; overBudget: number;
  alternatives: { label: string; vnd: number; hours: number; chosen: boolean }[];
  tips: string[];
  assumptions: string[];
}

/** Tâm của nơi đến/đi và sân bay gần nhất: [vĩ độ, kinh độ, sân bay, km đường bộ tới sân bay]. */
type Hub = [number, number, string?, number?];
const HUBS: Record<string, Hub> = {
  'destination:ha-noi': [21.0285, 105.8542, 'HAN', 28], 'destination:ho-chi-minh': [10.7769, 106.7009, 'SGN', 8],
  'destination:da-nang': [16.0678, 108.2208, 'DAD', 5], 'destination:hoi-an': [15.8801, 108.338, 'DAD', 30],
  'destination:hue': [16.4637, 107.5909, 'HUI', 15], 'destination:nha-trang': [12.2388, 109.1967, 'CXR', 35],
  'destination:da-lat': [11.9404, 108.4583, 'DLI', 30], 'destination:quy-nhon': [13.782, 109.2196, 'UIH', 32],
  'destination:phu-quoc': [10.2136, 103.9592, 'PQC', 9], 'destination:vung-tau': [10.346, 107.0843, 'SGN', 100],
  'destination:ha-long': [20.9517, 107.0748, 'HAN', 160], 'destination:sa-pa': [22.3364, 103.8438, 'HAN', 320],
  '01': [21.0285, 105.8542, 'HAN', 28], '79': [10.7769, 106.7009, 'SGN', 8], '48': [16.0678, 108.2208, 'DAD', 5],
  '46': [16.4637, 107.5909, 'HUI', 15], '31': [20.8449, 106.6881, 'HPH', 8], '92': [10.0452, 105.7469, 'VCA', 9],
  '04': [22.6657, 106.2522], '08': [21.8233, 105.2181, 'HAN', 130], '11': [21.386, 103.023, 'DIN', 3], '12': [22.3964, 103.4716],
  '14': [21.327, 103.9141], '15': [22.4856, 103.9707, 'HAN', 265], '19': [21.5942, 105.8482, 'HAN', 55], '20': [21.8537, 106.761, 'HAN', 160],
  '22': [20.9517, 107.0748, 'HAN', 160], '24': [21.1861, 106.0763, 'HAN', 35], '25': [21.3227, 105.4019, 'HAN', 70], '33': [20.6464, 106.0511, 'HAN', 75],
  '37': [20.2506, 105.9745, 'HAN', 115], '38': [19.8067, 105.7852, 'THD', 40], '40': [18.6796, 105.6813, 'VII', 6], '42': [18.3559, 105.8877, 'VII', 55],
  '44': [17.4689, 106.6223, 'VDH', 7], '51': [15.1214, 108.8044, 'VCL', 38], '52': [13.782, 109.2196, 'UIH', 32], '56': [12.2388, 109.1967, 'CXR', 35],
  '66': [12.6667, 108.0378, 'BMV', 9], '68': [11.9404, 108.4583, 'DLI', 30], '75': [10.9574, 106.8427, 'SGN', 35], '80': [10.5352, 106.4137, 'SGN', 50],
  '82': [10.3600, 106.3600, 'SGN', 75], '86': [10.2537, 105.9722, 'VCA', 45], '91': [10.0125, 105.0809], '96': [9.1769, 105.1524, 'CAH', 3],
};
const HA_TIEN: [number, number] = [10.3831, 104.4878];
const BIG_AIRPORTS = new Set(['HAN', 'SGN', 'DAD']);
const AIRPORTS: Record<string, [number, number]> = {
  HAN: [21.214, 105.803], SGN: [10.818, 106.652], DAD: [16.044, 108.199], HUI: [16.401, 107.703], CXR: [11.998, 109.219], DLI: [11.75, 108.367],
  UIH: [13.955, 109.042], PQC: [10.169, 103.993], HPH: [20.819, 106.725], VCA: [10.085, 105.712], DIN: [21.397, 103.008], THD: [19.902, 105.468],
  VII: [18.737, 105.671], VDH: [17.515, 106.59], VCL: [15.403, 108.706], BMV: [12.668, 108.12], CAH: [9.177, 105.178],
};

const km = (a: readonly number[], b: readonly number[]) =>
  Math.hypot((a[0] - b[0]) * 111.2, (a[1] - b[1]) * 111.2 * Math.cos((a[0] + b[0]) / 2 * Math.PI / 180));
const round = (n: number, step = 10_000) => Math.round(n / step) * step;
export const shortVnd = (n: number) => n >= 995_000 ? `${(Math.round(n / 100_000) / 10).toLocaleString('vi-VN')} triệu` : `${Math.max(0, Math.round(n / 10_000) * 10)}.000đ`;
const heads = (p: Party) => p.adults + p.children;
const shares = (p: Party) => p.adults + p.children * childShare;

/** Một phòng cho hai người lớn; mỗi phòng thêm được hai trẻ em. */
export const roomsFor = (party: Party) => Math.max(1, Math.ceil(party.adults / 2), Math.ceil(heads(party) / 4));

const hubOf = (city: string) => { const geo = resolveLocation(city); return geo ? HUBS[geo.id] : undefined; };
const stopOf = (city: string) => STOP_OF[resolveLocation(city)?.id ?? ''];
const thousands = (n: number) => Math.round(n / 1000).toLocaleString('vi-VN');

/** Các cách đi giữa hai nơi, tiền khứ hồi cho cả nhóm. `quick` bỏ qua máy chủ tìm đường. */
export async function intercityOptions(from: string, to: string, party: Party, quick = false, when: { date?: string; tier?: Tier } = {}): Promise<{ km: number; options: IntercityOption[] } | null> {
  const a = hubOf(from), b = hubOf(to);
  if (!a || !b) return null;
  const straight = km([a[0], a[1]], [b[0], b[1]]);
  if (straight < 5) return { km: 0, options: [] };
  const island = [a, b].filter(h => h[2] === 'PQC').length === 1;
  const land = (h: Hub): [number, number] => h[2] === 'PQC' ? HA_TIEN : [h[0], h[1]];
  const p = { latitude: land(a)[0], longitude: land(a)[1] }, q = { latitude: land(b)[0], longitude: land(b)[1] };
  const road = quick ? undefined : (await loadRoadTimes([p, q], 'car', 2500).catch(() => undefined))?.leg(p, q);
  const distance = road ? road.meters / 1000 : km(land(a), land(b)) * 1.35;
  const driving = (road ? road.seconds / 3600 : distance / 55) + (island ? 2.5 : 0);
  const people = heads(party), far = Math.round(distance).toLocaleString('vi-VN');
  const ferry = island ? 2 * people * RATES.ferryPerson : 0, sea = island ? ', cả tàu/phà ra đảo' : '';
  const options: IntercityOption[] = [];
  const airA = a[2], airB = b[2];
  if (airA && airB && airA !== airB && straight >= 200 && (BIG_AIRPORTS.has(airA) || BIG_AIRPORTS.has(airB))) {
    const flight = km(AIRPORTS[airA], AIRPORTS[airB]);
    const transferKm = [a[3]!, b[3]!].filter(n => n > 45).reduce((n, v) => n + v, 0);
    const transfer = transferKm ? 2 * people * fareByDistance(transferKm) : 0;
    const cars = Math.ceil(people / 6), taxi = 2 * cars * RATES.airportTaxi;
    options.push({ mode: 'plane', label: 'Máy bay', hours: Math.round((flight / 650 + 2.8 + transferKm / 55) * 10) / 10,
      vnd: round(people * (RATES.planeBase + flight * RATES.planePerKm) + transfer + taxi),
      note: `vé khứ hồi ${people} khách, taxi sân bay${transferKm ? `, xe nối ${transferKm} km` : ''}` });
  }
  const fare = coachFare(stopOf(from), stopOf(to), distance), peak = peakOf(when.date);
  const ticket = (when.tier === 'save' ? fare.low : when.tier === 'comfort' ? fare.high : fare.mid) * (1 + (peak?.extra ?? 0));
  options.push({ mode: 'coach', label: 'Xe khách', hours: Math.round(driving * 11.5) / 10,
    vnd: round(2 * people * ticket + ferry), note: `${people} khách khứ hồi, vé khoảng ${thousands(ticket)} nghìn/lượt${peak ? ` đã cộng phụ thu ${peak.name}` : ` (${thousands(fare.low)}–${thousands(fare.high)} nghìn tùy loại xe)`}${fare.listed ? '' : ', ước lượng theo quãng đường'}${sea}` });
  const cars = Math.ceil(people / RATES.carSeats), perKm = RATES.carLitresPer100Km / 100 * RATES.fuelPerLitre + RATES.carTollPerKm;
  options.push({ mode: 'car', label: 'Ô tô riêng', hours: Math.round(driving * 10) / 10,
    vnd: round(2 * cars * distance * perKm + ferry + (island ? 2 * cars * RATES.ferryCar : 0)), note: `xăng và phí đường bộ khứ hồi ${cars > 1 ? cars + ' xe, ' : ''}khoảng ${far} km/lượt, xăng ${RATES.fuelPerLitre.toLocaleString('vi-VN')}đ/lít${sea}` });
  const bikes = Math.ceil(people / 2);
  if (distance <= 450) options.push({ mode: 'motorbike', label: 'Xe máy riêng', hours: Math.round(driving * 13) / 10,
    vnd: round(2 * bikes * distance * RATES.bikeLitresPer100Km / 100 * RATES.fuelPerLitre + ferry), note: `xăng khứ hồi ${bikes} xe, khoảng ${far} km/lượt, ${RATES.fuelPerLitre.toLocaleString('vi-VN')}đ/lít${sea}` });
  return { km: Math.round(distance), options };
}

/** Khách nói rõ thì theo khách; không thì đi đường bộ khi gần, máy bay khi quá xa. */
export function chooseIntercity(options: IntercityOption[], wanted: IntercityMode | undefined, transportation: 'car' | 'motorbike' = 'car'): IntercityOption | undefined {
  const pick = (mode: IntercityMode) => options.find(o => o.mode === mode);
  if (wanted && pick(wanted)) return pick(wanted);
  const own = pick(transportation);
  if (own && own.hours <= (transportation === 'motorbike' ? 4 : 11)) return own;
  return (pick('coach')?.hours ?? 0) > 11 ? pick('plane') ?? pick('coach') : pick('coach');
}

/** Đi lại tại nơi đến: xe riêng thì tốn xăng; đi máy bay hoặc xe khách thì thuê xe máy hoặc gọi taxi. */
function localTransport(kmTotal: number, days: number, party: Party, transportation: 'car' | 'motorbike', intercity?: IntercityMode): { vnd: number; note: string } {
  const people = heads(party), bikes = Math.ceil(people / 2), far = Math.max(1, Math.round(kmTotal)).toLocaleString('vi-VN');
  const bikeFuel = bikes * kmTotal * RATES.bikeLitresPer100Km / 100 * RATES.fuelPerLitre;
  if (transportation === 'motorbike') return intercity === 'motorbike'
    ? { vnd: round(bikeFuel), note: `xăng ${bikes} xe máy, khoảng ${far} km` }
    : { vnd: round(bikes * days * RATES.bikeRentPerDay + bikeFuel), note: `thuê ${bikes} xe máy ${days} ngày và xăng, khoảng ${far} km` };
  if (intercity === 'car') return { vnd: round(Math.ceil(people / RATES.carSeats) * kmTotal * RATES.carLitresPer100Km / 100 * RATES.fuelPerLitre), note: `xăng ô tô, khoảng ${far} km` };
  const big = Math.ceil(people / 7), rate = people <= 4 ? RATES.taxiPerKm : big * RATES.bigTaxiPerKm;
  return { vnd: round(kmTotal * rate), note: `taxi, khoảng ${far} km` };
}

interface Parts { local: { vnd: number; note: string }; lodging: { vnd: number; note: string }; food: { vnd: number; note: string }; tickets: { vnd: number; note: string } }
function assemble(parts: Parts, party: Party, choice: { option?: IntercityOption; options: IntercityOption[]; known: boolean }, budget: number | null): TripCost {
  const lines: CostLine[] = [];
  if (choice.option) lines.push({ key: 'intercity', label: `Đi và về: ${choice.option.label.toLowerCase()}`, vnd: choice.option.vnd, note: choice.option.note });
  lines.push({ key: 'lodging', label: 'Phòng nghỉ', ...parts.lodging }, { key: 'food', label: 'Ăn uống', ...parts.food },
    { key: 'tickets', label: 'Vé tham quan', ...parts.tickets }, { key: 'local', label: 'Đi lại tại chỗ', ...parts.local });
  const before = lines.reduce((n, l) => n + l.vnd, 0);
  lines.push({ key: 'reserve', label: 'Dự phòng', vnd: round(before * RATES.contingency), note: '10% cho phát sinh, quà, gửi xe' });
  const total = lines.reduce((n, l) => n + l.vnd, 0);
  return {
    total, low: round(total * 0.88, 100_000), high: round(total * 1.15, 100_000), perPerson: round(total / heads(party)), lines,
    budget, overBudget: budget ? Math.max(0, total - budget) : 0,
    alternatives: choice.options.map(o => ({ label: o.label, vnd: o.vnd, hours: o.hours, chosen: o === choice.option })), tips: [],
    assumptions: [
      'Giá phòng là giá tham khảo từ danh mục HuGo; chưa kiểm tra còn phòng hay giá theo ngày.',
      `Vé xe khách tham khảo giá công khai tháng ${FARE_DATE}; xăng tính ${RATES.fuelPerLitre.toLocaleString('vi-VN')}đ/lít, mức giữa của khoảng 20–25 nghìn.`,
      'Vé máy bay, taxi và bữa ăn chưa có giá là mức ước lượng; lễ Tết và đặt sát ngày thường đắt hơn.',
      ...(choice.known ? [] : ['Chưa tính tiền đi và về vì chưa rõ nơi xuất phát.']),
    ],
  };
}

export interface PlanCostInput { plan: any; from: string; wanted?: IntercityMode; budget: number | null; catalog?: any[] }

/** Chi phí của một lịch trình đã lập, kèm cách tiết kiệm có con số. */
export async function costOfPlan({ plan, from, wanted, budget, catalog }: PlanCostInput): Promise<TripCost> {
  const party = { adults: plan.adults, children: plan.children || 0 }, days = plan.days.length, nights = Math.max(0, days - 1);
  const found = await intercityOptions(from, plan.destinationCity, party, false, { date: plan.startDate ?? plan.days[0]?.date });
  const option = found && chooseIntercity(found.options, wanted, plan.transportation);
  const acts = plan.days.flatMap((d: any) => d.activities);
  const sum = (category: string) => acts.filter((a: any) => a.category === category).reduce((n: number, a: any) => n + (a.estimatedCostVND || 0), 0);
  const meters = acts.reduce((n: number, a: any) => n + (a.transitBeforeMeters || 0), 0);
  const lodging = plan.days.reduce((n: number, d: any) => n + (d.lodgingEstimatedCostVND || 0), 0), rooms = roomsFor(party), hotel = plan.hotelSuggestion;
  const meals = acts.filter((a: any) => a.category === 'food').length;
  const cost = assemble({
    // Cộng 20% cho đoạn tìm chỗ đậu, đi ăn thêm; lịch chưa có quãng đường thì giả định 25 km/ngày.
    local: localTransport(meters ? meters / 1000 * 1.2 : 25 * days, days, party, plan.transportation, option?.mode),
    lodging: { vnd: lodging, note: nights ? `${rooms} phòng × ${nights} đêm${hotel ? ` tại ${hotel.name}` : ''}` : 'đi trong ngày, không ngủ lại' },
    food: { vnd: round(sum('food') + shares(party) * days * RATES.breakfastAndDrinks), note: `${meals} bữa chính trong lịch, thêm ăn sáng và nước uống` },
    tickets: { vnd: round(sum('sightseeing')), note: `${acts.filter((a: any) => a.category === 'sightseeing').length} điểm; nơi miễn phí tính 0đ` },
  }, party, { option: option || undefined, options: found?.options ?? [], known: !!found }, budget);
  const peak = peakOf(plan.startDate ?? plan.days[0]?.date);
  if (peak) cost.assumptions.unshift(`Ngày đi trúng dịp ${peak.name}: vé xe khách đã cộng thêm khoảng ${Math.round(peak.extra * 100)}%; phòng và vé máy bay cũng có thể tăng, nên đặt sớm.`);
  // Gợi ý tiết kiệm: chỉ nêu khi có số thật để so.
  const tripKm = meters ? meters / 1000 * 1.2 : 25 * days, localNow = cost.lines.find(l => l.key === 'local')!.vnd;
  if (option) {
    // So cả tiền đi lại tại chỗ: bỏ xe nhà thì đến nơi phải thuê xe máy hoặc gọi taxi.
    const withRide = (mode: IntercityMode) => (['motorbike', 'car'] as const).map(t => ({ by: t, vnd: localTransport(tripKm, days, party, t, mode).vnd })).sort((x, y) => x.vnd - y.vnd)[0];
    const others = found!.options.filter(o => o !== option && !(o.mode === 'motorbike' && found!.km > 250) && !(o.mode === 'car' && option.mode !== 'car'))
      .map(o => { const there = withRide(o.mode); return { o, there, save: option.vnd + localNow - o.vnd - there.vnd }; });
    const extra = (x: typeof others[number]) => x.o.mode === 'motorbike' ? '' : x.there.by === 'motorbike' ? ', đến nơi thuê xe máy' : ', đến nơi đi taxi';
    const cheaper = others.filter(x => x.save > 200_000 && x.o.hours <= option.hours + 10).sort((x, y) => y.save - x.save)[0];
    if (cheaper) cost.tips.push(`Đi ${cheaper.o.label.toLowerCase()}${extra(cheaper)}: bớt khoảng ${shortVnd(cheaper.save)}, mất chừng ${Math.round(cheaper.o.hours)} giờ mỗi lượt.`);
    const faster = others.find(x => x !== cheaper && x.o.mode === 'plane' && option.hours - x.o.hours >= 4 && x.save > -0.15 * cost.total);
    if (faster) cost.tips.push(`Đi máy bay${extra(faster)}: mỗi lượt nhanh hơn khoảng ${Math.round(option.hours - faster.o.hours)} giờ, ${faster.save >= 0 ? 'tiền gần như ngang' : `tốn thêm khoảng ${shortVnd(-faster.save)}`}.`);
  }
  const bikes = Math.ceil((party.adults + party.children) / 2), local = cost.lines.find(l => l.key === 'local')!;
  if (plan.transportation === 'car' && option?.mode !== 'car' && bikes <= 3) {
    const byBike = localTransport(tripKm, days, party, 'motorbike', option?.mode);
    if (local.vnd - byBike.vnd > 200_000) cost.tips.push(`Thuê ${bikes} xe máy thay taxi tại ${plan.destinationCity}: bớt khoảng ${shortVnd(local.vnd - byBike.vnd)}.`);
  }
  if (nights && catalog && lodging) {
    const perNight = lodging / nights / rooms, target = perNight * 0.7;
    const cheaper = catalog.filter(p => p.category === 'hotel' && p.city === plan.destinationCity && p.id !== hotel?.id && Number(p.priceFrom) > 0 && Number(p.priceFrom) <= target)
      .sort((a, b) => Number(b.rating || 0) - Number(a.rating || 0) || Number(a.priceFrom) - Number(b.priceFrom))[0];
    if (cheaper) cost.tips.push(`Đổi sang ${cheaper.name} (từ ${shortVnd(Number(cheaper.priceFrom))}/đêm): bớt khoảng ${shortVnd((perNight - Number(cheaper.priceFrom)) * nights * rooms)}.`);
    if (nights > 1 && cost.overBudget) cost.tips.push(`Bớt một đêm: giảm khoảng ${shortVnd(perNight * rooms + (cost.lines.find(l => l.key === 'food')!.vnd) / days)}.`);
  }
  return cost;
}

/** Tiền phòng tối đa cho cả chuyến để tổng vẫn vừa ngân sách khách nêu. */
export async function lodgingAllowance(input: { departureCity: string; destinationCity: string; transportation: 'car' | 'motorbike'; totalBudget: number; startDate?: string } & Party, days: number, wanted?: IntercityMode): Promise<number> {
  const found = await intercityOptions(input.departureCity, input.destinationCity, input, false, { date: input.startDate });
  const ride = found ? chooseIntercity(found.options, wanted, input.transportation)?.vnd ?? 0 : 0;
  return Math.max(0, input.totalBudget / (1 + RATES.contingency) - ride - shares(input) * days * 450_000);
}

export type Tier = 'save' | 'mid' | 'comfort';
export const TIERS: Record<Tier, { label: string; quantile: number; foodPerDay: number; ticketsPerDay: number }> = {
  save: { label: 'Tiết kiệm', quantile: 0.1, foodPerDay: 220_000, ticketsPerDay: 60_000 },
  mid: { label: 'Vừa phải', quantile: 0.4, foodPerDay: 350_000, ticketsPerDay: 150_000 },
  comfort: { label: 'Thoải mái', quantile: 0.75, foodPerDay: 600_000, ticketsPerDay: 300_000 },
};

export interface QuickAsk extends Party { from?: string; to: string; days: number; wanted?: IntercityMode; transportation?: 'car' | 'motorbike'; budget: number | null }
/** Ước lượng trước khi có lịch: giá phòng theo mức trong danh mục của chính nơi đến. */
export async function quickEstimate(ask: QuickAsk, tier: Tier, catalog: any[], quick = false): Promise<TripCost | null> {
  const prices = catalog.filter(p => p.category === 'hotel' && p.city === ask.to && Number(p.priceFrom) > 0).map(p => Number(p.priceFrom)).sort((a, b) => a - b);
  if (!prices.length) return null;
  const level = TIERS[tier], room = prices[Math.floor((prices.length - 1) * level.quantile)], nights = Math.max(0, ask.days - 1), rooms = roomsFor(ask);
  const found = ask.from ? await intercityOptions(ask.from, ask.to, ask, quick, { tier }) : null;
  // Mức tiết kiệm mà khách chưa chọn phương tiện: lấy cách đi rẻ nhất còn chấp nhận được (≤ 20 giờ/lượt, xe máy chỉ khi gần).
  const cheapest = tier === 'save' && !ask.wanted && found
    ? found.options.filter(o => o.hours <= 20 && (o.mode !== 'motorbike' || ask.transportation === 'motorbike' || found.km <= 150)).sort((x, y) => x.vnd - y.vnd)[0]
    : undefined;
  const option = cheapest ?? (found && chooseIntercity(found.options, ask.wanted, ask.transportation));
  return assemble({
    local: localTransport((tier === 'save' ? 20 : 30) * ask.days, ask.days, ask, ask.transportation ?? (tier === 'save' ? 'motorbike' : 'car'), option?.mode),
    lodging: { vnd: room * nights * rooms, note: nights ? `${rooms} phòng × ${nights} đêm, khoảng ${shortVnd(room)}/đêm` : 'đi trong ngày, không ngủ lại' },
    food: { vnd: round(shares(ask) * ask.days * level.foodPerDay), note: `khoảng ${shortVnd(level.foodPerDay)}/người/ngày` },
    tickets: { vnd: round(shares(ask) * ask.days * level.ticketsPerDay), note: 'mức trung bình; khu vui chơi lớn tính riêng' },
  }, ask, { option: option || undefined, options: found?.options ?? [], known: !!found }, ask.budget);
}
