import React, { useEffect, useRef, useState } from 'react';
import { Building2, MessageSquare, Plus, Send, User, Wifi, WifiOff } from 'lucide-react';
import { api } from '../services/api';

interface Conversation {
  id: string;
  customerId: string;
  businessId: string;
  subject: string;
  lastMessageAt: string;
  customerName?: string;
  businessName?: string;
  businessType?: string;
  businessCity?: string;
  lastMessage?: string | null;
  unreadCount?: number;
}

interface DirectMessage {
  id: string;
  conversationId: string;
  senderId: string;
  senderRole: 'CUSTOMER' | 'PARTNER';
  senderName: string;
  body: string;
  createdAt: string;
}

const fmtTime = (iso: string) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) + ' · ' + d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' });
};

export const DirectMessagesPage: React.FC<{ mode?: 'customer' | 'partner' }> = ({ mode = 'customer' }) => {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string>('');
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [loadingList, setLoadingList] = useState(true);
  const [wsConnected, setWsConnected] = useState(false);
  const [businesses, setBusinesses] = useState<Array<{ id: string; name: string; type: string; city?: string }>>([]);
  const [showNew, setShowNew] = useState(false);
  const [error, setError] = useState('');
  const endRef = useRef<HTMLDivElement>(null);
  const activeIdRef = useRef(activeId);
  activeIdRef.current = activeId;

  const loadConversations = async (selectFirst = false) => {
    try {
      const res: any = await api.get(`/direct-chat/conversations?mode=${mode}`);
      const items: Conversation[] = res?.data || [];
      setConversations(items);
      if (selectFirst && items.length && !activeIdRef.current) {
        setActiveId(items[0].id);
      }
    } catch (e: any) {
      setError(e?.message || 'Không thể tải danh sách hội thoại.');
    } finally {
      setLoadingList(false);
    }
  };

  const loadMessages = async (convId: string) => {
    if (!convId) return;
    try {
      const res: any = await api.get(`/direct-chat/conversations/${convId}/messages`);
      setMessages(res?.data || []);
      setConversations((prev) => prev.map((c) => (c.id === convId ? { ...c, unreadCount: 0 } : c)));
    } catch (e: any) {
      setError(e?.message || 'Không thể tải tin nhắn.');
    }
  };

  useEffect(() => {
    void loadConversations(true);
    if (mode === 'customer') {
      api
        .get('/direct-chat/businesses')
        .then((r: any) => setBusinesses(r?.data || []))
        .catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  useEffect(() => {
    if (activeId) void loadMessages(activeId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Native WebSocket Realtime Connection
  useEffect(() => {
    const token = localStorage.getItem('travelgo_token');
    if (!token) return;
    let alive = true;
    let ws: WebSocket | null = null;
    let retryTimer: number | null = null;

    const connect = () => {
      if (!alive) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${window.location.host}/ws/chat?token=${encodeURIComponent(token)}`;
      ws = new WebSocket(url);
      ws.onopen = () => {
        if (alive) setWsConnected(true);
      };
      ws.onmessage = (evt) => {
        try {
          const payload = JSON.parse(evt.data);
          if (payload?.type === 'message' && payload.message) {
            const incoming: DirectMessage = payload.message;
            if (incoming.conversationId === activeIdRef.current) {
              setMessages((prev) => (prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming]));
            }
            void loadConversations(false);
          }
        } catch {}
      };
      ws.onclose = () => {
        if (alive) {
          setWsConnected(false);
          retryTimer = window.setTimeout(connect, 4000);
        }
      };
      ws.onerror = () => {
        ws?.close();
      };
    };

    connect();
    return () => {
      alive = false;
      if (retryTimer) window.clearTimeout(retryTimer);
      ws?.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  const startWithBusiness = async (businessId: string, businessName: string) => {
    try {
      setError('');
      const res: any = await api.post('/direct-chat/conversations', { businessId, subject: `Tư vấn dịch vụ ${businessName}` });
      const conv: Conversation = res.data;
      setShowNew(false);
      await loadConversations(false);
      setActiveId(conv.id);
    } catch (e: any) {
      setError(e?.message || 'Không thể bắt đầu cuộc trò chuyện.');
    }
  };

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || !activeId || sending) return;
    setSending(true);
    setDraft('');
    setError('');
    try {
      const res: any = await api.post(`/direct-chat/conversations/${activeId}/messages`, { body: text, mode });
      const created: DirectMessage = res.data;
      setMessages((prev) => (prev.some((m) => m.id === created.id) ? prev : [...prev, created]));
      void loadConversations(false);
    } catch (e: any) {
      setDraft(text);
      setError(e?.message || 'Không thể gửi tin nhắn.');
    } finally {
      setSending(false);
    }
  };

  const activeConv = conversations.find((c) => c.id === activeId);
  const myRole = mode === 'partner' ? 'PARTNER' : 'CUSTOMER';

  return (
    <div className={mode === 'customer' ? 'mx-auto max-w-6xl px-4 pb-12 pt-24 sm:px-6' : 'hgp-page hgbo-stack'}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">
            {mode === 'partner' ? 'Tin nhắn trực tiếp từ khách hàng' : 'Tin nhắn trực tiếp với Đối tác'}
          </h1>
          <p className="text-sm text-slate-500">
            Trao đổi trực tiếp thời gian thực về phòng, lịch khởi hành tour và yêu cầu đặc biệt.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${wsConnected ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-slate-100 text-slate-500'}`}>
            {wsConnected ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
            {wsConnected ? 'WebSocket Realtime đang kết nối' : 'Đang kết nối lại…'}
          </span>
          {mode === 'customer' && (
            <button
              type="button"
              onClick={() => setShowNew((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-orange-700"
            >
              <Plus className="h-4 w-4" /> Nhắn cơ sở mới
            </button>
          )}
        </div>
      </div>

      {error && <div className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-800">{error}</div>}

      {showNew && mode === 'customer' && (
        <div className="mb-4 rounded-2xl border border-orange-200 bg-orange-50/70 p-4">
          <p className="mb-2.5 text-xs font-bold uppercase tracking-wider text-orange-800">Chọn cơ sở đối tác để bắt đầu chat trực tiếp:</p>
          <div className="flex flex-wrap gap-2">
            {businesses.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => void startWithBusiness(b.id, b.name)}
                className="inline-flex items-center gap-2 rounded-xl border border-orange-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-800 hover:border-orange-500 hover:text-orange-700"
              >
                <Building2 className="h-3.5 w-3.5 text-orange-500" />
                {b.name} {b.city ? `· ${b.city}` : ''}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="grid min-h-[540px] grid-cols-1 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm md:grid-cols-12">
        <aside className="border-b border-slate-200 md:col-span-4 md:border-r md:border-b-0">
          <div className="border-b border-slate-100 bg-slate-50 px-4 py-3 text-xs font-bold uppercase tracking-wider text-slate-500">
            Hội thoại ({conversations.length})
          </div>
          <div className="max-h-[500px] divide-y divide-slate-100 overflow-y-auto">
            {loadingList ? (
              <p className="p-4 text-sm text-slate-400">Đang tải hội thoại…</p>
            ) : !conversations.length ? (
              <div className="p-6 text-center text-sm text-slate-500">
                <MessageSquare className="mx-auto mb-2 h-8 w-8 text-slate-300" />
                {mode === 'customer' ? 'Chưa có cuộc trò chuyện nào. Bấm "Nhắn cơ sở mới" để bắt đầu!' : 'Chưa có khách hàng nào nhắn tin.'}
              </div>
            ) : (
              conversations.map((c) => {
                const title = mode === 'partner' ? c.customerName || 'Khách hàng' : c.businessName || 'Cơ sở đối tác';
                const active = c.id === activeId;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setActiveId(c.id)}
                    className={`flex w-full items-start gap-3 px-4 py-3.5 text-left transition-colors ${active ? 'bg-orange-50' : 'hover:bg-slate-50'}`}
                  >
                    <span className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${active ? 'bg-orange-600 text-white' : 'bg-slate-100 text-slate-600'}`}>
                      {mode === 'partner' ? <User className="h-4 w-4" /> : <Building2 className="h-4 w-4" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-bold text-slate-900">{title}</span>
                        {!!c.unreadCount && (
                          <span className="rounded-full bg-orange-600 px-2 py-0.5 text-[11px] font-bold text-white">{c.unreadCount}</span>
                        )}
                      </div>
                      <p className="truncate text-xs text-slate-500">{c.lastMessage || c.subject}</p>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        <section className="flex flex-col md:col-span-8">
          {!activeConv ? (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-slate-400">
              <MessageSquare className="mb-3 h-10 w-10 text-slate-300" />
              <p className="text-sm font-medium text-slate-600">Chọn một cuộc trò chuyện bên trái để bắt đầu nhắn tin trực tiếp.</p>
            </div>
          ) : (
            <>
              <div className="border-b border-slate-200 bg-slate-50/80 px-5 py-3.5">
                <h2 className="text-sm font-extrabold text-slate-900">
                  {mode === 'partner' ? activeConv.customerName : activeConv.businessName}
                </h2>
                <p className="text-xs text-slate-500">{activeConv.subject}</p>
              </div>
              <div className="flex-1 space-y-3 overflow-y-auto bg-slate-50/40 p-4 max-h-[400px]">
                {!messages.length && (
                  <p className="py-8 text-center text-xs text-slate-400">Hãy gửi lời chào đầu tiên — tin nhắn sẽ đến ngay lập tức qua WebSocket.</p>
                )}
                {messages.map((m) => {
                  const mine = m.senderRole === myRole;
                  return (
                    <div key={m.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                      <div className={`max-w-[78%] rounded-2xl px-4 py-2.5 text-sm shadow-xs ${mine ? 'rounded-tr-sm bg-orange-600 text-white' : 'rounded-tl-sm border border-slate-200 bg-white text-slate-800'}`}>
                        {!mine && <p className="mb-1 text-[11px] font-bold text-orange-600">{m.senderName}</p>}
                        <p className="whitespace-pre-wrap leading-relaxed">{m.body}</p>
                      </div>
                      <span className="mt-1 px-1 text-[10px] text-slate-400">{fmtTime(m.createdAt)}</span>
                    </div>
                  );
                })}
                <div ref={endRef} />
              </div>
              <form onSubmit={sendMessage} className="flex items-center gap-2 border-t border-slate-200 bg-white p-3">
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="Nhập tin nhắn trao đổi trực tiếp…"
                  maxLength={2000}
                  className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-orange-500"
                />
                <button
                  type="submit"
                  disabled={!draft.trim() || sending}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-orange-700 disabled:opacity-50"
                >
                  <Send className="h-4 w-4" /> Gửi
                </button>
              </form>
            </>
          )}
        </section>
      </div>
    </div>
  );
};
