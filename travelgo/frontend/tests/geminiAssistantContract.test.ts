import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { naturalChatError } from '../src/utils/naturalChatPresentation.ts';

test('Gemini chat keeps disclosure in the conversation and hides settings panels', () => {
  const panelPath = path.resolve(process.cwd(), 'src/components/agent/AgentCorePanel.tsx');
  const source = readFileSync(panelPath, 'utf8');
  // Gemini customers see disclosure in chat and sending a message supplies the session consent version.
  assert.match(source, /\[agreed,\s*setAgreed\]\s*=\s*useState\(false\)/);
  assert.match(source, /if\(customer&&v\.provider==='gemini'\)setAgreed\(true\)/);
  assert.match(source, /\{!simpleGemini&&<>/);
  assert.match(source, /Khi bạn gửi tin, câu hỏi và dữ liệu chuyến đi cần thiết sẽ được gửi đến Google Gemini/);
  // Every ChatGPT status poll and UI block requires notice?.provider === 'siwc'
  assert.match(source, /if\(notice\?\.provider==='siwc'\)void loadChatgptStatus\(\)/);
  assert.equal(/\{customer&&chatgpt\?\.enabled/.test(source), false);
  assert.equal(/\{customer&&chatgpt\?\.connected/.test(source), false);
  assert.match(source, /notice\?\.provider==='gemini'/);
});

test('Gemini provider errors render truthful Vietnamese messages without auto-retry', () => {
  assert.match(naturalChatError({ code: 'AGENT_PROVIDER_QUOTA' }), /Gemini đã đạt hạn mức/);
  assert.match(naturalChatError({ code: 'AGENT_PROVIDER_NOT_CONFIGURED' }), /AI chưa được người vận hành cấu hình/);
  for (const code of ['AGENT_PROVIDER_UNAVAILABLE', 'AGENT_PROVIDER_USAGE_INVALID', 'AGENT_PROVIDER_REFUSAL']) {
    assert.match(naturalChatError({ code }), /Gemini chưa hoàn tất câu trả lời/);
    assert.match(naturalChatError({ code }), /không tự gửi lại/);
  }
});
