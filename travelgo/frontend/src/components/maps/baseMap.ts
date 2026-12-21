/**
 * Nền bản đồ dùng chung cho mọi bản đồ Leaflet của web.
 * Chính: dữ liệu OpenStreetMap trong máy (vietnam.pmtiles, backend phục vụ qua /api/map), nhãn tiếng Việt.
 * Dự phòng khi máy chưa có file: ảnh nền trực tuyến. Cả hai đều che nhãn nước ngoài trên Biển Đông và ghi tên Hoàng Sa, Trường Sa của Việt Nam.
 */
import L from 'leaflet';
import type maplibregl from 'maplibre-gl';
import { layers, namedFlavor } from '@protomaps/basemaps';
import provinces from './provinces34.json';

type Ring = [number, number][];
const polygon = (ring: Ring) => ({ type: 'Polygon' as const, coordinates: [[...ring, ring[0]]] });

/** Vùng biển có Hoàng Sa và Trường Sa. Cạnh phía tây chừa Lý Sơn, Phú Quý, Côn Đảo ở ngoài để đảo ven bờ vẫn có nhãn. */
const EAST_SEA = polygon([
  [109.7, 17.8], [111.6, 17.9], [112.5, 20.5], [118.2, 20.5], [118.2, 10], [116.8, 8.2], [115.8, 6.6], [114.5, 5.8],
  [108.5, 5.8], [108.5, 7.5], [108, 9], [109.4, 10.3], [109.7, 11.5], [109.7, 13], [109.6, 15], [109, 16.5], [108.5, 17.5],
]);
/** Hải Nam và ven biển nam Trung Quốc: chỉ hiện tên có bản tiếng Việt hoặc tiếng Anh, không lùi về tên chữ Hán. */
const SOUTH_CHINA = polygon([
  [108.6, 18], [111.5, 18], [118.2, 20.6], [118.2, 24.5], [105.8, 24.5], [105.8, 23.2], [106.7, 22.2], [108.1, 21.6], [108.3, 20.5],
]);

/** Đường viền thô của Việt Nam: trong vùng này tên gốc đã là tiếng Việt, nên ưu tiên trước tên tiếng Anh. */
const VIETNAM = polygon([
  [102.1, 22.4], [105.3, 23.4], [108, 21.55], [107.5, 20.6], [105.9, 19], [107, 17], [109.4, 15.5], [109.6, 12.5], [109.2, 11.3], [107, 10.2],
  [105, 8.4], [103.7, 9.3], [103.8, 10.45], [104.5, 10.5], [106, 11], [107.5, 12.3], [107.55, 14.7], [106.6, 16.5], [104.6, 18.7], [103.9, 19.5], [103, 20.7],
]);

const LABELS = {
  type: 'FeatureCollection' as const,
  features: ([
    ['Quần đảo Hoàng Sa\n(Việt Nam)', 112.0, 16.45],
    ['Quần đảo Trường Sa\n(Việt Nam)', 114.0, 9.7],
    ['Biển Đông', 113.2, 13.3],
  ] as const).map(([name, lon, lat]) => ({
    type: 'Feature' as const,
    properties: { name, sea: name === 'Biển Đông' },
    geometry: { type: 'Point' as const, coordinates: [lon, lat] },
  })),
};

/** Tên vài đảo chính, hiện khi phóng gần (lúc đó nhãn quần đảo đã ra ngoài khung nhìn). */
const ISLANDS = {
  type: 'FeatureCollection' as const,
  features: ([
    ['Đảo Phú Lâm\nQuần đảo Hoàng Sa (Việt Nam)', 112.337, 16.847],
    ['Đảo Hoàng Sa\nQuần đảo Hoàng Sa (Việt Nam)', 111.608, 16.535],
    ['Đảo Trường Sa\nQuần đảo Trường Sa (Việt Nam)', 111.92, 8.644],
  ] as const).map(([name, lon, lat]) => ({
    type: 'Feature' as const, properties: { name },
    geometry: { type: 'Point' as const, coordinates: [lon, lat] },
  })),
};

/** Gói style viết một số filter theo cú pháp cũ; đổi sang biểu thức để ghép được với điều kiện vùng. */
function asExpression(filter: any[]): any[] {
  const [op, key, ...values] = filter;
  if (typeof key !== 'string') return filter;
  if (op === 'in') return ['in', ['get', key], ['literal', values]];
  if (['==', '!=', '<', '<=', '>', '>='].includes(op)) return [op, ['get', key], values[0]];
  return filter;
}

/** Màu gần với bản đồ chỉ đường quen thuộc: biển xanh nhạt, đất sáng, đường lớn màu vàng. */
const FLAVOR = {
  ...namedFlavor('light'), background: '#f4f2ed', earth: '#f4f2ed', water: '#a9d5ea', highway: '#f9d27a', highway_casing_early: '#e3a93c', highway_casing_late: '#e3a93c',
  bridges_highway: '#f9d27a', bridges_highway_casing: '#e3a93c', major: '#ffffff', major_casing_early: '#cfcac0', major_casing_late: '#cfcac0', minor_casing: '#dad6cd', minor_a: '#ffffff',
  boundaries: '#8b8b8b', ocean_label: '#3b6e8f', roads_label_major: '#5c5c5c', roads_label_minor: '#7a7a7a', state_label: '#6d6d8f',
};
const PROVINCES = {
  type: 'FeatureCollection' as const,
  features: provinces.labels.map(([name, lon, lat]) => ({ type: 'Feature' as const, properties: { name }, geometry: { type: 'Point' as const, coordinates: [lon, lat] as number[] } })),
};
const BORDERS = { type: 'Feature' as const, properties: {}, geometry: { type: 'MultiLineString' as const, coordinates: provinces.borders } };

function style(): maplibregl.StyleSpecification {
  const root = `${window.location.origin}/api/map`;
  // Dùng distance thay within: within bỏ lọt đối tượng là vùng hoặc đường chỉ nằm một phần trong biển.
  const inSea = ['<', ['distance', EAST_SEA], 100];
  const outsideSea = ['!', inSea];
  const base = (layers('protomaps', FLAVOR, { lang: 'vi' }) as any[]).map(layer => {
    const isLabel = layer.type === 'symbol' && layer.layout?.['text-field'] !== undefined;
    const isBoundary = layer['source-layer'] === 'boundaries';
    if (!isLabel && !isBoundary && layer.type !== 'symbol') return layer;
    // Ẩn bằng filter: biểu thức vùng chỉ được tính đúng ở filter, và đối tượng bị loại thì không chiếm chỗ nhãn.
    // Ranh giới cấp tỉnh, huyện trong file nền lẫn đường cũ trước sáp nhập; chỉ giữ biên giới quốc gia, ranh giới 34 tỉnh vẽ ở lớp riêng.
    const visible = isBoundary ? ['all', outsideSea, ['==', ['get', 'kind'], 'country']] : outsideSea;
    const out = { ...layer, layout: { ...layer.layout }, filter: layer.filter ? ['all', asExpression(layer.filter), visible] : visible };
    if (isLabel && JSON.stringify(layer.layout['text-field']).includes('name')) {
      out.layout['text-field'] = ['case',
        ['<', ['distance', SOUTH_CHINA], 100], ['coalesce', ['get', 'name:vi'], ['get', 'name:en'], ''],
        ['<', ['distance', VIETNAM], 100], ['coalesce', ['get', 'name:vi'], ['get', 'name'], ''],
        ['coalesce', ['get', 'name:vi'], ['get', 'name:en'], ['get', 'name'], ''],
      ];
    }
    return out;
  });
  return {
    version: 8,
    glyphs: `${root}/assets/fonts/{fontstack}/{range}.pbf`,
    sprite: `${root}/assets/sprites/v4/light`,
    sources: {
      protomaps: {
        type: 'vector', tiles: [`${root}/tiles/{z}/{x}/{y}.mvt`], maxzoom: 15, bounds: [102, 6, 118, 24],
        attribution: '<a href="https://protomaps.com" target="_blank" rel="noreferrer">Protomaps</a> © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a>',
      },
      'vn-provinces': { type: 'geojson', data: PROVINCES },
      'vn-borders': { type: 'geojson', data: BORDERS },
      'vn-labels': { type: 'geojson', data: LABELS },
      'vn-islands': { type: 'geojson', data: ISLANDS },
    },
    layers: [...base.filter((l) => l.type !== 'symbol'), {
      id: 'vn-borders', type: 'line', source: 'vn-borders', layout: { 'line-join': 'round' },
      paint: { 'line-color': '#8d7fae', 'line-dasharray': [3, 2], 'line-opacity': 0.8, 'line-width': ['interpolate', ['linear'], ['zoom'], 4, 0.6, 8, 1.3, 12, 2] },
    }, ...base.filter((l) => l.type === 'symbol'), {
      // Lớp sau cùng được xếp chỗ trước, nên tên tỉnh không bị tên thị trấn đẩy mất.
      id: 'vn-provinces', type: 'symbol', source: 'vn-provinces', minzoom: 5, maxzoom: 10,
      layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Medium'], 'text-max-width': 8, 'text-size': ['interpolate', ['linear'], ['zoom'], 5, 10, 9, 15], 'text-padding': 1 },
      paint: { 'text-color': '#4c3f78', 'text-halo-color': '#ffffff', 'text-halo-width': 1.6 },
    }, {
      id: 'vn-islands', type: 'symbol', source: 'vn-islands', minzoom: 8.5,
      layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Medium'], 'text-max-width': 20, 'text-size': 13, 'text-allow-overlap': true },
      paint: { 'text-color': '#7f1d1d', 'text-halo-color': '#ffffff', 'text-halo-width': 1.5 },
    }, {
      id: 'vn-labels', type: 'symbol', source: 'vn-labels',
      layout: {
        'text-field': ['get', 'name'], 'text-font': ['Noto Sans Medium'], 'text-max-width': 14,
        'text-size': ['interpolate', ['linear'], ['zoom'], 3, 10, 6, 13, 10, 16],
        'text-allow-overlap': true, 'text-ignore-placement': true,
      },
      paint: {
        'text-color': ['case', ['get', 'sea'], '#3b6e8f', '#7f1d1d'],
        'text-halo-color': '#ffffff', 'text-halo-width': 1.5,
      },
    }],
  } as maplibregl.StyleSpecification;
}

const OSM = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>';

/** Ảnh nền trực tuyến ghi tên quần đảo bằng chữ nước ngoài, nên phủ màu biển lên rồi ghi tên Việt Nam. */
function addOnlineTiles(map: L.Map) {
  L.tileLayer('https://a.tile.openstreetmap.de/{z}/{x}/{y}.png', { attribution: OSM, maxZoom: 19 }).addTo(map);
  if (!map.getPane('vnSea')) {
    const pane = map.createPane('vnSea');
    pane.style.zIndex = '210'; // trên ảnh nền (200), dưới tuyến đường và điểm đánh dấu (400 trở lên)
    pane.style.pointerEvents = 'none';
  }
  L.polygon(EAST_SEA.coordinates[0].map(([lon, lat]) => [lat, lon] as [number, number]), {
    pane: 'vnSea', renderer: L.svg({ pane: 'vnSea', padding: 1 }), stroke: false, fillColor: '#aad3df', fillOpacity: 1, interactive: false,
  }).addTo(map);
  for (const { properties, geometry } of LABELS.features) {
    const [lon, lat] = geometry.coordinates;
    L.marker([lat, lon], {
      pane: 'vnSea', interactive: false, keyboard: false,
      icon: L.divIcon({ className: '', iconSize: [150, 32], iconAnchor: [75, 16],
        html: `<div style="text-align:center;font:600 12px/1.3 system-ui,sans-serif;white-space:pre-line;color:${properties.sea ? '#3b6e8f' : '#7f1d1d'};text-shadow:0 0 3px #fff,0 0 3px #fff">${properties.name}</div>` }),
    }).addTo(map);
  }
}

let localMap: Promise<boolean> | null = null;
/** Máy chạy backend có file bản đồ hay không; hỏi một lần cho cả phiên. */
function hasLocalMap(): Promise<boolean> {
  localMap ??= fetch('/api/map/tiles/6/50/29.mvt').then((r) => r.status === 200 && !(r.headers.get('content-type') ?? '').includes('html')).catch(() => false);
  return localMap;
}

export function addBaseMap(map: L.Map): void {
  let removed = false;
  map.on('unload', () => { removed = true; });
  map.setMinZoom(5);
  map.getContainer().style.background = '#f4f2ed';
  map.setMaxZoom(19);
  void (async () => {
    try {
      if (!(await hasLocalMap())) throw new Error('chưa có file bản đồ');
      const [{ maplibreGL }] = await Promise.all([import('@maplibre/maplibre-gl-leaflet'), import('maplibre-gl/dist/maplibre-gl.css')]);
      if (removed) return;
      maplibreGL({ style: style(), interactive: false }).addTo(map);
    } catch {
      if (!removed) addOnlineTiles(map); // chưa có file, hoặc trình duyệt không có WebGL
    }
  })();
}
