import type { Place } from '../../types';

// The public catalog currently repeats one skyline per city. Prefer a new
// service-specific upload whenever the catalog stops using that shared set.
const images: Record<string, string> = {
  a01: '/images/explore/a01.webp',
  a02: '/images/explore/a02.webp',
  a03: '/images/explore/a03.webp',
  a04: '/images/explore/a04.webp',
  a05: '/images/explore/a05.webp',
  a06: '/images/explore/a06.webp',
  a07: '/images/explore/a07.webp',
  a08: '/images/explore/a08.webp',
  a09: '/images/explore/a09.webp',
  a10: '/images/explore/a10.webp',
  a11: '/images/hugo-guide/gate.webp',
  a12: '/images/explore/a12.webp',
  a13: '/images/explore/a13.webp',
  a16: '/images/explore/a16.webp',
  a17: '/images/explore/a17.webp',
  a18: '/images/explore/a18.webp',
  a19: '/images/explore/a19.webp',
  a20: '/images/explore/a20.webp',
  a21: '/images/explore/a21.webp',
  a22: '/images/explore/a22.webp',
  a23: '/images/explore/a23.webp',
  a24: '/images/explore/a24.webp',
  a25: '/images/explore/a25.webp',
  a26: '/images/explore/a26.webp',
  a27: '/images/explore/a27.webp',
  a28: '/images/explore/a28.webp',
  a29: '/images/explore/a29.webp',
  a30: '/images/explore/a30.webp',
  a31: '/images/explore/a31.webp',
  a32: '/images/explore/a32.webp',
  a34: '/images/explore/a34.webp',
  a35: '/images/explore/a35.webp',
  a36: '/images/explore/a36.webp',
  a37: '/images/explore/a37.webp',
  a38: '/images/explore/a38.webp',
  a39: '/images/travel/ha-long-bay-1280.webp',
  a41: '/images/explore/a41.webp',
  a42: '/images/explore/a42.webp',
  a43: '/images/explore/a43.webp',
  a44: '/images/explore/a44.webp',
  a45: '/images/explore/a45.webp',
  a46: '/images/explore/a46.webp',
  a47: '/images/explore/a47.webp',
  a48: '/images/explore/a48.webp',
  a49: '/images/travel/xuan-huong-1280.webp',
  a50: '/images/explore/a50.webp',
  a51: '/images/explore/a51.webp',
  a52: '/images/explore/a52.webp',
  a53: '/images/explore/a53.webp',
  a54: '/images/explore/a54.webp',
  a55: '/images/explore/a55.webp',
  a56: '/images/explore/a56.webp',
  a57: '/images/explore/a57.webp',
};
const areaPhotos = new Set(['a01', 'a10', 'a13', 'a21', 'a24', 'a36', 'a39', 'a51', 'a41', 'a42', 'a50']);
const explorePool = Object.values(images);

function hashIndex(seed: string, len: number): number {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return h % len;
}

export function photoFor(place: Place) {
  const key = place.slug?.match(/-(a\d+)$/)?.[1] || '';
  const original = place.heroImage;
  if (original && !original.startsWith('/images/travel/')) return { src: original, context: false };
  if (images[key]) return { src: images[key], context: areaPhotos.has(key) };
  // Luôn ưu tiên ảnh thực tế từ bộ sưu tập 51 ảnh cảnh đẹp Việt Nam (/images/explore/) để đa dạng và không bao giờ trống ảnh
  const picked = explorePool[hashIndex(place.id || place.name, explorePool.length)];
  return { src: picked || original || '/images/explore/a01.webp', context: false };
}
