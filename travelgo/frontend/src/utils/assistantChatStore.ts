/**
 * Giữ cuộc trò chuyện với trợ lý khi tải lại trang.
 * Lưu trong sessionStorage: chỉ trong tab đang mở, mất khi đóng tab, xóa khi đăng xuất.
 * Gắn với tài khoản bằng một mã băm của phiên đăng nhập (không lưu chính token).
 */
const KEY = 'hugo_assistant_chat_v1';
const MAX_AGE_MS = 6 * 3600_000;

/** Mã băm ngắn (FNV-1a), chỉ để nhận ra đúng phiên đăng nhập. */
const tag = (token: string) => {
  let h = 2166136261;
  for (let i = 0; i < token.length; i++) { h ^= token.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
};

export interface StoredChat<T = unknown, M = unknown> { turns: T[]; meta?: M }

export function loadChat<T, M>(token: string): StoredChat<T, M> | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) || 'null');
    if (!saved || saved.owner !== tag(token) || !Array.isArray(saved.turns) || Date.now() - Number(saved.savedAt) > MAX_AGE_MS) return null;
    return { turns: saved.turns, meta: saved.meta };
  } catch { return null; }
}

export function saveChat(token: string, chat: StoredChat): void {
  try {
    if (!chat.turns.length) { sessionStorage.removeItem(KEY); return; }
    sessionStorage.setItem(KEY, JSON.stringify({ owner: tag(token), savedAt: Date.now(), turns: chat.turns, meta: chat.meta }));
  } catch { /* hết chỗ lưu hoặc trình duyệt chặn: bỏ qua, chat vẫn chạy bình thường */ }
}

export function clearChat(): void {
  try { sessionStorage.removeItem(KEY); } catch { /* ignore */ }
}
