/**
 * Đổi tên tỉnh cũ (trước 1/7/2025) sang 34 tỉnh, thành hiện hành, theo danh mục trong geography/vietnam.ts.
 * Chỉ đổi cấp tỉnh, thành phố hay thị xã thuộc tỉnh và đặc khu Phú Quốc; phường, xã và quận, huyện giữ như dữ liệu gốc vì không đủ căn cứ để đổi.
 */
import { DESTINATIONS, PROVINCES, geoFold } from '../geography/vietnam.js';

const bare = (value: string) => geoFold(value).replace(/^(?:tinh|thanh pho|thi xa|dac khu|tp)\s+/, '').replace(/\s+/g, ' ').trim();
const legacy = new Map(PROVINCES.flatMap((p) => (p.legacyNames ?? []).map((old) => [bare(old), p.name] as const)));
const current = new Map(PROVINCES.map((p) => [bare(p.name), p.name] as const));

/** Thành phố, thị xã thuộc tỉnh không còn từ 1/7/2025; giữ tên địa danh du lịch, ví dụ "Hội An". */
const towns = new Map(DESTINATIONS.filter((d) => !current.has(bare(d.name))).map((d) => [bare(d.name), d.name] as const));

export function currentProvince(province: string): string {
  const key = bare(province);
  return legacy.get(key) ?? current.get(key) ?? province;
}

export function currentAddress(address: string): string {
  const parts = address.split(',').map((part) => part.trim());
  parts.forEach((part, i) => {
    if (bare(part) === 'phu quoc' && /^(thành phố|tp\.?)\s/i.test(part)) parts[i] = 'Đặc khu Phú Quốc';
    else if (i > 0 && /^(thành phố|thị xã|tp\.?)\s/i.test(part) && towns.has(bare(part))) parts[i] = towns.get(bare(part))!;
    // Tên tỉnh chỉ nằm ở hai phần cuối; phần trước có thể là tên đường.
    else if (i > 0 && i >= parts.length - 2 && legacy.has(bare(part))) parts[i] = legacy.get(bare(part))!;
  });
  return parts.filter((part, i) => i === parts.length - 1 || bare(part) !== bare(parts[i + 1])).join(', ');
}
