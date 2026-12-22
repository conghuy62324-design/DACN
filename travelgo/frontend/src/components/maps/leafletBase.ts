import L from 'leaflet';
import { addBaseMap } from './baseMap';
import type { AccessLeg, GeoPoint, LatLon, RoadRoute } from '../../utils/roads';

export const escapeHtml = (value: unknown) =>
  String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function createMap(container: HTMLDivElement, options: { wheel: boolean }): L.Map {
  const map = L.map(container, { center: [16.0544, 108.2022], zoom: 12, zoomControl: false, scrollWheelZoom: options.wheel });
  L.control.zoom({ position: 'bottomright', zoomInTitle: 'Phóng to', zoomOutTitle: 'Thu nhỏ' }).addTo(map);
  L.control.scale({ position: 'bottomleft', imperial: false, maxWidth: 90 }).addTo(map);
  map.attributionControl.setPrefix('<a href="https://leafletjs.com" target="_blank" rel="noreferrer">Leaflet</a>');
  addBaseMap(map);
  if (!options.wheel) {
    // Cuộn trang không làm nhảy bản đồ; bấm vào bản đồ rồi mới phóng bằng con lăn.
    map.on('click', () => map.scrollWheelZoom.enable());
    container.addEventListener('mouseleave', () => map.scrollWheelZoom.disable());
  }
  return map;
}

/** Vẽ tuyến kiểu bản đồ chỉ đường: viền trắng, nét màu đậm; tàu và cáp treo là nét đứt. */
export function drawRoute(layer: L.LayerGroup, route: RoadRoute, ends: { from: GeoPoint; to: GeoPoint }, style: { color: string; weight?: number; faded?: boolean }) {
  const weight = style.weight ?? 5, opacity = style.faded ? 0.28 : 0.95;
  const road = route.points as LatLon[];
  if (road.length > 1) {
    if (!style.faded) L.polyline(road, { color: '#fff', weight: weight + 4, opacity: 0.95, lineJoin: 'round', lineCap: 'round', interactive: false }).addTo(layer);
    L.polyline(road, { color: style.color, weight, opacity, lineJoin: 'round', lineCap: 'round', interactive: false }).addTo(layer);
  }
  const beyond = (access: AccessLeg | null, place: GeoPoint) => {
    if (!access) return;
    L.polyline([[access.lat, access.lon], [place.lat, place.lon]], { color: style.color, weight: 3, opacity, dashArray: '3 8', lineCap: 'round', interactive: false }).addTo(layer);
    if (style.faded) return;
    const icon = access.kind === 'cable' ? '🚡' : access.kind === 'boat' ? '⛴' : '🚐';
    L.marker([access.lat, access.lon], {
      icon: L.divIcon({ className: '', html: `<div style="width:26px;height:26px;border-radius:8px;background:#fff;border:2px solid ${style.color};display:flex;align-items:center;justify-content:center;font-size:14px;box-shadow:0 2px 6px rgba(15,23,42,.3)">${icon}</div>`, iconSize: [26, 26], iconAnchor: [13, 13] }),
    }).bindTooltip(escapeHtml(`${access.name}, đi tiếp khoảng ${access.minutes} phút`)).addTo(layer);
  };
  beyond(route.before, ends.from);
  beyond(route.after, ends.to);
}

export function drawMyLocation(layer: L.LayerGroup, at: GeoPoint, accuracy: number) {
  layer.clearLayers();
  L.circle([at.lat, at.lon], { radius: Math.min(accuracy, 2000), color: '#2563eb', weight: 1, opacity: 0.5, fillColor: '#3b82f6', fillOpacity: 0.12, interactive: false }).addTo(layer);
  L.marker([at.lat, at.lon], {
    zIndexOffset: 1000,
    icon: L.divIcon({ className: '', html: '<div style="width:20px;height:20px;border-radius:9999px;background:#2563eb;border:3px solid #fff;box-shadow:0 0 0 2px rgba(37,99,235,.35),0 2px 8px rgba(15,23,42,.4)"></div>', iconSize: [20, 20], iconAnchor: [10, 10] }),
  }).bindTooltip('Vị trí của bạn').addTo(layer);
}

export function gpsMessage(error: { code?: number } | undefined): string {
  if (!window.isSecureContext) return 'Định vị cần HTTPS hoặc localhost. Bạn có thể chọn điểm xuất phát khác.';
  if (error?.code === 1) return 'Bạn chưa cho phép định vị. Bấm biểu tượng ổ khóa cạnh địa chỉ web, cho phép Vị trí rồi thử lại.';
  if (error?.code === 3) return 'Định vị quá lâu chưa có kết quả. Thử ra chỗ thoáng hoặc bấm lại.';
  return 'Thiết bị chưa xác định được vị trí. Bạn có thể chọn điểm xuất phát khác.';
}
