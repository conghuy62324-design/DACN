/**
 * Lớp "điểm ảo" (dữ liệu thử) trên bản đồ chung (T025 bổ sung A): cơ sở y tế, cứu hộ, quán nước, quán ăn.
 * Cắm vào MapView bằng 1 dòng: useDemoPoiLayer(map). Bật/tắt bằng nút trên bản đồ (nhớ lựa chọn).
 * Backend tắt toàn bộ bằng HUGO_DEMO_POIS=0 (khi đó API trả rỗng và lớp không hiện gì).
 */
import { useEffect, type MutableRefObject } from 'react';
import * as maplibregl from 'maplibre-gl';
import { fetchDemoPois, type DemoPoi } from '../emergency/emergencyApi';
import { bboxString } from '../emergency/emergencyLogic';

const KEY = 'hugo_demo_pois';
const MIN_ZOOM = 11;

const KIND: Record<DemoPoi['loai'], { color: string; label: string; svg: string }> = {
  co_so_y_te: { color: '#dc2626', label: 'Cơ sở y tế', svg: '<path d="M10 4h4v6h6v4h-6v6h-4v-6H4v-4h6z" fill="#fff"/>' },
  cuu_ho: { color: '#ea580c', label: 'Đội cứu hộ', svg: '<circle cx="12" cy="12" r="6.5" fill="none" stroke="#fff" stroke-width="3"/><path d="M7.5 7.5l9 9M16.5 7.5l-9 9" stroke="#fff" stroke-width="2"/>' },
  quan_nuoc: { color: '#0284c7', label: 'Quán nước', svg: '<path d="M7 5h10l-1.2 14H8.2z" fill="#fff"/>' },
  quan_an: { color: '#65a30d', label: 'Quán ăn', svg: '<circle cx="12" cy="13" r="6" fill="none" stroke="#fff" stroke-width="2"/><path d="M5 4v7M19 4v16" stroke="#fff" stroke-width="2"/>' },
};

function icon(p: DemoPoi) {
  const k = KIND[p.loai] ?? KIND.quan_an;
  const el = document.createElement('div');
  el.style.cssText = `width:30px;height:30px;border-radius:9999px;background:${k.color};border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.4);cursor:pointer;display:flex;align-items:center;justify-content:center`;
  el.title = p.ten.startsWith('[THỬ]') ? p.ten : `[THỬ] ${p.ten}`;
  el.setAttribute('role', 'button');
  el.setAttribute('aria-label', el.title);
  el.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">${k.svg}</svg>`; // chuỗi cố định, không chứa dữ liệu từ máy chủ
  return el;
}

function popup(p: DemoPoi) {
  const k = KIND[p.loai] ?? KIND.quan_an;
  const box = document.createElement('div');
  box.style.cssText = 'font:13px system-ui;max-width:220px';
  const title = document.createElement('b'); title.textContent = p.ten.startsWith('[THỬ]') ? p.ten : `[THỬ] ${p.ten}`;
  const kind = document.createElement('div'); kind.textContent = k.label; kind.style.color = '#475569';
  const tag = document.createElement('div'); tag.textContent = p.nhanTin || 'Dữ liệu thử'; tag.style.cssText = 'margin-top:4px;display:inline-block;padding:1px 8px;border-radius:9999px;background:#fef3c7;color:#92400e;font-weight:600;font-size:11px';
  box.append(title, kind, tag);
  return box;
}

class ToggleControl implements maplibregl.IControl {
  private el = document.createElement('div');
  constructor(private onToggle: () => boolean, initial: boolean) {
    this.el.className = 'maplibregl-ctrl maplibregl-ctrl-group';
    const b = document.createElement('button');
    b.type = 'button';
    const paint = (on: boolean) => { b.textContent = 'Thử'; b.title = on ? 'Ẩn điểm dữ liệu thử' : 'Hiện điểm dữ liệu thử (y tế, cứu hộ, quán nước, quán ăn)'; b.setAttribute('aria-pressed', String(on)); b.style.cssText = `width:auto;padding:0 8px;font:600 12px system-ui;color:${on ? '#b91c1c' : '#64748b'}`; };
    paint(initial);
    b.onclick = () => paint(this.onToggle());
    this.el.append(b);
  }
  onAdd() { return this.el; }
  onRemove() { this.el.remove(); }
}

export function useDemoPoiLayer(mapRef: MutableRefObject<maplibregl.Map | null>) {
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    let on = localStorage.getItem(KEY) !== '0';
    let markers: maplibregl.Marker[] = [];
    let timer = 0;
    let lastBbox = '';
    let seq = 0;
    const clear = () => { markers.forEach(m => m.remove()); markers = []; };
    const refresh = async () => {
      if (!on || map.getZoom() < MIN_ZOOM - 1) { clear(); lastBbox = ''; return; }
      const b = map.getBounds();
      const bbox = bboxString(b.getWest(), b.getSouth(), b.getEast(), b.getNorth());
      if (bbox === lastBbox) return;
      lastBbox = bbox;
      const mine = ++seq;
      let pois: DemoPoi[] = [];
      try { pois = await fetchDemoPois(bbox); } catch { /* mất mạng: giữ nguyên lớp */ return; }
      if (mine !== seq) return;
      clear();
      markers = pois.filter(p => Number.isFinite(p.lat) && Number.isFinite(p.lon)).map(p =>
        new maplibregl.Marker({ element: icon(p) }).setLngLat([p.lon, p.lat]).setPopup(new maplibregl.Popup({ offset: 16 }).setDOMContent(popup(p))).addTo(map));
    };
    const schedule = () => { window.clearTimeout(timer); timer = window.setTimeout(() => void refresh(), 400); };
    const control = new ToggleControl(() => { on = !on; localStorage.setItem(KEY, on ? '1' : '0'); lastBbox = ''; if (on) void refresh(); else clear(); return on; }, on);
    map.addControl(control, 'top-right');
    map.on('moveend', schedule);
    schedule();
    return () => { window.clearTimeout(timer); map.off('moveend', schedule); clear(); try { map.removeControl(control); } catch { /* bản đồ đã bị huỷ */ } };
  }, [mapRef.current]);
}
