import {geoFold,DESTINATIONS,PROVINCES,resolveLocation,type GeoLocation} from '../geography/vietnam.js';
import {AsyncLocalStorage} from 'node:async_hooks';

// Request-local computed strings only; never a cross-customer cache or session transcript.
const normalizationScope=new AsyncLocalStorage<Map<string,Readonly<{raw:string;normalized:string}>>>();
export const withVietnameseNormalizationScope=<T>(work:()=>Promise<T>)=>normalizationScope.run(new Map(),work);

/** Documentary evidence must not apply conversational typo/alias rewrites (e.g. tháng). */
export const literalVietnamese=(v:string)=>v.normalize('NFD').replace(/\p{M}/gu,'').replace(/[đĐ]/g,'d').toLowerCase();
/** Separate attached quantities while preserving compact units (5tr2), dates and short geography aliases (q1). */
export const travelNumberSpacing=(v:string)=>v.replace(/\b([a-z]{2,})(?=\d)/g,'$1 ');

/** Lexical normalization only. Raw text remains the source for model quotes; no raw text is retained. */
export function normalizeVietnamese(message:string){
 const scope=normalizationScope.getStore(),cached=scope?.get(message);if(cached)return{...cached};
 const raw=message.normalize('NFC').trim().replace(/\s+/g,' ');
 const aliases:Record<string,string>={
  ks:'khach san',ksan:'khach san',htl:'khach san',
  rs:'resort',resot:'resort',rseort:'resort',homstay:'homestay',homsetay:'homestay',
  nh:'nha hang',cf:'ca phe',cafe:'ca phe',hs:'hai san',hb:'ho boi',
  lt:'lich trinh',ns:'ngan sach',pt:'phuong tien',dd:'dia diem',tq:'tham quan',
  nl:'nguoi lon',te:'tre em',ng:'nguoi',
  oto:'o to',moto:'xe may',xm:'xe may',
  rv:'review',dg:'danh gia',km:'khuyen mai',ud:'uu dai',ss:'so sanh',ct:'chi tiet',
  ko:'khong',hong:'khong',hok:'khong',kh:'khong',kg:'khong',hk:'khong',
  dc:'duoc',dk:'duoc',cx:'cung',cg:'cung',vs:'voi',
  bn:'bao nhieu',bnh:'bao nhieu',bnhiu:'bao nhieu',nhiu:'nhieu',
  ntn:'nhu the nao',nv:'nhu vay',j:'gi',z:'vay',
  xiu:'chut',tui:'toi',mik:'minh',mk:'minh',mn:'moi nguoi',nhg:'nhung',bt:'binh thuong',
  hnay:'hom nay',ngmai:'ngay mai',ctuan:'cuoi tuan',
  // Kiểu gõ chat hay gặp: "cb" chuẩn bị, "đj" đi, "mún" muốn, "ngừi" người, "k" không, "thg" tháng.
  cb:'chuan bi',dj:'di',mun:'muon',ngui:'nguoi',nguoj:'nguoi',thg:'thang',bnhieu:'bao nhieu',hnao:'hom nao',
  dt:'dien thoai',sdt:'so dien thoai',gđ:'gia dinh',gd:'gia dinh',
  tphcm:'tp hcm',hcm:'tp hcm'
 };
 const compounds:Record<string,string>={
  ngansach:'ngan sach',phuongtien:'phuong tien',lichtrinh:'lich trinh',
  khachsan:'khach san',nhahang:'nha hang',dulich:'du lich',quanan:'quan an',anngon:'an ngon',anuong:'an uong',amthuc:'am thuc',
  haisan:'hai san',hoboi:'ho boi',ganbien:'gan bien',viewbien:'view bien',thamquan:'tham quan',diadiem:'dia diem',dichoi:'di choi',
  nguoilon:'nguoi lon',treem:'tre em',baonhieu:'bao nhieu',nhuthenao:'nhu the nao',cuoituan:'cuoi tuan',homnay:'hom nay',ngaymai:'ngay mai',
  khuyenmai:'khuyen mai',uudai:'uu dai',danhgia:'danh gia',chitiet:'chi tiet',sosanh:'so sanh',datphong:'dat phong',datban:'dat ban',
  danang:'da nang',dalat:'da lat',nhatrang:'nha trang',phuquoc:'phu quoc',hoian:'hoi an',vungtau:'vung tau',phanthiet:'phan thiet',
  hanoi:'ha noi',saigon:'sai gon',halong:'ha long',quynhon:'quy nhon',ninhbinh:'ninh binh',cantho:'can tho'
 };
 const vocabulary=[
  'khach','san','nguoi','trieu','phuong','tien','ngay','dem','thang','ngan','sach','lich','trinh',
  'hang','phong','thich','thuan','chuyen','bien','view','resort','villa','homestay','quan','ngon',
  'danh','review','kiem','choi','tham','diem','tour','them','giam','tang','chon','sanh','tiet',
  'hoach','khong','duoc','nhieu','muon','giup','sang','chuan','chinh','khuyen','trung','trai'
 ];
 const keepAsIs=new Set([
  // Từ đúng chính tả nhưng chỉ cách một từ trên một chữ cái: giữ nguyên, không "sửa" nhầm
  // (trong -> trung, thiet -> tiet, them/then, thang/than...).
  'trong','thiet','thi','tho','thoi','the','then','tron','trang','tranh','trinh','khanh','thanh','hanh','danh','nhanh',
  'chung','nhung','phong','thong','chong','song','long','dong','hong','mong','cong','vong','trau','trao','chieu','thieu','phieu',
  'cuoi','tuoi','muoi','chan','than','khan','tran','gian','hanh','tien','tieng','kien','mien','dien','lien','bang','dang','vang',
  'nhan','nhin','tham','thap','thac','tinh','sinh','minh','binh','ninh','linh','dinh','thuc','chuc','trach','dich','tich','lanh'
 ]);
 const vocabSet=new Set(vocabulary);
 // Damerau-Levenshtein distance <= 1 (supports insertion, deletion, substitution, and adjacent transposition).
 const damerau1=(a:string,b:string)=>{
  if(a===b)return true;
  if(Math.abs(a.length-b.length)>1)return false;
  let i=0,j=0,edits=0;
  while(i<a.length&&j<b.length){
   if(a[i]===b[j]){i++;j++;continue;}
   if(++edits>1)return false;
   if(a.length===b.length&&i+1<a.length&&a[i]===b[j+1]&&a[i+1]===b[j]){i+=2;j+=2;continue;}
   if(a.length>b.length)i++;
   else if(b.length>a.length)j++;
   else{i++;j++;}
  }
  return edits+(a.length-i)+(b.length-j)<=1;
 };
 const isAdjacentSwap=(a:string,b:string)=>{
  if(a.length!==b.length)return false;
  let idx=-1;
  for(let i=0;i<a.length;i++)if(a[i]!==b[i]){idx=i;break;}
  if(idx<0||idx+1>=a.length)return false;
  return a[idx]===b[idx+1]&&a[idx+1]===b[idx]&&a.slice(idx+2)===b.slice(idx+2);
 };
 const word=(w:string)=>{
  if(aliases[w]||compounds[w])return aliases[w]||compounds[w];
  if(vocabSet.has(w)||keepAsIs.has(w))return w;
  // Collapse stretched or double-typed letters (e.g. khachhhhh -> khach, sann -> san, biien -> bien)
  const collapsed=w.replace(/([a-z])\1+/g,'$1');
  if(collapsed!==w&&vocabSet.has(collapsed))return collapsed;
  // Strip stray trailing Telex tone/modifier key (e.g. sanj -> san, hangf -> hang, bienr -> bien, chiinhs -> chinh)
  if(w.length>=4&&/[sfrxjw]$/.test(w)){
   const stripped=w.slice(0,-1),strippedCollapsed=stripped.replace(/([a-z])\1+/g,'$1');
   if(vocabSet.has(stripped))return stripped;
   if(vocabSet.has(strippedCollapsed))return strippedCollapsed;
  }
  // 4-char words: only fix adjacent transpositions for unambiguous travel words (e.g. veiw -> view, bein -> bien, hnag -> hang, lcih -> lich, kime -> kiem)
  if(w.length===4){
   const swaps=vocabulary.filter(v=>v.length===4&&v!=='ngan'&&isAdjacentSwap(w,v));
   return swaps.length===1?swaps[0]:w;
  }
  if(w.length<5)return w;
  // 5+ char words: unique Damerau-Levenshtein distance <= 1 match against core travel vocabulary
  const alternatives=vocabulary.filter(v=>v.length>=4&&damerau1(w,v));
  return alternatives.length===1?alternatives[0]:w;
 };
 // Preserve decimals, dates and compact numeric units. Do not fuzzy-rewrite places or numbers.
 const normalized=travelNumberSpacing(literalVietnamese(raw)).replace(/\b[a-z]+\b/g,word)
  // "t8".."t12" là tháng (t1–t7 hay dùng cho thứ trong tuần nên giữ nguyên).
  .replace(/\bt(8|9|1[0-2])\b/g,'thang $1')
  // Tên quen thuộc gõ sai dấu/âm cuối: "sài gòng", "đà lạc", "xe khác", "nha chang".
  .replace(/\bsai gong\b/g,'sai gon').replace(/\bda lac\b/g,'da lat').replace(/\bxe khac\b/g,'xe khach').replace(/\bnha chang\b/g,'nha trang')
  .replace(/\bphu (?:wuoc|woc|quot|quoc)\b/g,'phu quoc').replace(/\bvung (?:tao|tau)\b/g,'vung tau').replace(/\bha loi\b/g,'ha noi')
  .replace(/\s+/g,' ').replace(/[.!?]+$/,'').trim()
  // "tp hcm": "hcm" đã tự thêm "tp", không để thành "tp tp hcm" (mất chữ "từ" đứng ngay trước tên thành phố).
  .replace(/\b(?:tp|thanh pho) tp hcm\b/g,'tp hcm');
 const result={raw,normalized};if(scope&&scope.size<128&&message.length<=2000)scope.set(message,Object.freeze({...result}));return result;
}

export function conversationalLocation(value:string,explicit:boolean):GeoLocation|undefined{
 const s=geoFold(value).replace(/^(?:tinh|thanh pho|tp)\s+/,''),known=resolveLocation(value);
 if(known){if(/^[a-z]{2}$/.test(s)&&!explicit)return;return known;}
 if(!explicit)return;
 // Initialisms derive from the existing geographic names, never a second city mapping.
 const compact=s.replace(/\s/g,''),initials=DESTINATIONS.filter(g=>geoFold(g.name).split(' ').map(w=>w[0]).join('')===compact);
 if(initials.length===1)return initials[0];
 if(compact==='tphcm')return resolveLocation('TP. HCM');
 return;
}

// Derived once from the sole shared static geography; no mutable/private retrieval is cached.
const locationCandidates=[...DESTINATIONS,...PROVINCES].flatMap(g=>[g.name,g.catalogName,...g.aliases,...((g as any).legacyNames||[]),...(g.kind==='destination'?[geoFold(g.name).split(' ').map(w=>w[0]).join('')]:[])].map(n=>({g,key:geoFold(n),canonical:geoFold(n)===geoFold(g.name)||geoFold(n)===geoFold(g.catalogName)}))).sort((a,b)=>b.key.length-a.key.length);
export function travelLocations(text:string,awaiting?:string,extraLocations:readonly GeoLocation[]=[]){
 const hits:{geo:GeoLocation;start:number;end:number;role?:'departureCity'|'destinationCity'}[]=[];
 const dynamic=extraLocations.filter(g=>g.id.startsWith('area:')).flatMap(g=>[g.name,g.catalogName].map(n=>({g,key:geoFold(n),canonical:true})));
 for(const {g,key,canonical}of [...locationCandidates,...dynamic].sort((a,b)=>b.key.length-a.key.length)){if(!key||key.length<2)continue;let from=0,index:number;while((index=text.indexOf(key,from))>=0){from=index+key.length;if(index>0&&/[a-z0-9]/.test(text[index-1])||/[a-z0-9]/.test(text[from]||'')||hits.some(h=>index<h.end&&from>h.start))continue;
   const prefix=text.slice(0,index),before=prefix.trim().split(/\s+/).at(-1),role=/\b(?:xuat phat|khoi hanh)(?:\s+tu)?\s*$/.test(prefix)||before==='tu'?'departureCity':/^(?:di|den|toi|len|ra|xuong|o|tai|qua|sang)$/.test(before||'')||/\b(?:du lich|kham pha|lich trinh|ke hoach)\s*$/.test(prefix)?'destinationCity':undefined;
   const contextual=!!role||awaiting==='departure'||awaiting==='destination'||/\b(?:du lich|chuyen di|kham pha)\b/.test(prefix)||/^\s+(?:di|den|ra|toi)\b/.test(text.slice(from));
   if(!canonical&&key.replace(/\s/g,'').length<=3&&!contextual)continue;
   hits.push({geo:g,start:index,end:from,role});
  }}
 hits.sort((a,b)=>a.start-b.start);
 if(!hits.length){
  // Conservative 1-edit fuzzy fallback for multi-word destinations (e.g. "da nagn", "nha trnag", "phu qouc", "da lta").
  const words=[...text.matchAll(/\b[a-z]+\b/g)];
  const destCanonicals=DESTINATIONS.map(g=>({g,key:geoFold(g.name),parts:geoFold(g.name).split(' ')})).filter(c=>c.parts.length===2&&c.key.length>=6);
  const editDist1=(a:string,b:string)=>{
   if(a===b)return true;
   if(Math.abs(a.length-b.length)>1)return false;
   let i=0,j=0,edits=0;
   while(i<a.length&&j<b.length){
    if(a[i]===b[j]){i++;j++;continue;}
    if(++edits>1)return false;
    if(a.length===b.length&&i+1<a.length&&a[i]===b[j+1]&&a[i+1]===b[j]){i+=2;j+=2;continue;}
    if(a.length>b.length)i++;
    else if(b.length>a.length)j++;
    else{i++;j++;}
   }
   return edits+(a.length-i)+(b.length-j)<=1;
  };
  for(let idx=0;idx+1<words.length;idx++){
   const w1=words[idx],w2=words[idx+1];
   if(text.slice(w1.index!+w1[0].length,w2.index!).trim()!=='')continue;
   const phrase=`${w1[0]} ${w2[0]}`;
   const matches=destCanonicals.filter(c=>editDist1(phrase,c.key));
   if(matches.length===1){
    const start=w1.index!,end=w2.index!+w2[0].length;
    if(hits.some(h=>start<h.end&&end>h.start))continue;
    const prefix=text.slice(0,start),before=prefix.trim().split(/\s+/).at(-1);
    const role=/\b(?:xuat phat|khoi hanh)(?:\s+tu)?\s*$/.test(prefix)||before==='tu'?'departureCity':/^(?:di|den|toi|len|ra|xuong|o|tai|qua|sang)$/.test(before||'')||/\b(?:du lich|kham pha|lich trinh|ke hoach)\s*$/.test(prefix)?'destinationCity':undefined;
    hits.push({geo:matches[0].g,start,end,role});
   }
  }
 }
 if(hits.length>=2&&!hits[0].role&&hits[1].role==='destinationCity')hits[0].role='departureCity';
 if(hits.length===1&&!hits[0].role&&['departure','destination'].includes(awaiting||''))hits[0].role=awaiting==='departure'?'departureCity':'destinationCity';
 return hits;
}

export type MoneyMention={amount:number;start:number;end:number;scope:'group'|'listing'|'person'|'person_day'|'group_day'|'unknown';relative?:1|-1;category?:'hotel'|'restaurant'};
export function moneyMentions(text:string):MoneyMention[]{
 const result:MoneyMention[]=[];
 // "ngày 15/1/2027 ngân sách 6 triệu": 2027 là năm, "ngân" thuộc "ngân sách".
 const pattern=/\b(\d+(?:[.,]\d+)?)\s*(trieu|tr|cu|nghin|ngan(?! sach\b)|k|vnd|dong)(\d)?\b/g;
 for(const m of text.matchAll(pattern)){const unit=m[2],mult=/^(trieu|tr|cu)$/.test(unit)?1000000:/^(k|nghin|ngan)$/.test(unit)?1000:1;
  const amount=Number(m[1].replace(',','.'))*mult+(m[3]?Number(m[3])*mult/10:0),start=m.index!,end=start+m[0].length;
  const preceding=text.slice(Math.max(text.lastIndexOf(',',start-1),text.lastIndexOf(';',start-1),-1)+1,start),suffix=text.slice(end,end+35);
  const person=/^\s*(?:\/\s*|(?:cho )?moi\s+)(?:nguoi|ng)\b/.test(suffix),nightly=/^\s*(?:\/\s*|(?:cho )?(?:moi|mot|1)\s+)(?:dem)\b/.test(suffix)||/\b(?:moi|mot|1)\s+dem\s+(?:duoi|toi da|khong qua|tam|khoang)?\s*$/.test(preceding),day=/^\s*(?:\/\s*|(?:cho )?moi\s+)(?:ngay|dem)\b/.test(suffix)||person&&/^\s*(?:\/\s*|(?:cho )?moi\s+)(?:nguoi|ng)\s*\/\s*ngay\b/.test(suffix);
  const hotel=/\b(?:khach san|phong|cho o)\b/.test(preceding),restaurant=/\b(?:nha hang|quan an|bua an)\b/.test(preceding),relative=/\b(?:tang them|them|cong them|giam(?: di| bot)?|bot)\s*$/.exec(preceding);
  const group=/\b(?:ngan sach (?:ca nhom|chuyen di)|tong (?:cong|ngan sach)|ca nhom)\b/.test(preceding);
  const listing=(hotel||restaurant)&&!group&&!relative;
  result.push({amount,start,end,scope:person?(day?'person_day':'person'):nightly?'unknown':day?'group_day':listing?'listing':'group',...(listing&&!nightly?{category:hotel?'hotel':'restaurant'}:{}),...(relative?{relative:/giam|bot/.test(relative[0])?-1:1}:{})});
 }
 return result;
}
