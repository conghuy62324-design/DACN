// Gửi vài câu hỏi vào API trợ lý đang chạy local để xem câu trả lời. Dùng: node scripts/agentProbe.mjs "câu 1" "câu 2"
const BASE = process.env.AGENT_BASE || 'http://localhost:5001/api';
const ORIGIN = process.env.AGENT_ORIGIN || 'http://localhost:3001';
const EMAIL = process.env.AGENT_EVAL_EMAIL || 'customer.a@hugotravel.vn';
const PASSWORD = process.env.AGENT_EVAL_PASSWORD || 'travelgo2026seed'; // tài khoản seed trong README

export async function login() {
  const r = await fetch(`${BASE}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json', origin: ORIGIN }, body: JSON.stringify({ email: EMAIL, password: PASSWORD }) });
  const j = await r.json();
  if (!j?.data?.token) throw Error('Đăng nhập thất bại: ' + r.status);
  return j.data.token;
}

/** Xoá mọi phiên hội thoại của tài khoản (như khi đăng xuất), để không chạm giới hạn số phiên mở cùng lúc. */
export async function resetSessions(token) {
  await fetch(`${BASE}/agent/core/sessions`, { method: 'DELETE', headers: { authorization: 'Bearer ' + token, origin: ORIGIN } }).catch(() => undefined);
}

/** Hỏi một câu trong cuộc trò chuyện mới (hoặc tiếp tục nếu truyền conv). */
export async function ask(token, message, conv) {
  const conversation = conv ? { action: 'continue', id: conv.id, revision: conv.revision, requestId: crypto.randomUUID(), consentVersion: 'TRAVELGO_CORE_SLOTS_V1' }
    : { action: 'start', requestId: crypto.randomUUID(), consentVersion: 'TRAVELGO_CORE_SLOTS_V1' };
  const t0 = Date.now();
  const r = await fetch(`${BASE}/agent/core/chat`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token, origin: ORIGIN },
    body: JSON.stringify({ message, conversation, consentVersion: 'TRAVELGO_CORE_SLOTS_V1', intentVersion: 'NATURAL_CHAT_V3', useBookingHistory: false, useTripContext: false }) });
  const j = await r.json().catch(() => ({}));
  const d = j?.data || {};
  return { status: r.status, ms: Date.now() - t0, text: d.text || d.message || d.reply || '', tools: d.toolsUsed || d.tools || d.audit?.tools, result: d.result, conversation: d.conversation, raw: d };
}

if (import.meta.url === `file://${process.argv[1].replace(/\\/g, '/').replace(/^([A-Z]):/, '/$1:')}` || process.argv[1]?.endsWith('agentProbe.mjs')) {
  const token = await login();
  for (const q of process.argv.slice(2)) {
    const a = await ask(token, q);
    console.log(`\n=== ${q}\n[${a.status} ${a.ms}ms] keys=${Object.keys(a.raw).join(',')}\n${a.text}`);
  }
}
