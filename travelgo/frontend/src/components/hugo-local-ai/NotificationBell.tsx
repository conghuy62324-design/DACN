/** Chuông thông báo đặt chỗ cho tài khoản đã đăng nhập (T011). */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Bell } from 'lucide-react';
import { api } from '../../services/api';

interface Item { id: string; title: string; body: string; href: string; readAt: string | null; createdAt: string }

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Item[]>([]);
  const [unread, setUnread] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const { pathname } = useLocation();

  const load = useCallback(async () => {
    try {
      const data = ((await api.get('/ai-local/notifications')) as unknown as { data: { items: Item[]; unreadCount: number } }).data;
      setItems(data.items); setUnread(data.unreadCount);
    } catch { /* mất mạng hoặc hết phiên: giữ nguyên, lần sau thử lại */ }
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => { if (!document.hidden) void load(); }, 30_000);
    return () => window.clearInterval(timer);
  }, [load]);
  useEffect(() => { setOpen(false); }, [pathname]);
  useEffect(() => {
    const outside = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', outside);
    return () => document.removeEventListener('mousedown', outside);
  }, []);

  const toggle = () => {
    setOpen(!open);
    if (!open) void load();
  };
  const markAll = async () => {
    try { await api.post('/ai-local/notifications/read', {}); await load(); } catch { /* bấm lại được */ }
  };

  return (
    <div ref={box} className="relative" onKeyDown={e => { if (e.key === 'Escape') setOpen(false); }}>
      <button type="button" className="hg-icon-btn" onClick={toggle} aria-expanded={open}
        aria-label={unread > 0 ? `Thông báo, ${unread} chưa đọc` : 'Thông báo'} title="Thông báo">
        <Bell aria-hidden="true" />
        {unread > 0 && <span className="hg-badge-count" aria-hidden="true">{unread > 9 ? '9+' : unread}</span>}
      </button>
      {open && (
        <div className="fixed inset-x-3 top-16 z-[1100] max-h-[70dvh] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-2 text-left shadow-xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-80">
          <div className="flex items-center justify-between px-2 py-1">
            <h2 className="text-sm font-bold text-slate-900">Thông báo</h2>
            {unread > 0 && <button type="button" onClick={() => void markAll()} className="min-h-9 text-xs font-semibold text-teal-700">Đánh dấu đã đọc</button>}
          </div>
          {items.length === 0 && <p className="px-2 py-4 text-xs text-slate-500">Chưa có thông báo nào.</p>}
          <ul className="space-y-1">
            {items.map(n => (
              <li key={n.id}>
                <Link to={n.href} onClick={() => { setOpen(false); if (!n.readAt) void api.post('/ai-local/notifications/read', { id: n.id }).then(load, () => {}); }}
                  className={`block rounded-xl px-3 py-2 hover:bg-slate-50 ${n.readAt ? '' : 'bg-teal-50'}`}>
                  <span className="block text-xs font-semibold text-slate-900">{n.title}</span>
                  <span className="mt-0.5 block text-[11px] text-slate-600">{n.body}</span>
                  <span className="mt-0.5 block text-[10px] text-slate-400">{new Date(n.createdAt).toLocaleString('vi-VN')}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
