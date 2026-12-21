/**
 * Nền bản đồ của trợ lý (T010d): MapLibre + tile Protomaps phục vụ từ backend, nhãn tiếng Việt.
 * Trên Biển Đông mọi nhãn và đường ranh giới của dữ liệu gốc bị ẩn; tên quần đảo lấy từ lớp riêng bên dưới.
 */
import * as maplibregl from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { layers, namedFlavor } from '@protomaps/basemaps';

maplibregl.setWorkerUrl(workerUrl);

type Ring = [number, number][];
const polygon = (ring: Ring) => ({ type: 'Polygon' as const, coordinates: [[...ring, ring[0]]] });

/** Vùng biển có Hoàng Sa và Trường Sa. Cạnh phía tây chừa Lý Sơn, Phú Quý, Côn Đảo ở ngoài để đảo ven bờ vẫn có nhãn. */
export const EAST_SEA = polygon([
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

function style(): maplibregl.StyleSpecification {
  const root = `${window.location.origin}/api/ai-local/map`;
  // Dùng distance thay within: within bỏ lọt đối tượng là vùng hoặc đường chỉ nằm một phần trong biển.
  const inSea = ['<', ['distance', EAST_SEA], 100];
  const outsideSea = ['!', inSea];
  const base = (layers('protomaps', namedFlavor('light'), { lang: 'vi' }) as any[]).map(layer => {
    const isLabel = layer.type === 'symbol' && layer.layout?.['text-field'] !== undefined;
    const isBoundary = layer['source-layer'] === 'boundaries';
    if (!isLabel && !isBoundary && layer.type !== 'symbol') return layer;
    // Ẩn bằng filter: biểu thức vùng chỉ được tính đúng ở filter, và đối tượng bị loại thì không chiếm chỗ nhãn.
    const out = { ...layer, layout: { ...layer.layout }, filter: layer.filter ? ['all', asExpression(layer.filter), outsideSea] : outsideSea };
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
      'vn-labels': { type: 'geojson', data: LABELS },
      'vn-islands': { type: 'geojson', data: ISLANDS },
    },
    layers: [...base, {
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

export function createMap(container: HTMLElement, center: { lat: number; lon: number }, zoom: number): maplibregl.Map {
  const map = new maplibregl.Map({
    container, style: style(), center: [center.lon, center.lat],
    // MapLibre dùng tile 512 px nên cùng tỉ lệ nhìn thì zoom nhỏ hơn Leaflet 1 bậc.
    zoom: zoom - 1, maxZoom: 19, dragRotate: false, pitchWithRotate: false,
    attributionControl: { compact: true },
  });
  map.touchZoomRotate.disableRotation();
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
  if (import.meta.env.DEV) (window as any).__hugoMap = map;
  return map;
}

export function fitTo(map: maplibregl.Map, points: [number, number][], padding: number, maxZoom: number) {
  const bounds = new maplibregl.LngLatBounds();
  for (const [lat, lon] of points) bounds.extend([lon, lat]);
  if (!bounds.isEmpty()) map.fitBounds(bounds, { padding, maxZoom: maxZoom - 1, animate: false });
}

/** Đường gấp khúc [lat, lon][]; gọi lại để thay điểm. Style chưa nạp xong thì tự thử lại khi nạp xong. */
export function setLine(map: maplibregl.Map, id: string, points: [number, number][], paint: Record<string, unknown>) {
  const draw = () => {
    const data = {
      type: 'Feature' as const, properties: {},
      geometry: { type: 'LineString' as const, coordinates: points.length > 1 ? points.map(([lat, lon]) => [lon, lat]) : [] },
    };
    const source = map.getSource(id) as maplibregl.GeoJSONSource | undefined;
    if (source) { source.setData(data); return; }
    map.addSource(id, { type: 'geojson', data });
    map.addLayer({ id, type: 'line', source: id, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint } as maplibregl.LayerSpecification);
  };
  const attempt = () => { try { draw(); } catch { map.once('style.load', attempt); } };
  attempt();
}

export function removeLine(map: maplibregl.Map, id: string) {
  if (map.getLayer(id)) map.removeLayer(id);
  if (map.getSource(id)) map.removeSource(id);
}

/** Điểm đánh dấu là một phần tử DOM, có thể kèm popup (bấm vào thì mở) và hàm gọi khi bấm. */
export function addPin(map: maplibregl.Map, lat: number, lon: number, content: HTMLElement, options: { popup?: HTMLElement; onClick?: () => void; className?: string } = {}) {
  // MapLibre đặt vị trí bằng transform trên phần tử ngoài cùng, nên bọc lại để phần tử bên trong tự do dùng transform.
  const holder = document.createElement('div');
  if (options.className) holder.className = options.className;
  holder.append(content);
  const marker = new maplibregl.Marker({ element: holder }).setLngLat([lon, lat]);
  if (options.popup) marker.setPopup(new maplibregl.Popup({ offset: 18, maxWidth: '260px' }).setDOMContent(options.popup));
  if (options.onClick) holder.addEventListener('click', options.onClick);
  return marker.addTo(map);
}

export interface PinOptions { popup?: HTMLElement; onClick?: () => void; className?: string }

/**
 * Lớp điểm đánh dấu tự gom: điểm nào cách nhau dưới ~30 px ở mức zoom hiện tại thì gộp thành một chấm có số đếm
 * (bấm vào thì phóng tới nhóm đó). Khi đã phóng gần hết cỡ mà vẫn chồng nhau thì xếp thành vòng tròn nhỏ,
 * nên số thứ tự của từng điểm không bao giờ bị che.
 */
export function createPinLayer(map: maplibregl.Map) {
  const REACH = 30;
  const items: { lat: number; lon: number; marker: maplibregl.Marker }[] = [];
  let bubbles: maplibregl.Marker[] = [];

  const setShown = (marker: maplibregl.Marker, shown: boolean) => { marker.getElement().style.display = shown ? '' : 'none'; };

  function refresh() {
    bubbles.forEach(b => b.remove());
    bubbles = [];
    const zoom = map.getZoom();
    const placed = items.map(item => ({ item, px: map.project([item.lon, item.lat]) }));
    const groups: (typeof placed)[] = [];
    for (const point of placed) {
      const home = groups.find(g => Math.hypot(g[0].px.x - point.px.x, g[0].px.y - point.px.y) < REACH);
      if (home) home.push(point); else groups.push([point]);
    }
    for (const group of groups) {
      if (group.length === 1) { group[0].item.marker.setOffset([0, 0]); setShown(group[0].item.marker, true); continue; }
      if (zoom >= 17) {
        group.forEach((point, i) => {
          const angle = (2 * Math.PI * i) / group.length - Math.PI / 2;
          point.item.marker.setOffset([Math.cos(angle) * 22, Math.sin(angle) * 22]);
          setShown(point.item.marker, true);
        });
        continue;
      }
      group.forEach(point => setShown(point.item.marker, false));
      const lat = group.reduce((sum, point) => sum + point.item.lat, 0) / group.length;
      const lon = group.reduce((sum, point) => sum + point.item.lon, 0) / group.length;
      const bubble = document.createElement('button');
      bubble.type = 'button';
      bubble.textContent = String(group.length);
      bubble.setAttribute('aria-label', `${group.length}`);
      Object.assign(bubble.style, { width: '32px', height: '32px', borderRadius: '9999px', background: '#0f172a', color: 'white', border: '3px solid white',
        boxShadow: '0 4px 6px -1px rgba(0,0,0,0.35)', fontWeight: '800', fontSize: '13px', cursor: 'pointer' });
      bubble.addEventListener('click', () => {
        const bounds = new maplibregl.LngLatBounds();
        group.forEach(point => bounds.extend([point.item.lon, point.item.lat]));
        map.fitBounds(bounds, { padding: 80, maxZoom: 18, duration: 500 });
      });
      bubbles.push(new maplibregl.Marker({ element: bubble }).setLngLat([lon, lat]).addTo(map));
    }
  }

  map.on('zoomend', refresh);
  return {
    add(lat: number, lon: number, content: HTMLElement, options: PinOptions = {}) {
      items.push({ lat, lon, marker: addPin(map, lat, lon, content, options) });
    },
    clear() { items.forEach(item => item.marker.remove()); items.length = 0; bubbles.forEach(b => b.remove()); bubbles = []; },
    refresh,
  };
}
export type PinLayer = ReturnType<typeof createPinLayer>;
export { maplibregl };
export type Marker = maplibregl.Marker;
export type Map = maplibregl.Map;