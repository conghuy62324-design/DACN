/** Vite test fixture only. Never load customer records or send notifications. */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import '../src/styles/index.css';
import RelativePage from '../src/pages/safety/RelativePage';
import { RelativeApi, type RelativeInfo } from '../src/components/hugo-local-ai/safetyClient';
import { saveLang } from '../src/components/hugo-local-ai/i18n';

if (!import.meta.env.DEV) throw new Error('Local fixture only');
let status = 'NOTIFIED_RELATIVES';
const info: RelativeInfo = {
  tenKhach: 'Khách thử HuGo', sdtKhach: '', loTrinh: 'Cổng vào → điểm nghỉ → cổng vào',
  veTruoc: '2026-12-17T10:00:00Z', diDau: 'Đường đi bộ thử nghiệm', trangThai: status,
  viTriCuoi: location.search === '?nogps' ? null : { lat: 16.4637, lon: 107.5909, at: '2026-12-17T09:32:00Z' },
};
RelativeApi.get = async () => ({ ok: true, ...info, trangThai: status });
RelativeApi.safe = async () => { status = 'SAFE'; return { ok: true }; };
RelativeApi.rescue = async () => {
  if (!info.viTriCuoi) throw new Error('Chưa có vị trí.');
  status = 'RESCUE_SENT';
  return { ok: true };
};
saveLang('vi');
createRoot(document.getElementById('root')!).render(
  <MemoryRouter initialEntries={['/relative/test']}>
    <div className="bg-amber-100 p-2 text-center text-sm font-bold">MÔ PHỎNG · Không gửi yêu cầu thật</div>
    <Routes><Route path="/relative/:token" element={<RelativePage />} /></Routes>
  </MemoryRouter>,
);