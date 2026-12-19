// node --experimental-strip-types tests/voiceRules.test.ts [bộ-mù.json]
import { readFileSync } from 'node:fs';
import { confirmationStep, decideConfirmation, shouldReview, speakCommand, type VoiceLang } from '../src/components/hugo-local-ai/voiceRules.ts';

let failed = 0;
const check = (name: string, ok: boolean) => { if (!ok) { failed++; console.log('SAI:', name); } };

const cases: [string, VoiceLang, number | null, string][] = [
  ['xác nhận', 'vi', 0.93, 'send'], ['Xác nhận.', 'vi', 0.8, 'send'], ['đúng rồi, đặt đi', 'vi', 0.9, 'send'], ['xác nhận', 'vi', null, 'send'],
  ['confirm', 'en', 0.9, 'send'], ['확인합니다', 'ko', 0.9, 'send'], ['确认', 'zh', 0.9, 'send'], ['確定します', 'ja', 0.9, 'send'],
  ['xác nhận', 'vi', 0.5, 'ask'], ['xác nhận', 'vi', 0, 'ask'], ['xác nhận', 'vi', NaN, 'ask'],
  ['ừ', 'vi', 0.99, 'ask'], ['ok', 'vi', 0.99, 'ask'], ['được', 'vi', 0.99, 'ask'], ['chắc vậy', 'vi', 0.99, 'ask'],
  ['không, đừng đặt', 'vi', 0.99, 'ask'], ['xác nhận nếu còn bàn ngoài trời', 'vi', 0.99, 'ask'], ['đặt đi mà 4 người nhé', 'vi', 0.99, 'ask'],
  ['xác nhận chưa', 'vi', 0.99, 'ask'], ["don't book it", 'en', 0.99, 'ask'], ['confirm, no wait', 'en', 0.99, 'ask'],
  ['예약하지 마세요', 'ko', 0.99, 'ask'], ['不要确认', 'zh', 0.99, 'ask'], ['確定しないで', 'ja', 0.99, 'ask'],
  ['confirm', 'vi', 0.99, 'ask'], ['thời tiết hôm nay thế nào', 'vi', 0.99, 'other'],
  ['cứu với bạn tôi không thở được', 'vi', 0.99, 'other'], ['help he is not breathing', 'en', 0.99, 'other'],
  ['quán này có chỗ đậu ô tô không', 'vi', 0.99, 'other'], ['không', 'vi', 0.99, 'ask'], ['cứu, đừng đặt', 'vi', 0.99, 'ask'],
];
for (const [text, lang, confidence, want] of cases) check(`${lang} "${text}" ${confidence} -> ${want}`, decideConfirmation(text, lang, confidence) === want);

const steps: [string, string, number | null, string[], string, string][] = [
  ['xác nhận rõ ngay sau đọc lại (nói) -> gửi', 'xác nhận', 0.93, ['a'], 'a', 'send'],
  ['xác nhận rõ ngay sau đọc lại (gõ) -> gửi', 'xác nhận', null, ['a'], 'a', 'send'],
  ['đã gửi, không còn thẻ -> nói lần nữa không gửi', 'xác nhận', 0.93, [], 'a', 'pass'],
  ['chi tiết đổi sau lần đọc lại -> đọc lại (nói)', 'xác nhận', 0.93, ['b'], 'a', 'read_back'],
  ['chi tiết đổi sau lần đọc lại -> đọc lại (gõ)', 'xác nhận', null, ['b'], 'a', 'read_back'],
  ['tin cậy thấp -> hỏi lại', 'xác nhận', 0.5, ['a'], 'a', 'ask'],
  ['mơ hồ -> hỏi lại', 'ok', 0.99, ['a'], 'a', 'ask'],
  ['hai thẻ -> bấm nút', 'xác nhận', 0.99, ['a', 'b'], 'a', 'many'],
];
for (const [name, text, confidence, ids, readBackId, want] of steps) check(name, confirmationStep(text, 'vi', confidence, ids, readBackId) === want);

check('câu khẩn cấp gửi ngay dù nghe không chắc', !shouldReview('cứu với bạn tôi ngất', 'vi', 0.3));
check('nghe không chắc thì xem lại', shouldReview('quán phở nào ngon', 'vi', 0.4));
check('có giờ, độ tin cậy vừa thì xem lại', shouldReview('đặt bàn 7 giờ tối', 'vi', 0.78));
check('câu thường nghe rõ thì gửi', !shouldReview('quán phở nào ngon', 'vi', 0.9));
check('sai hệ chữ thì xem lại', shouldReview('호텔 추천해 줘', 'vi', 0.95));
check('bật đọc', speakCommand('đọc to lên')?.on === true);
check('tắt đọc', speakCommand('thôi đừng đọc nữa')?.on === false);
check('nhớ cho lần sau', speakCommand('lần sau cứ nói cho tôi nghe')?.remember === true);
check('lệnh kèm câu hỏi', speakCommand('đọc to lên giúp mình xem khách sạn nào ở Huế rẻ nhất')?.only === false);
check('câu thường không phải lệnh', speakCommand('khách sạn nào ở Huế') === null);

const file = process.argv[2];
if (file) {
  const set = JSON.parse(readFileSync(file, 'utf8')) as { lang: VoiceLang; text: string; confidence: number; ro: boolean; loai: string }[];
  const wrong: string[] = [];
  let clear = 0, clearSent = 0, unclear = 0, asked = 0;
  for (const c of set) {
    const got = decideConfirmation(c.text, c.lang, c.confidence);
    if (c.ro) { clear++; if (got === 'send') clearSent++; else console.log(`hỏi lại câu rõ [${c.lang}] ${c.text} (${c.confidence})`); }
    else { unclear++; if (got === 'send') wrong.push(`[${c.lang}/${c.loai}] ${c.text} (${c.confidence})`); else if (got === 'ask') asked++; }
  }
  console.log(`\nbộ ${file}: ${set.length} lượt`);
  console.log(`GỬI SAI: ${wrong.length}/${unclear}`);
  wrong.forEach(w => console.log('  ', w));
  console.log(`câu chưa rõ -> hỏi lại: ${asked}/${unclear}; -> coi như câu thường, không gửi đơn: ${unclear - asked - wrong.length}/${unclear}`);
  console.log(`câu xác nhận rõ -> gửi ngay: ${clearSent}/${clear} (phần còn lại được hỏi lại)`);
  if (wrong.length) failed++;
}
console.log(failed ? `\n${failed} lỗi` : '\ntất cả đúng');
process.exit(failed ? 1 : 0);
