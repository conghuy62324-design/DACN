/** Mở khung chat HuGo từ bất kỳ đâu trên web (header, trang chủ, footer…).
 *  Có `prompt` thì khung chat gửi luôn câu đó (hoặc điền sẵn nếu trợ lý đang bận trả lời). */
export const HUGO_OPEN_CHAT_EVENT = 'hugo:open-chat';

export type HuGoOpenChatDetail = { prompt?: string };

export function openHuGoChat(prompt?: string) {
  window.dispatchEvent(new CustomEvent<HuGoOpenChatDetail>(HUGO_OPEN_CHAT_EVENT, { detail: { prompt } }));
}
