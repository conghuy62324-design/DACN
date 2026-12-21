/** Chuông cảnh báo bằng Web Audio (không cần tệp âm thanh). Phải được mở sau một lần bấm của người dùng (chính sách trình duyệt). */
let ctx: AudioContext | null = null;
const getCtx = () => {
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  ctx = ctx ?? new AC();
  return ctx;
};
/** Gọi trong sự kiện bấm để "mở khoá" âm thanh. */
export const unlockAudio = () => { void getCtx()?.resume(); };
export function ringAlarm(): boolean {
  const c = getCtx();
  if (!c || c.state !== 'running') return false;
  const t0 = c.currentTime;
  [880, 660, 880, 660].forEach((freq, i) => {
    const o = c.createOscillator(); const g = c.createGain();
    o.type = 'square'; o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t0 + i * 0.28);
    g.gain.exponentialRampToValueAtTime(0.25, t0 + i * 0.28 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.28 + 0.24);
    o.connect(g); g.connect(c.destination);
    o.start(t0 + i * 0.28); o.stop(t0 + i * 0.28 + 0.26);
  });
  return true;
}
