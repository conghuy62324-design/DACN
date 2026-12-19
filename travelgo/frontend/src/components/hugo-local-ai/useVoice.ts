/**
 * Mic và đọc to (T017). Mặc định dùng Web Speech API của trình duyệt (giai đoạn 1).
 * Chế độ riêng tư (giai đoạn 2, `local`): thu âm rồi gửi tới backend của máy này để Whisper nhận giọng,
 * và Piper đọc tiếng Việt; âm thanh không rời máy.
 * Không bao giờ nghe trong lúc đang đọc: câu đọc lại có chữ "xác nhận", mic mà nghe thấy thì nó tự xác nhận.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { VoiceLang } from './voiceRules';

const LOCALE: Record<VoiceLang, string> = { vi: 'vi-VN', en: 'en-US', ko: 'ko-KR', zh: 'zh-CN', ja: 'ja-JP' };

type Recognition = {
  lang: string; continuous: boolean; interimResults: boolean; maxAlternatives: number;
  onresult: ((event: any) => void) | null; onend: (() => void) | null; onerror: ((event: { error: string }) => void) | null;
  start(): void; abort(): void;
};
const recognitionClass = (): (new () => Recognition) | null =>
  (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition ?? null;
const synth = (): SpeechSynthesis | null => ('speechSynthesis' in window ? window.speechSynthesis : null);
const speakable = (text: string) => text.replace(/\*\*|__|`|#+ /g, '').replace(/^\s*-\s*/gm, '').replace(/\s*—\s*/g, ', ');

const mediaSupported = () => typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
const MAX_RECORD_MS = 12_000, NO_SPEECH_MS = 6_000, SILENCE_MS = 1_100;

/** Thu tới khi nói xong (im lặng một lúc) rồi trả file âm thanh; null nếu không ai nói hoặc bị hủy. */
async function record(cancelled: () => boolean): Promise<Blob | null> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  const context = new AudioContext();
  const analyser = context.createAnalyser();
  analyser.fftSize = 1024;
  context.createMediaStreamSource(stream).connect(analyser);
  const recorder = new MediaRecorder(stream);
  const chunks: Blob[] = [];
  recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
  const finished = new Promise<void>(resolve => { recorder.onstop = () => resolve(); });
  recorder.start();
  const samples = new Float32Array(analyser.fftSize);
  const started = Date.now();
  let floor = 0, spoke = false, lastVoice = started;
  await new Promise<void>(resolve => {
    const timer = window.setInterval(() => {
      analyser.getFloatTimeDomainData(samples);
      const level = Math.sqrt(samples.reduce((sum, v) => sum + v * v, 0) / samples.length);
      const now = Date.now();
      if (now - started < 300) floor = Math.max(floor, level);
      else if (level > Math.max(0.02, floor * 3)) { spoke = true; lastVoice = now; }
      const done = cancelled() || now - started > MAX_RECORD_MS || (spoke ? now - lastVoice > SILENCE_MS : now - started > NO_SPEECH_MS);
      if (done) { window.clearInterval(timer); resolve(); }
    }, 100);
  });
  if (recorder.state !== 'inactive') recorder.stop();
  await finished;
  stream.getTracks().forEach(track => track.stop());
  void context.close();
  return spoke && !cancelled() ? new Blob(chunks, { type: recorder.mimeType || 'audio/webm' }) : null;
}

export interface Voice {
  supported: boolean;
  listening: boolean;
  /** Đang chờ Whisper nhận giọng (chỉ ở chế độ riêng tư). */
  recognizing: boolean;
  isSpeaking(): boolean;
  listen(): void;
  stop(): void;
  /** Đọc dần: gọi với toàn bộ chữ đã nhận tới lúc này; chỉ các câu đã trọn vẹn được đọc, `done` thì đọc nốt. */
  feed(textSoFar: string, done: boolean): void;
  say(text: string, after?: () => void): void;
  hush(): void;
}

export function useVoice(lang: VoiceLang, handlers: { onInterim(text: string): void; onFinal(text: string, confidence: number): void; onError(code: string): void }, local = false): Voice {
  const [listening, setListening] = useState(false);
  const [recognizing, setRecognizing] = useState(false);
  const rec = useRef<Recognition | null>(null);
  const session = useRef(0);
  const player = useRef<{ audio: HTMLAudioElement | null; queue: Promise<void>; turn: number; busy: number }>({ audio: null, queue: Promise.resolve(), turn: 0, busy: 0 });
  const read = useRef(0);
  const h = useRef(handlers);
  h.current = handlers;

  const stop = useCallback(() => {
    const current = rec.current;
    rec.current = null;
    current?.abort();
    session.current++;
    setListening(false);
    setRecognizing(false);
  }, []);

  const hush = useCallback(() => {
    read.current = 0;
    synth()?.cancel();
    const p = player.current;
    p.turn++;
    p.audio?.pause();
    p.audio = null;
  }, []);

  /** Giọng Piper tiếng Việt từ backend. Các câu xếp hàng để đọc đúng thứ tự. */
  const speakLocal = useCallback((clean: string, after?: () => void) => {
    const p = player.current;
    const turn = p.turn;
    p.busy++;
    const run = async () => {
      try {
        if (turn !== p.turn) return;
        const response = await fetch('/api/ai-local/voice/tts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: clean }) });
        if (!response.ok || turn !== p.turn) return;
        const url = URL.createObjectURL(await response.blob());
        const audio = new Audio(url);
        p.audio = audio;
        await new Promise<void>(resolve => { audio.onended = () => resolve(); audio.onerror = () => resolve(); audio.onpause = () => resolve(); void audio.play().catch(() => resolve()); });
        URL.revokeObjectURL(url);
      } catch { /* không đọc được thì thôi, chữ vẫn hiện */ } finally { p.busy--; after?.(); }
    };
    p.queue = p.queue.then(run);
  }, []);

  const utter = useCallback((text: string, after?: () => void) => {
    const s = synth();
    const clean = speakable(text).trim();
    if (local && lang === 'vi') {
      if (!clean) { after?.(); return; }
      stop();
      // Backend nhận tối đa 1000 ký tự một lần: cắt theo câu.
      const parts: string[] = [];
      for (const sentence of clean.split(/(?<=[.!?\n])\s+/)) {
        if (parts.length && parts[parts.length - 1].length + sentence.length < 800) parts[parts.length - 1] += ` ${sentence}`;
        else parts.push(sentence.slice(0, 900));
      }
      parts.forEach((part, i) => speakLocal(part, i === parts.length - 1 ? after : undefined));
      return;
    }
    if (!s || !clean) { after?.(); return; }
    stop();
    const u = new SpeechSynthesisUtterance(clean);
    u.lang = LOCALE[lang];
    // Chế độ riêng tư chỉ dùng giọng có sẵn trong máy; giọng của trình duyệt chạy trên mạng thì không đọc.
    const voice = s.getVoices().find(v => (!local || v.localService) && v.lang.replace('_', '-').toLowerCase().startsWith(LOCALE[lang].slice(0, 2)));
    if (local && !voice) { after?.(); return; }
    if (voice) u.voice = voice;
    if (after) { u.onend = after; u.onerror = () => after(); }
    s.speak(u);
  }, [lang, stop, local, speakLocal]);

  const feed = useCallback((textSoFar: string, done: boolean) => {
    if (textSoFar.length < read.current) read.current = 0;
    const rest = textSoFar.slice(read.current);
    if (done) { read.current = 0; if (rest.trim()) utter(rest); return; }
    const ends = [...rest.matchAll(/[.!?。！？](?=\s)|[。！？]|\n/g)];
    const last = ends[ends.length - 1];
    if (!last || last.index === undefined) return;
    const cut = last.index + last[0].length;
    utter(rest.slice(0, cut));
    read.current += cut;
  }, [utter]);

  const listenLocal = useCallback(async () => {
    if (rec.current || player.current.busy > 0 || synth()?.speaking) return;
    const mine = ++session.current;
    const cancelled = () => session.current !== mine;
    setListening(true);
    try {
      const audio = await record(cancelled);
      if (!audio) return;
      setListening(false);
      setRecognizing(true);
      const response = await fetch(`/api/ai-local/voice/stt?lang=${lang}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: audio });
      if (cancelled()) return;
      if (!response.ok) { h.current.onError(response.status === 503 ? 'local-down' : 'local'); return; }
      const result = (await response.json()) as { text: string; confidence: number };
      if (result.text.trim()) h.current.onFinal(result.text.trim(), Number(result.confidence) || 0);
    } catch (error) {
      if (!cancelled()) h.current.onError(error instanceof DOMException && error.name === 'NotAllowedError' ? 'not-allowed' : 'local');
    } finally {
      if (!cancelled()) { setListening(false); setRecognizing(false); }
    }
  }, [lang]);

  const listen = useCallback(() => {
    if (local) { void listenLocal(); return; }
    const Class = recognitionClass();
    if (!Class || rec.current) return;
    synth()?.cancel();
    const r = new Class();
    r.lang = LOCALE[lang];
    r.continuous = false;
    r.interimResults = true;
    r.maxAlternatives = 1;
    r.onresult = event => {
      if (rec.current !== r || synth()?.speaking) return;
      let text = '';
      let final = true;
      let confidence = 1;
      for (let i = 0; i < event.results.length; i++) {
        text += event.results[i][0].transcript;
        if (event.results[i].isFinal) confidence = Math.min(confidence, Number(event.results[i][0].confidence) || 0);
        else final = false;
      }
      if (final) h.current.onFinal(text.trim(), confidence);
      else h.current.onInterim(text);
    };
    r.onerror = event => { if (event.error !== 'aborted' && event.error !== 'no-speech') h.current.onError(event.error); };
    r.onend = () => { if (rec.current === r) { rec.current = null; setListening(false); } };
    rec.current = r;
    try { r.start(); setListening(true); } catch { rec.current = null; setListening(false); h.current.onError('start'); }
  }, [lang, local, listenLocal]);

  useEffect(() => () => { rec.current?.abort(); session.current++; synth()?.cancel(); player.current.turn++; player.current.audio?.pause(); }, []);

  const isSpeaking = useCallback(() => !!synth()?.speaking || !!synth()?.pending || player.current.busy > 0, []);

  return { supported: local ? mediaSupported() : recognitionClass() !== null, listening, recognizing, isSpeaking, listen, stop, feed, say: utter, hush };
}
