/**
 * Suy ra cách tham quan hợp lý của một địa điểm: ở lại bao lâu, nên đến lúc nào trong ngày.
 * Chỉ dựa vào tên, điểm nổi bật trong danh mục và giờ mặt trời; đây là giả định lập kế hoạch, không phải giờ mở cửa.
 * Danh mục có `duration` hoặc `openingHours` thì trình lập lịch luôn ưu tiên dữ liệu đó.
 */
export interface VisitTraits {
  minutes: number;
  /** true khi nhận ra loại địa điểm; false là mức 90 phút mặc định. */
  typed: boolean;
  /** Khung giờ đẹp: bắt đầu từ `from`, xong trước `to` (phút trong ngày). */
  best?: { from: number; to: number; why: string };
  /** Chỉ đáng đến buổi tối (chợ đêm, cầu lên đèn). */
  night: boolean;
  /** Ngoài trời, tránh nắng gắt 10:30–15:00. */
  avoidNoon: boolean;
  /** Có hoạt động riêng cuối tuần. */
  weekend: boolean;
}

const plain = (value: unknown) => String(value ?? '').normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLowerCase();

/** Giờ mọc và lặn (phút trong ngày, giờ Việt Nam), sai số vài phút. */
export function sunTimes(latitude: number, longitude: number, date: string): { rise: number; set: number } {
  const day = Math.floor((Date.parse(date + 'T00:00:00Z') - Date.UTC(+date.slice(0, 4), 0, 0)) / 86_400_000);
  const rad = Math.PI / 180, b = 360 / 365 * (day - 81) * rad;
  const declination = 23.45 * Math.sin(b) * rad;
  const equation = 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b);
  const cos = (Math.sin(-0.833 * rad) - Math.sin(latitude * rad) * Math.sin(declination)) / (Math.cos(latitude * rad) * Math.cos(declination));
  const half = Math.acos(Math.max(-1, Math.min(1, cos))) / rad * 4;
  const noon = 720 + 4 * (105 - longitude) - equation;
  return { rise: Math.round(noon - half), set: Math.round(noon + half) };
}
const clock = (minute: number) => `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;

export function visitTraits(place: any, date: string): VisitTraits {
  const name = plain(place?.name), marks = plain((Array.isArray(place?.highlights) ? place.highlights : []).join(' | '));
  const all = name + ' | ' + marks;
  const sun = sunTimes(Number.isFinite(place?.latitude) ? place.latitude : 16, Number.isFinite(place?.longitude) ? place.longitude : 107, date);
  const make = (minutes: number, extra: Partial<VisitTraits> = {}): VisitTraits =>
    ({ minutes, typed: true, night: false, avoidNoon: false, weekend: /cuoi tuan/.test(marks), ...extra });
  const evening = (why: string) => ({ from: Math.max(1080, sun.set + 10), to: 1320, why });
  const sunset = (minutes: number) => ({ from: sun.set - minutes - 5, to: sun.set + 20, why: `kịp ngắm hoàng hôn (mặt trời lặn khoảng ${clock(sun.set)})` });

  if (/cho dem|pho di bo/.test(name)) return make(75, { night: true, best: evening('chợ và phố đêm nhộn nhịp sau khi trời tối') });
  if (/^cau /.test(name)) return /phun lua|den led|len den|dem/.test(marks)
    ? make(45, { night: true, best: evening(/phun lua/.test(marks) ? 'cầu đẹp nhất khi lên đèn; kiểm tra lịch phun lửa trước khi đi' : 'cầu đẹp nhất khi lên đèn') }) : make(45);
  if (/asia park|cong vien chau a|da nang downtown/.test(name)) return make(150, { best: { from: 930, to: 1290, why: 'khu vui chơi đông vui và lên đèn từ chiều; kiểm tra giờ mở cửa trước khi đi' } });
  if (/vinwonders|vinpearl safari|safari|sun world|cong vien giai tri|cong vien nuoc|ba na hills/.test(name) || /roller coaster|tro choi/.test(marks))
    return make(300, { best: { from: 450, to: 1050, why: 'khu vui chơi lớn nên cần gần trọn ngày' } });
  if (/cap treo/.test(all)) return make(240, { best: { from: 450, to: 960, why: 'đi cáp treo sớm để có thời gian trên đỉnh' } });
  if (/^bai |bai bien|bai tam|beach/.test(name)) {
    if (/binh minh/.test(marks)) return make(90, { avoidNoon: true, best: { from: 420, to: 600, why: 'biển buổi sáng mát và vắng' } });
    return make(105, { avoidNoon: true, best: /hoang hon/.test(marks) ? sunset(105) : { from: 420, to: sun.set + 10, why: 'đi sáng sớm hoặc chiều mát, tránh nắng gắt giữa trưa' } });
  }
  if (/hoang hon/.test(marks)) return make(75, { best: sunset(75) });
  if (/^(dinh|nui) (?!bao dai|doc lap)|trekking|san may|leo nui|thung lung muong hoa/.test(name + ' | ' + marks))
    return make(150, { avoidNoon: true, best: { from: 420, to: 690, why: 'đi sớm mát hơn và tầm nhìn thường thoáng hơn' } });
  if (/ban dao|vuon quoc gia|khu bao ton/.test(name)) return make(150, { best: { from: 420, to: 1020, why: 'đi ban ngày vì đường đèo' } });
  if (/pho co/.test(name)) return make(120, { best: /den long|cho dem|am thuc/.test(marks) ? { from: 930, to: 1290, why: 'phố cổ đẹp từ chiều đến lúc lên đèn' } : undefined });
  if (/lang chu tich/.test(name)) return make(120, { best: { from: 450, to: 660, why: 'lăng thường chỉ đón khách buổi sáng; kiểm tra ngày mở cửa trước khi đi' } });
  if (/hai dang|mui /.test(name)) return make(60, { best: { from: 420, to: sun.set + 10, why: 'cần ánh sáng ban ngày để ngắm cảnh' } });
  if (/bao tang|hoi quan|nha co |hoang thanh|dai noi|^cung |dinh |dinh thu|den |chua |nha tho|van mieu|nha tu|di tich|lang /.test(name + ' ')) return make(75, { best: { from: 450, to: 1020, why: 'điểm tham quan ban ngày' } });
  if (/^cho /.test(name)) return make(60, { best: { from: 420, to: 1050, why: 'chợ ngày, nên đi trước khi các sạp dọn hàng' } });
  if (/^(ban|lang|thac|thung lung|vuon|doi|dao|hang|dong) /.test(name)) return make(90, { best: { from: 450, to: sun.set, why: 'cảnh ngoài trời nên đi ban ngày' } });
  return { minutes: 90, typed: false, night: false, avoidNoon: false, weekend: /cuoi tuan/.test(marks) };
}

/**
 * Tiền vé ước lượng khi danh mục không có giá: nơi công cộng là 0đ, còn lại theo loại hình.
 * Đối chiếu với các điểm cùng loại đã có giá trong danh mục. Không nhận ra loại thì trả undefined.
 */
export function ticketGuess(value: unknown): number | undefined {
  const name = plain(value);
  // Bỏ dấu thì "Đỉnh" và "Dinh" giống nhau.
  if (/^đỉnh/i.test(String(value ?? '').normalize('NFC').trim())) return /fansipan/.test(name) ? 800_000 : 70_000;
  if (/nha hat lon|chu tich ho chi minh|vinh (?:lang co|van phong)|^(?:dam|ran|dinh than|tu vien) |tinh xa|phat dai|quoc hoc|lo gach|^khu do thi/.test(name)) return 0;
  if (/thanh dia my son|yang bay/.test(name)) return 150_000;
  if (/hai duong hoc|thao cam vien|dien hon chen|dat nung|sun wheel/.test(name)) return 60_000;
  if (/ho may park/.test(name)) return 400_000;
  if (/vinwonders|vinpearl|safari|ba na/.test(name)) return 750_000;
  if (/cap treo|hon thom|sun world|asia park|cong vien chau a|da nang downtown/.test(name)) return 400_000;
  if (/cau kinh/.test(name)) return 400_000;
  if (/khoang nong|tam bun|suoi khoang|cong vien nuoc|nui than tai/.test(name)) return 350_000;
  if (/thuy cung/.test(name)) return 170_000;
  if (/^(hon|dao|cu lao|vinh|quan dao) |^hang .*ha long|lan ngam san ho/.test(name) && !/hon chong|hon trong mai|hon ba vung tau/.test(name)) return 290_000;
  if (/^cho |pho di bo|pho co|^pho |^duong |^hem |^cau |^ho (?!may|vo cuc)|^bai |bai bien|bai tam|^bien |quang truong|nha tho|^chua |thien vien|^den |buu dien|^deo |ban dao|hai dang|ben du thuyen|^cay |^nui |^mui |chung cu|cot co|grand world|^cong vien (?!suoi|du lich|dat nung)|hon chong|hon trong mai|hon ba vung tau|^ghenh da|tuong (?:chua|phat)/.test(name)) return 0;
  if (/bao tang|hoi quan|nha co|di tich|nha tu|^dinh |^cung |^thap |^ga |bach dinh|van mieu/.test(name)) return 45_000;
  if (/hoang thanh|dai noi|^lang (?:vua|khai|tu duc|minh mang|gia long)/.test(name)) return 120_000;
  if (/khu du lich|vuon|doi |thac|^ban |^lang |thung lung|trekking|suoi|rung|hang |dong |canh dong|nong trai|ho vo cuc|ho may|cong troi|eo gio|khu bao ton|ghenh|hoa/.test(name)) return 80_000;
  if (/nha hat|show|mua roi|bieu dien/.test(name)) return 200_000;
  return undefined;
}

/**
 * Nơi xe không tới được: đi đường bộ tới ga cáp treo hoặc bến tàu rồi đi tiếp.
 * Tọa độ ga và bến lấy từ OpenStreetMap; số phút gồm cả chờ, là giả định lập kế hoạch chứ không phải lịch tàu.
 */
export interface PlaceAccess { kind: 'cable' | 'boat' | 'shuttle'; name: string; station: { latitude: number; longitude: number }; minutes: number }
type Area = [kind: PlaceAccess['kind'], name: string, latitude: number, longitude: number, radiusKm: number, station: [number, number], minutes: number];
const HA_LONG: [number, number] = [20.953276, 107.055705], CAU_DA: [number, number] = [12.207045, 109.216771], LONG_PHU: [number, number] = [12.375701, 109.197037];
const AREAS: Area[] = [
  ['cable', 'ga cáp treo Bà Nà', 15.9965, 107.9905, 2, [16.02541, 108.03177], 30],
  ['cable', 'ga cáp treo Fansipan', 22.3045, 103.7750, 2.5, [22.33708, 103.82432], 30],
  ['shuttle', 'cổng Vườn quốc gia Bạch Mã', 16.1996, 107.8576, 2, [16.223216, 107.88284], 45],
  ['cable', 'ga cáp treo Vinpearl Nha Trang', 12.2175, 109.2410, 2.3, [12.202812, 109.217296], 25],
  ['cable', 'ga cáp treo An Thới', 9.9565, 104.0180, 2.2, [10.027258, 104.007072], 30],
  ['boat', 'bến tàu Cầu Đá', 12.1951, 109.2258, 1, CAU_DA, 20],
  ['boat', 'bến tàu Cầu Đá', 12.1748, 109.2432, 1.5, CAU_DA, 25],
  ['boat', 'bến tàu Cầu Đá', 12.1667, 109.3071, 1.5, CAU_DA, 45],
  ['boat', 'bến tàu Cầu Đá', 12.0402, 109.3250, 2, CAU_DA, 75],
  ['boat', 'bến tàu Long Phú', 12.3598, 109.2136, 0.9, LONG_PHU, 25],
  ['boat', 'bến tàu Long Phú', 12.4052, 109.2384, 1.2, LONG_PHU, 40],
  ['boat', 'bến tàu Ninh Vân', 12.3583, 109.2771, 3, [12.345154, 109.202187], 30],
  ['boat', 'bến tàu Vạn Giã', 12.7178, 109.3037, 2, [12.68912, 109.222754], 40],
  ['boat', 'cảng tàu khách Hạ Long', 20.8500, 107.0900, 8.2, HA_LONG, 60],
  ['boat', 'cảng tàu khách Hạ Long', 20.9090, 107.0200, 2.8, HA_LONG, 45],
  ['boat', 'cảng tàu khách Hạ Long', 20.9261, 107.2552, 5, HA_LONG, 90],
  ['boat', 'cảng Cửa Đại', 15.9589, 108.5057, 5, [15.878394, 108.388083], 35],
  ['boat', 'cảng An Thới', 9.9150, 104.0190, 2, [10.012582, 104.014796], 45],
  ['boat', 'bến Nhơn Hải', 13.7644, 109.2984, 0.6, [13.768419, 109.290198], 20],
  ['boat', 'bến tàu Quy Nhơn', 13.6201, 109.3505, 2, [13.768773, 109.251131], 45],
];
/** Đường chim bay có tính ga cáp treo, bến tàu: khoảng cách phần đường bộ và số phút đi tiếp. */
export function reachable(from: { latitude: number; longitude: number }, to: { latitude: number; longitude: number }) {
  const a = placeAccess(from.latitude, from.longitude), b = placeAccess(to.latitude, to.longitude);
  return a && b && a.name === b.name ? { from, to, extraMinutes: 0 } : { from: a?.station ?? from, to: b?.station ?? to, extraMinutes: (a?.minutes ?? 0) + (b?.minutes ?? 0) };
}
export function placeAccess(latitude: number, longitude: number): PlaceAccess | undefined {
  const area = AREAS.find(([, , lat, lon, radiusKm]) =>
    Math.hypot((latitude - lat) * 111.2, (longitude - lon) * 111.2 * Math.cos(latitude * Math.PI / 180)) <= radiusKm);
  return area && { kind: area[0], name: area[1], station: { latitude: area[5][0], longitude: area[5][1] }, minutes: area[6] };
}
