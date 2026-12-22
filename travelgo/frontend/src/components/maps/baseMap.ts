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
    // Đặt lệch khỏi cụm đảo để không đè lên tên từng đảo khi phóng gần.
    ['Quần đảo Hoàng Sa\n(Việt Nam)', 112.2, 17.4],
    ['Quần đảo Trường Sa\n(Việt Nam)', 113.0, 9.5],
    ['Biển Đông', 113.2, 13.3],
  ] as const).map(([name, lon, lat]) => ({
    type: 'Feature' as const,
    properties: { name, sea: name === 'Biển Đông' },
    geometry: { type: 'Point' as const, coordinates: [lon, lat] },
  })),
};

/**
 * Các đảo chính của hai quần đảo (tên Việt Nam). Ở mức xa đảo quá nhỏ để thấy, nên vẽ chấm; phóng gần thì hiện tên kèm quần đảo.
 * Tọa độ gần đúng (sai vài trăm mét), chỉ dùng cho chấm và nhãn, hình đảo thật vẫn lấy từ dữ liệu bản đồ.
 */
const HS = 'Quần đảo Hoàng Sa (Việt Nam)', TS = 'Quần đảo Trường Sa (Việt Nam)';
const ISLANDS = {
  type: 'FeatureCollection' as const,
  features: ([
    ['Đảo Phú Lâm', HS, 112.337, 16.847], ['Đảo Hoàng Sa', HS, 111.608, 16.535], ['Đảo Cây', HS, 112.27, 16.98],
    ['Đảo Linh Côn', HS, 112.733, 16.667], ['Đảo Tri Tôn', HS, 111.2, 15.783], ['Đảo Quang Ảnh', HS, 111.505, 16.448],
    ['Đảo Duy Mộng', HS, 111.737, 16.463], ['Đảo Quang Hòa', HS, 111.705, 16.447], ['Đảo Bạch Quy', HS, 111.77, 16.05],
    ['Đảo Trường Sa', TS, 111.92, 8.644], ['Đảo Song Tử Tây', TS, 114.333, 11.43], ['Đảo Song Tử Đông', TS, 114.352, 11.452],
    ['Đảo Thị Tứ', TS, 114.284, 11.054], ['Đảo Loại Ta', TS, 114.422, 10.672], ['Đảo Ba Bình', TS, 114.365, 10.377],
    ['Đảo Sơn Ca', TS, 114.478, 10.376], ['Đảo Nam Yết', TS, 114.362, 10.182], ['Đảo Sinh Tồn', TS, 114.334, 9.884],
    ['Đảo An Bang', TS, 112.917, 7.866], ['Đảo Phan Vinh', TS, 113.687, 8.966], ['Đảo Bến Lạc', TS, 115.03, 11.07],
  ] as const).map(([name, group, lon, lat]) => ({
    type: 'Feature' as const, properties: { name: `${name}\n${group}`, short: name },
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
  ...namedFlavor('light'),
  // Nền và vùng: đất sáng, biển xanh trong, công viên và rừng xanh lá rõ, bãi biển màu cát.
  background: '#f5f3ef', earth: '#f5f3ef', water: '#9fd3f5', park_a: '#cfe8c3', park_b: '#bfe1ad', wood_a: '#d6eaca', wood_b: '#c2e2b1', scrub_a: '#dcecd2', scrub_b: '#cbe4bc',
  zoo: '#cfe8c3', sand: '#f4ecd2', beach: '#f6eccb', hospital: '#f8e1e1', school: '#f1ebde', industrial: '#ebe9f1', aerodrome: '#e6e8ef', runway: '#d9dce4', pedestrian: '#f0ede6',
  buildings: '#e6e2db', military: '#e6e3dd',
  // Đường: cao tốc vàng cam có viền, đường chính trắng viền xám, đường nhỏ trắng, càng gần càng rõ.
  highway: '#fbd36e', highway_casing_early: '#e9b44a', highway_casing_late: '#e9b44a', bridges_highway: '#fbd36e', bridges_highway_casing: '#e9b44a',
  major: '#ffffff', major_casing_early: '#d3cec4', major_casing_late: '#d3cec4', bridges_major: '#ffffff', bridges_major_casing: '#cdc8be',
  link: '#ffffff', link_casing: '#d3cec4', minor_a: '#ffffff', minor_b: '#ffffff', minor_casing: '#dedad1', minor_service: '#ffffff', minor_service_casing: '#e4e0d8', other: '#f7f6f2',
  railway: '#9aa3a8', boundaries: '#8b8b8b',
  // Chữ: tên thành phố đậm, có viền trắng; tên đường xám dễ đọc.
  city_label: '#3c4043', city_label_halo: '#ffffff', subplace_label: '#6b6f73', subplace_label_halo: '#ffffff', country_label: '#6f6f6f', state_label: '#6d6d8f', state_label_halo: '#ffffff',
  ocean_label: '#3d77a3', roads_label_major: '#55595e', roads_label_minor: '#73777c', address_label: '#8a8a8a',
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
  const shapes = base.filter((l) => l.type !== 'symbol');
  const water = shapes.findIndex((l) => l.id === 'water');
  const waterAt = water < 0 ? shapes.length : water;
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
    layers: [...shapes.slice(0, waterAt), {
      // Vẽ dưới lớp nước: đoạn ranh giới tỉnh chạy ra biển bị nước che, chỉ còn trên đất liền như bản đồ chỉ đường thường thấy.
      id: 'vn-borders', type: 'line', source: 'vn-borders', layout: { 'line-join': 'round' },
      paint: { 'line-color': '#8d7fae', 'line-dasharray': [3, 2], 'line-opacity': 0.8, 'line-width': ['interpolate', ['linear'], ['zoom'], 4, 0.6, 8, 1.3, 12, 2] },
    }, ...shapes.slice(waterAt), {
      // Ở mức xa đảo nhỏ hơn một điểm ảnh: chấm để người xem thấy rõ hai quần đảo nằm ở đâu.
      id: 'vn-island-dots', type: 'circle', source: 'vn-islands', maxzoom: 11,
      paint: {
        'circle-color': '#c9b27c', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 1,
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 4, 1.6, 8, 3, 11, 4],
        'circle-opacity': ['interpolate', ['linear'], ['zoom'], 9.5, 1, 11, 0], 'circle-stroke-opacity': ['interpolate', ['linear'], ['zoom'], 9.5, 1, 11, 0],
      },
    }, ...base.filter((l) => l.type === 'symbol'), {
      // Lớp sau cùng được xếp chỗ trước, nên tên tỉnh không bị tên thị trấn đẩy mất.
      id: 'vn-provinces', type: 'symbol', source: 'vn-provinces', minzoom: 5, maxzoom: 10,
      layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Medium'], 'text-max-width': 8, 'text-size': ['interpolate', ['linear'], ['zoom'], 5, 10, 9, 15], 'text-padding': 1 },
      paint: { 'text-color': '#4c3f78', 'text-halo-color': '#ffffff', 'text-halo-width': 1.6 },
    }, {
      // Phóng vừa: tên đảo ngắn (đảo gần nhau thì nhường chỗ); phóng gần: kèm tên quần đảo và Việt Nam.
      id: 'vn-islands', type: 'symbol', source: 'vn-islands', minzoom: 7,
      layout: {
        'text-field': ['step', ['zoom'], ['get', 'short'], 9, ['get', 'name']], 'text-font': ['Noto Sans Medium'], 'text-max-width': 20,
        'text-size': ['interpolate', ['linear'], ['zoom'], 7, 11, 10, 13], 'text-anchor': 'top', 'text-offset': [0, 0.6],
        'text-allow-overlap': ['step', ['zoom'], false, 9, true],
      },
      paint: { 'text-color': '#7f1d1d', 'text-halo-color': '#ffffff', 'text-halo-width': 1.5 },
    }, {
      id: 'vn-labels', type: 'symbol', source: 'vn-labels', maxzoom: 9, // gần hơn thì từng đảo đã ghi kèm tên quần đảo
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
  map.getContainer().style.background = '#f5f3ef';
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
