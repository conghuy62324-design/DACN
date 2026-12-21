/** Gọi API T025 phần đối tác / admin / điểm ảo, theo HOP-DONG-API.md mục 3, 4, 5. Không in SĐT / GPS ra console. */
import { api } from '../../services/api';
import { unwrap } from './emergencyLogic';

export interface Trust { score: number; label: string; soLanBaoGia?: number }
export interface GroupMember { loai: 'y_te' | 'cuu_ho'; tenCoSo: string; status: string }
export interface PartnerEmergencyRequest {
  id: string; groupId?: string; loai: 'y_te' | 'cuu_ho'; status: string; createdAt: string; acceptedAt?: string | null;
  trieuChung: string; lat: number; lon: number; khoangCachM?: number | null; etaPhut?: number | null; ghiChu?: string;
  nguoiGui: { ten: string; sdt: string; trust: Trust };
  tuoi?: number | string; benhNen?: string;
  buocDaLam?: string[]; bonCungNhom?: GroupMember[];
  coSo?: { lat: number; lon: number; ten?: string };
  timeline?: { at: string; text: string }[];
}
export interface PartnerStats { tongYeuCau: number; thoiGianTiepNhanTBGiay: number | null; [k: string]: unknown }

const base = '/ai-local';
export const EmergencyPartnerApi = {
  list: async (status?: string) => unwrap<PartnerEmergencyRequest[]>(await api.get(`${base}/partner/emergency-requests`, { params: status ? { status } : undefined })) ?? [],
  decide: (id: string, body: { action: 'accept' | 'decline' | 'fake'; ghiChu?: string; etaPhut?: number }) =>
    api.post(`${base}/partner/emergency-requests/${encodeURIComponent(id)}/decision`, body),
  note: (id: string, ghiChu: string) => api.post(`${base}/partner/emergency-requests/${encodeURIComponent(id)}/note`, { ghiChu }),
  done: (id: string) => api.post(`${base}/partner/emergency-requests/${encodeURIComponent(id)}/done`, {}),
  stats: async () => unwrap<PartnerStats>(await api.get(`${base}/partner/emergency-stats`)),
};

export interface Incident { id: string; groupId?: string; loai?: string; status: string; createdAt: string; trieuChung?: string; tenCoSo?: string; nguoiGui?: { ten?: string }; [k: string]: unknown }
export interface SmsFake { id?: string | number; sdt?: string; to?: string; noiDung?: string; body?: string; link?: string; createdAt?: string; [k: string]: unknown }
export interface SafetyTimerLog { id?: string | number; tenKhach?: string; diDau?: string; veTruoc?: string; trangThai?: string; viTriCuoi?: { at?: string }; nhatKy?: { at: string; text: string }[]; createdAt?: string; [k: string]: unknown }

export const EmergencyAdminApi = {
  incidents: async (status?: string) => unwrap<Incident[]>(await api.get(`${base}/admin/emergency/incidents`, { params: status ? { status } : undefined })) ?? [],
  incident: async (id: string) => unwrap<Record<string, unknown>>(await api.get(`${base}/emergency/requests/${encodeURIComponent(id)}/incident`)),
  sms: async () => unwrap<SmsFake[]>(await api.get(`${base}/admin/emergency/sms-gia-lap`)) ?? [],
  timers: async () => unwrap<SafetyTimerLog[]>(await api.get(`${base}/admin/emergency/safety-timers`)) ?? [],
};

export interface DemoPoi { id: string; ten: string; loai: 'co_so_y_te' | 'cuu_ho' | 'quan_nuoc' | 'quan_an'; lat: number; lon: number; is_demo: true; nhanTin?: string }
export const fetchDemoPois = async (bbox: string): Promise<DemoPoi[]> => {
  const r = await fetch(`/api/ai-local/demo-pois?bbox=${encodeURIComponent(bbox)}`);
  if (!r.ok) return [];
  const body = await r.json().catch(() => null);
  const data = unwrap<unknown>(body);
  return Array.isArray(data) ? (data as DemoPoi[]) : [];
};
