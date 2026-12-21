/** Thương hiệu HuGo · phương án 2 "Nhiệt đới" (người dùng chọn 18/12/2026). */
import React from 'react';

/** Logo: thuyền buồm trên nền xanh biển, mặt trời vàng, thân thuyền hồng san hô. */
export const HuGoMark: React.FC<{ size?: number; className?: string }> = ({ size = 36, className }) => (
  <svg className={className} width={size} height={size} viewBox="0 0 40 40" aria-hidden="true" focusable="false">
    <circle cx="20" cy="20" r="20" fill="#00A6A6" />
    <circle cx="27.5" cy="11.5" r="5" fill="#FFB627" />
    <path d="M19 8.5v19.5H8.5z" fill="#FFFFFF" />
    <path d="M21 13v15h9.5z" fill="#FFE1E8" />
    <path d="M7.5 30h25l-3.2 4.2H10.7z" fill="#EF476F" />
  </svg>
);

/** Icon trợ lý AI: ngôi sao lấp lánh trắng + mặt trời nhỏ, đặt trên nền gradient san hô (nền do CSS lo). */
export const HuGoAiIcon: React.FC<{ size?: number; className?: string }> = ({ size = 24, className }) => (
  <svg className={className} width={size} height={size} viewBox="0 0 56 56" aria-hidden="true" focusable="false">
    <path d="M26 5l4.6 13.9L44.5 23.5 30.6 28.1 26 42l-4.6-13.9L7.5 23.5l13.9-4.6z" fill="currentColor" />
    <circle cx="44" cy="43" r="7.5" fill="#FFD166" />
    <circle cx="12" cy="44" r="3.2" fill="currentColor" opacity=".75" />
  </svg>
);

/** Đầu robot HuGo (tĩnh, khớp linh vật HuGoMascot) — dùng làm icon nhỏ, vd thẻ "Trợ lý HuGo" ở footer. */
export const HuGoBotHead: React.FC<{ size?: number; className?: string }> = ({ size = 24, className }) => (
  <svg className={className} width={size} height={size} viewBox="8 2 104 80" aria-hidden="true" focusable="false">
    <path d="M60 22V11" stroke="#1E293B" strokeWidth="3" strokeLinecap="round" />
    <circle cx="60" cy="8" r="4.5" fill="#FFB627" stroke="#1E293B" strokeWidth="2.5" />
    <rect x="13" y="40" width="11" height="20" rx="5" fill="#EF476F" stroke="#1E293B" strokeWidth="3" />
    <rect x="96" y="40" width="11" height="20" rx="5" fill="#EF476F" stroke="#1E293B" strokeWidth="3" />
    <rect x="21" y="20" width="78" height="58" rx="25" fill="#00A6A6" stroke="#1E293B" strokeWidth="3" />
    <rect x="30" y="30" width="60" height="39" rx="17" fill="#0284C7" />
    <ellipse cx="47.5" cy="47" rx="5.2" ry="6.6" fill="#D8FFF8" />
    <ellipse cx="72.5" cy="47" rx="5.2" ry="6.6" fill="#D8FFF8" />
    <circle cx="49.3" cy="44.6" r="1.8" fill="#1E293B" />
    <circle cx="74.3" cy="44.6" r="1.8" fill="#1E293B" />
    <path d="M51 57.5q9 8 18 0" fill="none" stroke="#FFD166" strokeWidth="3.2" strokeLinecap="round" />
  </svg>
);
