import {fold} from '../services/registeredCatalogService.js';
import {normalizeCatalogTypos} from './catalogQueryIntent.js';
export function memoryCandidates(message:string){
 const s=normalizeCatalogTypos(fold(message));
 if(!/\b(?:thuong|hay nho|ghi nho|nho giup|nho dum|luu so thich|luu lai so thich|nho la (?:toi|minh)|so thich cua (?:toi|minh) la)\b/.test(s)||/\b(?:khong|dung|chua)\s+(?:nho|luu)\b/.test(s))return[];
 const rules:[RegExp,string,string][]=[
  [/\b(?:yen tinh|vang ve|it on)\b/,'quality','quiet'],
  [/\bsach se\b|\b(?:khach san|phong|ve sinh) (?:rat )?sach\b|(?:^|[,;])\s*sach\b/,'quality','clean'],
  [/\b(?:gia hop ly|tiet kiem|gia mem|binh dan)\b/,'quality','value'],
  [/\b(?:thien nhien|rung|nui|cay xanh)\b/,'interest','nature'],
  [/\b(?:van hoa|lich su|di san|pho co)\b/,'interest','culture'],
  [/\b(?:dac san|am thuc|hai san|an ngon)\b/,'interest','food'],
  [/\b(?:nghi duong|tam bien|bien dao|view bien)\b/,'interest','relax'],
  [/\bo to\b/,'transportation','car'],
  [/\bxe may\b/,'transportation','motorbike'],
  [/\b(?:nhe nhang|thu gian|thong tha|chill)\b/,'pace','relaxed'],
  [/\b(?:can bang|vua phai)\b/,'pace','balanced'],
  [/\b(?:kham pha nhieu|di nhieu noi|lich trinh day)\b/,'pace','packed'],
 ];
 return rules.filter(([p,type,value])=>{
  const m=p.exec(s);
  if(!m)return false;
  const before=s.slice(Math.max(0,m.index-28),m.index);
  return !/\b(?:khong|chang|dung|tranh)\s+(?:thich|muon|can|uu tien|di)?\s*$/.test(before)&&!!type&&!!value;
 }).map(([,type,value])=>({type,value}));
}
export function memoryInterestIds(items:any[]){const map:Record<string,string>={nature:'thien-nhien',culture:'van-hoa',food:'am-thuc',relax:'nghi-duong'};return items.filter(p=>p.type==='interest'&&map[p.value]).map(p=>map[p.value]);}
export function compactReviewEvidence(insight:any){const aspects=(Object.values(insight?.aspects||{}) as any[]).sort((a,b)=>(b.counts.NEGATIVE+b.counts.MIXED)-(a.counts.NEGATIVE+a.counts.MIXED)||b.supportCount-a.supportCount).slice(0,4);return `${insight?.isDemo?'DEMO. ':''}${insight?.analyzedReviewCount||0} đánh giá phân tích được; ý kiến khách, không phải cam kết. `+(aspects.length?aspects.map(a=>`${a.label}: ${a.counts.POSITIVE} tích cực/${a.counts.NEGATIVE} tiêu cực/${a.counts.MIXED} trái chiều/${a.counts.UNKNOWN} chưa rõ, ${a.supportCount} bằng chứng.`).join(' '):'Chưa có đủ bằng chứng.')+' Mẫu nhỏ hoặc trái chiều cần được nêu rõ; không suy thành xu hướng chắc chắn.';}
export function reviewTradeoffSummary(insight:any){
 if(!insight?.analyzedReviewCount)return'';
 const aspects=Object.values(insight.aspects||{}) as any[];
 const top=(key:'POSITIVE'|'NEGATIVE')=>aspects.filter(a=>a.counts?.[key]>0).sort((a,b)=>b.counts[key]-a.counts[key])[0];
 return `${insight.isDemo?'DEMO · ':''}${insight.analyzedReviewCount} nhận xét; khen ${top('POSITIVE')?.label||'chưa rõ'} (${top('POSITIVE')?.counts.POSITIVE||0}), chê ${top('NEGATIVE')?.label||'chưa rõ'} (${top('NEGATIVE')?.counts.NEGATIVE||0}). Chưa xác minh lưu trú.`;
}
export function reviewEvidenceText(insight:any){if(!insight)return'';const aspects=Object.values(insight.aspects||{}) as any[];if(!aspects.length)return 'Chưa có đủ bình luận công khai được cho phép phân tích để nêu ưu/nhược điểm; mình không tự tạo nhận xét.';return (insight.isDemo?'Đánh giá DEMO phục vụ kiểm thử. ':'')+'Tổng hợp có giới hạn theo quy tắc, từ ý kiến khách hàng; không phải tiện ích hay cam kết đã được cơ sở xác minh. '+aspects.filter(a=>a.supportCount>0).map(a=>`${a.label}: ${a.supportCount} đánh giá đề cập (${a.counts.POSITIVE} tích cực, ${a.counts.NEGATIVE} tiêu cực, ${a.counts.MIXED} trái chiều, ${a.counts.NEUTRAL} trung tính, ${a.counts.UNKNOWN} chưa rõ). ${a.supportCount===1?'Chỉ một đánh giá, chưa đủ để nói là xu hướng.':a.supportCount<5?'Mẫu còn ít, chưa đủ kết luận chắc chắn.':'Đây là nhận xét lặp lại trong mẫu, chưa bảo đảm tính đại diện.'} ${a.sentiment==='MIXED'?'Ý kiến trái chiều, không kết luận chung là tốt hoặc xấu.':''}`).join(' ');}
