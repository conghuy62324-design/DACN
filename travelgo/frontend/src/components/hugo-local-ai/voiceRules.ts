/**
 * Luật cho giọng nói (T017), không phụ thuộc React để chạy test được bằng node.
 * Nguyên tắc: xác nhận đặt chỗ chỉ khớp NGUYÊN CÂU với danh sách dưới đây; mọi thứ khác đều không gửi.
 */
export type VoiceLang = 'vi' | 'en' | 'ko' | 'zh' | 'ja';

export const CONFIRM_CONFIDENCE = 0.75;

const CONFIRM: Record<VoiceLang, string[]> = {
  vi: ['xác nhận', 'xác nhận đặt', 'tôi xác nhận', 'mình xác nhận', 'xác nhận nhé', 'đặt đi', 'đặt đi nhé', 'đúng rồi đặt đi', 'đúng rồi xác nhận'],
  en: ['confirm', 'i confirm', 'confirm it', 'confirm booking', 'confirm the booking', 'yes confirm', 'book it', 'yes book it'],
  ko: ['확인합니다', '예약 확정', '예약 확정해 주세요', '예약해 주세요', '네 예약해 주세요'],
  zh: ['确认', '我确认', '确认预订', '确认预定', '是的确认预订'],
  ja: ['確定', '確定します', '予約を確定します', '予約を確定してください', 'はい予約してください'],
};

// Có các chữ này thì khách có vẻ đang trả lời câu hỏi "đặt không": không đủ rõ để gửi, phải hỏi lại.
// \b của JavaScript chỉ hiểu chữ không dấu ("ừ" sẽ trượt), nên tự viết ranh giới từ theo chữ cái Unicode.
const word = (alternatives: string) => `(?<!\\p{L})(?:${alternatives})(?!\\p{L})`;
const LOOKS_LIKE_REPLY = new RegExp([
  'xác nhận|xac nhan|đặt|đồng ý|dong y',
  word('dat|ừ|ừm|ừa|ok|oke|okay|okie|được|duoc|chắc|chac|đúng|dung|vâng|dạ|đừng|không|khoan|thôi|ờ'),
  "confirm|don'?t",
  word('book|yes|yeah|yep|sure|no|nope|wait|cancel|fine|right'),
  '예약|확인|확정|^네|^응|아니|잠깐|좋아|취소',
  '确认|预订|预定|订|^好|^是|^对|^行|不|等等|取消',
  '予約|確定|確認|^はい|^うん|いいえ|だめ|待って|やめ|キャンセル',
].join('|'), 'iu');

export function normalize(text: string): string {
  return text.normalize('NFC').toLowerCase().replace(/[.,!?;:…"'“”‘’。、，！？「」~-]/g, ' ').replace(/\s+/g, ' ').trim();
}
const squeeze = (text: string) => normalize(text).replace(/ /g, '');

export function isExactConfirmation(text: string, lang: VoiceLang): boolean {
  const said = squeeze(text);
  return said.length > 0 && CONFIRM[lang].some(phrase => squeeze(phrase) === said);
}

/**
 * send: gửi yêu cầu. ask: không gửi, hỏi lại. other: không liên quan tới xác nhận, xử lý như câu hỏi thường.
 * `confidence` là null khi khách gõ phím.
 */
export function decideConfirmation(text: string, lang: VoiceLang, confidence: number | null): 'send' | 'ask' | 'other' {
  if (isExactConfirmation(text, lang)) {
    if (confidence === null) return 'send';
    return Number.isFinite(confidence) && confidence >= CONFIRM_CONFIDENCE ? 'send' : 'ask';
  }
  const said = normalize(text);
  if (!LOOKS_LIKE_REPLY.test(said)) return 'other';
  if (BOOKING_WORDS.test(said)) return 'ask';
  // Câu khẩn cấp, hoặc câu dài không nhắc gì tới đặt chỗ ("quán này có chỗ đậu xe không"),
  // phải tới được trợ lý. Cả hai đường đều không gửi đơn.
  if (EMERGENCY.test(said)) return 'other';
  return said.split(' ').length > 6 || squeeze(text).length > 30 ? 'other' : 'ask';
}

/**
 * Quyết định cuối cho một câu khi đang có thẻ đặt chỗ chờ gửi.
 * `readBackId` là thẻ (kèm đúng chi tiết) đã đọc lại cho khách; chi tiết đổi thì id đổi.
 */
export function confirmationStep(text: string, lang: VoiceLang, confidence: number | null, cardIds: string[], readBackId: string): 'pass' | 'many' | 'ask' | 'read_back' | 'send' {
  if (!cardIds.length) return 'pass';
  const decision = decideConfirmation(text, lang, confidence);
  if (decision === 'other' || (confidence === null && decision !== 'send')) return 'pass';
  if (cardIds.length > 1) return 'many';
  if (decision === 'ask') return 'ask';
  return cardIds[0] === readBackId ? 'send' : 'read_back';
}

const BOOKING_WORDS = /xác nhận|xac nhan|đặt|confirm|(?<!\p{L})book|예약|확인|확정|确认|预订|预定|订|予約|確定|確認/u;

const EMERGENCY = /cứu|cấp cứu|cháy|ngất|tai nạn|công an|help|emergency|fire|ambulance|police|살려|불이야|도와|구급|救命|着火|救护|助けて|火事|救急/i;
const DETAILS = /\d|giờ|ngày|tháng|người|triệu|nghìn|ngàn|đêm|mai|thứ|\b(am|pm|people|person|night|tonight|tomorrow|million)\b|시|명|박|내일|点|號|号|位|晚|明天|時|人|泊|明日/i;

function scriptFits(text: string, lang: VoiceLang): boolean {
  if (/[가-힣]/.test(text)) return lang === 'ko';
  if (/[ぁ-ヿ]/.test(text)) return lang === 'ja';
  if (/[一-鿿]/.test(text)) return lang === 'zh' || lang === 'ja';
  return true;
}

/** Câu nói thường: gửi luôn, hay để trong ô chat cho khách xem lại trước. */
export function shouldReview(text: string, lang: VoiceLang, confidence: number): boolean {
  if (EMERGENCY.test(text)) return false;
  if (!scriptFits(text, lang)) return true;
  if (!Number.isFinite(confidence) || confidence < 0.6) return true;
  return DETAILS.test(text) && confidence < 0.85;
}

const SPEAK_OFF = /thôi (đừng )?đọc|đừng đọc|tắt (đọc|giọng)|thoi dung doc|stop reading|stop talking|don'?t read|turn off (the )?voice|읽지 ?마|그만 읽|别读|不要读|不用读|読まないで|読み上げ.*(やめ|オフ)/i;
const SPEAK_ON = /trả lời bằng giọng nói|nói cho (tôi|mình|tui|em) nghe|đọc to( lên)?|đọc cho (tôi|mình|tui|em) nghe|tra loi bang giong noi|doc to len|read (it )?(out loud|aloud|to me)|answer (with|by) voice|소리 ?내서 읽어|음성으로 (답|말)|读出来|念给我听|用语音回答|読み上げて|声で答えて/i;
const REMEMBER = /lần sau|từ giờ|luôn luôn|next time|always|다음부터|항상|以后|下次|次から|いつも/i;

/** Câu bật/tắt đọc to. `only` = cả câu chỉ là lệnh, không cần gửi cho trợ lý. */
export function speakCommand(text: string): { on: boolean; remember: boolean; only: boolean } | null {
  const off = SPEAK_OFF.exec(text);
  const on = off ? null : SPEAK_ON.exec(text);
  const hit = off ?? on;
  if (!hit) return null;
  const rest = normalize(text.replace(hit[0], ' ').replace(REMEMBER, ' '));
  return { on: !off, remember: REMEMBER.test(text), only: rest.split(' ').filter(Boolean).length <= 4 };
}
