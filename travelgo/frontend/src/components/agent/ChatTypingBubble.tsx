import React from 'react';
import { Sparkles } from 'lucide-react';

export const ChatTypingBubble: React.FC<{ label?: string }> = ({ label = 'HuGo Assistant' }) => (
  <div
    role="status"
    aria-label="Trợ lý đang soạn câu trả lời"
    className="mr-auto flex items-end gap-2.5 pt-1"
  >
    <span
      aria-hidden="true"
      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-orange-600 text-white shadow-xs"
    >
      <Sparkles className="h-3.5 w-3.5" />
    </span>
    <div className="rounded-2xl rounded-bl-sm border border-slate-200/90 bg-white px-4 py-3 shadow-xs">
      <p className="mb-1.5 text-[11px] font-bold text-orange-600 leading-none">{label}</p>
      <div className="hg-typing-dots" aria-hidden="true">
        <span className="hg-typing-dot" />
        <span className="hg-typing-dot" />
        <span className="hg-typing-dot" />
      </div>
    </div>
  </div>
);
