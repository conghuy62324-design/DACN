import {WebSourceCards,CostAdviceCards} from './WebSourceCards';
import {LocationCombobox} from '../common/LocationCombobox';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { agentCoreClient, NATURAL_CHAT_V3, CORE_INTENT_V2, CORE_CLARIFICATION_ACTIONS, CORE_CONSENT, coreMetadata, readCoreResponse, type CoreMetadata } from '../../services/agentCoreClient';
import { authenticatedGreeting, naturalChatError } from '../../utils/naturalChatPresentation';
import { PlaceService } from '../../services/placeService';
import {TripService} from '../../services/tripService';
import {CustomerMemoryPanel,MEMORY_POLICY} from './CustomerMemoryPanel';
import {LanguageTurnActions} from './LanguageTurnActions';
import {ReviewInsightsPanel} from '../common/ReviewInsightsPanel';
import {api} from '../../services/api';
import { AgentResultCard } from './AgentResultCard';
import { BoundedToolCards } from './BoundedToolCards';
import { KG_EVIDENCE_LABELS } from '../../utils/boundedToolCards';
import { useBooking } from '../../context/BookingContext';
const money = (v: any) => v === null ? 'Chưa có giá' : new Intl.NumberFormat('vi-VN').format(v) + ' ₫';
export function AgentCorePanel({ token, onBack, customer = false, authenticatedName }: {
    token: string;
    onBack?: () => void;
    customer?: boolean;
    authenticatedName?: string;
}) {
    const client = useRef(agentCoreClient(token,customer?NATURAL_CHAT_V3:CORE_INTENT_V2)).current, active = useRef(true), pending = useRef(false), abort = useRef<AbortController>(), metadata = useRef<CoreMetadata>();
    const [greeting]=useState(()=>authenticatedGreeting(authenticatedName));
    const [chatgpt,setChatgpt]=useState<{enabled:boolean;connected:boolean;email?:string;model?:string}>();
    const [chatgptBusy,setChatgptBusy]=useState(false);
    const [chatgptStatus,setChatgptStatus]=useState<'loading'|'ready'|'error'>('loading');
    const loadChatgptStatus=async()=>{setChatgptStatus('loading');try{const r:any=await api.get('/agent/core/chatgpt/status',{headers:{Authorization:'Bearer '+token}});if(current()){setChatgpt(r.data);setChatgptStatus('ready');}}catch{if(current())setChatgptStatus('error');}};
    const connectChatgpt=async()=>{setChatgptBusy(true);try{const r:any=await api.post('/agent/core/chatgpt/start',{}, {headers:{Authorization:'Bearer '+token}});if(typeof r?.data?.url==='string'&&r.data.url.startsWith('https://auth.openai.com/'))window.location.assign(r.data.url);else throw Error();}catch{setError('Chưa mở được đăng nhập ChatGPT. Hãy thử lại.');setChatgptBusy(false);}};
    const disconnectChatgpt=async()=>{setChatgptBusy(true);try{const r:any=await api.post('/agent/core/chatgpt/disconnect',{}, {headers:{Authorization:'Bearer '+token}});setChatgpt(v=>v?{...v,connected:false,email:undefined,model:undefined}:v);await end();if(r?.data?.remoteRevocationConfirmed===false)setError('Đã ngắt trên máy này. Hãy kiểm tra quyền ứng dụng trong cài đặt ChatGPT nếu bạn muốn thu hồi quyền từ xa.');}catch{setError('Chưa ngắt được kết nối ChatGPT.');}finally{setChatgptBusy(false);}};
    const [incomingListing,setIncomingListing]=useState<any>();
    const [useBookingHistory,setUseBookingHistory]=useState(false);
    const [showPersonalDrawer,setShowPersonalDrawer]=useState(false);
    const [ownedTrips,setOwnedTrips]=useState<any[]>([]),[editingTrip,setEditingTrip]=useState<{id:string;title:string}>(),[tripMessage,setTripMessage]=useState('');
    const chatPanel=useRef<HTMLDivElement>(null),nearBottom=useRef(true);
    const [notice, setNotice] = useState<any>(), [agreed, setAgreed] = useState(false), [draft, setDraft] = useState(''), [turns, setTurns] = useState<any[]>([]), [busy, setBusy] = useState(false), [error, setError] = useState(''), [sessionNotice,setSessionNotice]=useState(''), [blocked, setBlocked] = useState(false), [clock, setClock] = useState(Date.now()), [meta, setMeta] = useState<CoreMetadata>(), [city, setCity] = useState(''), [cap, setCap] = useState(''), [amenities, setAmenities] = useState(''), [preferences, setPreferences] = useState(''), [ids, setIds] = useState<string[]>([]), [tripId, setTripId] = useState(''), [useTrip, setUseTrip] = useState(false), [ticket, setTicket] = useState<any>(), [confirmChecked, setConfirmChecked] = useState(false), [savedId, setSavedId] = useState('');
    useEffect(()=>{if(notice?.provider==='siwc')void loadChatgptStatus();},[notice?.provider,token]);
    const clarification = (data: any) => {
        const action = data.clarification && CORE_CLARIFICATION_ACTIONS[data.clarification.suggestedOperation as keyof typeof CORE_CLARIFICATION_ACTIONS];
        return action && <button disabled={busy || expired || blocked || !agreed} onClick={() => void send(action.message)} className="rounded border px-3 py-2">Xác nhận tác vụ: {action.label}</button>;
    };
    const { openBooking } = useBooking();
    const [memoryBusy,setMemoryBusy]=useState(false),[memoryMessage,setMemoryMessage]=useState(''),[showMemoryDrawer,setShowMemoryDrawer]=useState(false),[pendingConsentCandidate,setPendingConsentCandidate]=useState<any>(null);
    const savePreference=async(candidate:any,enableFirst=false)=>{if(memoryBusy||!current())return;setMemoryBusy(true);try{if(enableFirst){await api.put('/agent/memory/settings',{enabled:true,allowNew:true,policyVersion:MEMORY_POLICY},{headers:{Authorization:'Bearer '+token}});}await api.post('/agent/memory/preferences',{type:candidate.type,value:candidate.value,confirmed:true},{headers:{Authorization:'Bearer '+token}});if(current()){setPendingConsentCandidate(null);setMemoryMessage('Đã lưu sở thích "'+(candidate.label||candidate.value)+'" vào Trí nhớ AI dài hạn. Bạn có thể quản lý trong mục Trí nhớ & Sở thích AI.');window.dispatchEvent(new Event('travelgo:memory-changed'));}}catch(err:any){if(current()){const needConsent=err?.response?.status===428||err?.status===428||err?.code==='MEMORY_CONSENT_REQUIRED'||err?.response?.data?.code==='MEMORY_CONSENT_REQUIRED';if(needConsent&&!enableFirst){setPendingConsentCandidate(candidate);setMemoryMessage('Bộ nhớ sở thích dài hạn chưa được bật trên tài khoản này. Bạn có thể xác nhận đồng ý bật và lưu ngay bên dưới.');}else{setMemoryMessage('Chưa lưu sở thích. Hãy mở mục Trí nhớ & Sở thích AI để kiểm tra trạng thái đồng ý.');}}}finally{if(current())setMemoryBusy(false);}};
    const current = () => active.current && localStorage.getItem('travelgo_token') === token;
    const apply = (m: CoreMetadata) => { metadata.current = m; setMeta(m); };
    const expired = !!meta && Date.parse(meta.expiresAt) <= clock;
    useEffect(()=>{let live=true;if(customer&&agreed)void TripService.getTrips().then(items=>{if(live&&current()){setOwnedTrips(items);const id=new URLSearchParams(window.location.search).get('trip');if(id&&items.some(t=>t.id===id))setTripId(v=>v||id);}}).catch(()=>{if(live&&current())setTripMessage('Chưa tải được danh sách chuyến đã lưu.');});return()=>{live=false;};},[customer,agreed,savedId,token]);
    useEffect(()=>{const id=new URLSearchParams(window.location.search).get('listing');if(customer&&id&&/^[0-9a-f-]{36}$/i.test(id))void PlaceService.getPlaceById(id).then(p=>{if(current())setIncomingListing(p);}).catch(()=>{if(current())setError('Dịch vụ vừa chọn không còn hiển thị. Bạn tìm lại trong catalog nhé.');});},[customer,token]);
    useEffect(()=>{const panel=chatPanel.current;if(customer&&panel&&nearBottom.current){const latest=panel.querySelector<HTMLElement>('[data-turn-latest="true"]');if(!busy&&latest)panel.scrollTop+=latest.getBoundingClientRect().top-panel.getBoundingClientRect().top-12;else panel.scrollTop=panel.scrollHeight;}},[turns,busy,customer]);
    useEffect(() => { active.current = true; const c = new AbortController(); client.privacy(c.signal).then(v => { if (current())
        { setNotice(v); if(customer&&v.provider==='gemini')setAgreed(true); } }).catch(() => { if (current())
        if(!c.signal.aborted)setError(customer?'Chưa tải được thông tin quyền riêng tư. Bạn thử tải lại trang nhé.':'Chưa lấy được thông báo Core.'); }); const timer = setInterval(() => setClock(Date.now()), 1000); return () => { active.current = false; c.abort(); abort.current?.abort(); clearInterval(timer); if (metadata.current)
        void client.revoke().catch(() => { }); }; }, [client]);
    const end = async (reason?:'expired') => { abort.current?.abort(); setBlocked(true); setTurns([]); setIncomingListing(undefined); setTicket(undefined); setDraft('');setCity('');setCap('');setAmenities('');setPreferences('');setTripId('');setUseTrip(false);setUseBookingHistory(false);setShowPersonalDrawer(false);setError('');setConfirmChecked(false);setSessionNotice(reason==='expired'?'Phiên trước đã hết sau 15 phút không gửi tin nhắn. Bắt đầu cuộc trò chuyện mới.':''); metadata.current = undefined; setMeta(undefined); setAgreed(customer&&notice?.provider==='gemini'); try {
        await client.revoke();
        if (current()) {
            setBlocked(false);
            setIds([]);
            setSavedId('');
            setEditingTrip(undefined);setOwnedTrips([]);setTripMessage('');
        }
    }
    catch {
        if (current()) { setBlocked(false); setError('Chưa xác nhận xóa phiên trên máy chủ; phiên cũ tự hết hạn theo giới hạn máy chủ.'); }
    } };
    useEffect(()=>{if(customer&&expired)void end('expired');},[customer,expired]);
    const send = async (message = draft, extra: any = {}) => {
        if (metadata.current && Date.now() >= Date.parse(metadata.current.expiresAt)) { void end('expired'); return; }
        if (pending.current || !current() || !message.trim() || !agreed || blocked || expired)
            return;
        pending.current = true;
        nearBottom.current = true;
        setBusy(true);
        setError('');
        setTicket(undefined);
        setConfirmChecked(false);
        const c = new AbortController();
        abort.current = c;
        const prior = metadata.current, req = prior ? { action: 'continue', id: prior.id, revision: prior.revision, requestId: crypto.randomUUID(), consentVersion: CORE_CONSENT } : { action: 'start', requestId: crypto.randomUUID(), consentVersion: CORE_CONSENT };
        try {
            const filters = { ...(city.trim() ? (/^\d{2}$|^destination:|^area:|^all$/.test(city)?{locationId:city}:{city:city.trim()}) : {}), ...(cap !== '' ? { maxPriceFrom: Number(cap) } : {}), ...(amenities.trim() ? { amenities: amenities.split(',').map(x => x.trim()).filter(Boolean) } : {}), ...(preferences.trim() ? { preferences: preferences.split(',').map(x => x.trim()).filter(Boolean) } : {}) };
            const r = await client.chat({ message, conversation: req, consentVersion: CORE_CONSENT, ...(Object.keys(filters).length ? { filters } : {}), ...(ids.length&&(!customer||message==="So sánh các lựa chọn này") ? { selectedIds: ids } : {}), ...(customer?{useBookingHistory,...(useTrip?{}:{useTripContext:false})}:tripId ? { tripId, useTripContext: useTrip } : {}), ...extra }, c.signal);
            if (!current() || c.signal.aborted)
                return;
            const d = readCoreResponse(r, req, prior);
            apply(d.conversation);
            setTurns(v => [...v.slice(-15), { message, data: d }]);
            if(d.editingTrip)setEditingTrip(d.editingTrip);
            setDraft('');
            if (d.confirmation)
                setTicket(d.confirmation);
        }
        catch (e: any) {
            if (!current() || c.signal.aborted)
                return;
            if (prior && e.code === 'AGENT_G2_SESSION_UNAVAILABLE') { void end('expired'); return; }
            try {
                if (e.conversation)
                    apply(coreMetadata(e.conversation, req, prior));
                else if (prior)
                    setBlocked(true);
            }
            catch {
                setBlocked(true);
            }
            setError(customer?naturalChatError(e):e.message || 'Không xử lý được yêu cầu. Không tự gửi lại.');
        }
        finally {
            pending.current = false;
            if (current())
                setBusy(false);
        }
    };
    const confirm = async () => { if (!ticket || !meta || !confirmChecked || pending.current || !current() || expired)
        return; const t = ticket; setTicket(undefined); pending.current = true; setBusy(true); setError(''); const c = new AbortController(); abort.current = c; try {
        const r: any = await client.confirm({ conversationId: meta.id, revision: meta.revision, ticketId: t.id, payloadHash: t.payloadHash, confirmed: true }, c.signal);
        if (current() && !c.signal.aborted) {
            if (r?.success !== true || r.data?.status !== 'saved' || typeof r.data.trip?.id !== 'string')
                throw Error();
            setSavedId(r.data.trip.id);
            setEditingTrip({id:r.data.trip.id,title:r.data.trip.title});setTripId(r.data.trip.id);
        }
    }
    catch (e: any) {
        if (current())
            setError((e.message || 'Chưa xác minh kết quả ghi.') + ' Không gửi lại tự động. Kiểm tra Chuyến đi của tôi trước khi tạo bản xem trước mới.');
    }
    finally {
        pending.current = false;
        if (current())
            setBusy(false);
    } };
    const cancelPreview=async()=>{if(!ticket||!meta||pending.current||!current())return;pending.current=true;setBusy(true);const c=new AbortController();abort.current=c;try{const r:any=await client.cancelPreview({conversationId:meta.id,revision:meta.revision,ticketId:ticket.id},c.signal);if(r?.success!==true||r.data?.cancelled!==true||r.data.savedTripChanged!==false)throw Error('CANCEL_NOT_CONFIRMED');if(current()){setTicket(undefined);setConfirmChecked(false);setTripMessage('Đã hủy bản xem trước; chuyến đã lưu không thay đổi.');}}catch{if(current())setError('Chưa hủy được bản xem trước. Không tự xác nhận lại; bạn có thể kết thúc phiên.');}finally{pending.current=false;if(current())setBusy(false);}};
    const choose = (p: any) => void send(p.category === 'hotel' ? 'Chọn khách sạn này' : p.category==='restaurant'?'Chọn nhà hàng này':'Lập lại lịch trình', { selection: { kind: ['hotel','restaurant'].includes(p.category)?p.category:'attraction', id: p.id } });
    const toggle = (id: string) => setIds(v => v.includes(id) ? v.filter(x => x !== id) : v.length < 5 ? [...v, id] : v);
    const cards = (items: any[]) => <div className="grid gap-3 sm:grid-cols-2">{items.map((p,index) => <article key={p.id} className="min-w-0 space-y-2 rounded-xl border bg-white p-3">{p.heroImage && <img src={p.heroImage} alt={p.name} loading="lazy" className="h-32 w-full rounded object-cover"/>}<h3 className="font-bold">{index+1}. {p.name}</h3><p>{p.city} · {p.province}</p>{p.address&&<p className="text-sm">Địa chỉ: {p.address}</p>}<p className="text-xs">{p.category==='hotel'?'Lưu trú':p.category==='restaurant'?'Ăn uống':'Tham quan'}</p><p className="font-semibold">{p.matchedRoom ? "Giá thấp nhất khách sạn" : "Giá từ"}: {money(p.priceFrom)}</p>{p.matchedRoom && <p className="text-sm font-semibold">Phòng {p.matchedRoom.name}: từ {money(p.matchedRoom.minRateVnd)}</p>}<p className="text-xs">{p.isDemo && "DEMO: giá giả định, không phải Booking thật. "}Đơn vị giá chưa xác minh; chưa xác nhận còn phòng/bàn.</p><p className="text-sm">{p.reviewCount > 0 && p.rating!==null ? `${p.rating} / 5 · ${p.reviewCount} đánh giá` : 'Chưa có đánh giá'}</p>{p.amenities?.length > 0 && <p className="text-sm">Tiện ích: {p.amenities.join(', ')}</p>}<ul className="text-xs">{(p.reasons || []).map((r: string, i: number) => <li key={i}>{r}</li>)}</ul>{Array.isArray(p.retrievalEvidence)&&p.retrievalEvidence.some((label:any)=>(KG_EVIDENCE_LABELS as readonly string[]).includes(label))&&<p className="text-xs text-sky-900">Vì sao gợi ý: {p.retrievalEvidence.filter((label:any)=>(KG_EVIDENCE_LABELS as readonly string[]).includes(label)).slice(0,3).join(' · ')}</p>}{p.reviewInsights&&<ReviewInsightsPanel placeId={p.id} insight={p.reviewInsights}/>}<label className="flex gap-2 text-sm"><input type="checkbox" checked={ids.includes(p.id)} onChange={() => toggle(p.id)}/>Chọn để xem/so sánh</label><div className="flex flex-wrap gap-3 text-sm"><Link to={p.href || '/places/' + p.id} className="underline">Xem trang dịch vụ</Link><button disabled={busy} onClick={() => void send('Xem chi tiết', { selectedIds: [p.id] })} className="underline">Chi tiết trong chat</button>{['hotel', 'restaurant','attraction','tour'].includes(p.category) && <button disabled={busy} onClick={() => choose(p)} className="underline">Dùng {p.category === 'hotel' ? 'khách sạn' : p.category==='restaurant'?'nhà hàng':'điểm tham quan'} này</button>}<button disabled={busy} onClick={() => void send('Chuẩn bị Booking', { selectedIds: [p.id] })} className="underline">Xem Booking</button></div></article>)}</div>;
    const result = (r: any, advisory?:any) => { if (!r)
        return null; if (r.type === 'bounded_tool_cards') return <BoundedToolCards result={r} busy={busy} ids={ids} onToggleId={toggle} onSend={(m, extra) => void send(m, extra)} onChoose={choose} onOpenBooking={openBooking} />; if(r.type==='knowledge_options')return <nav aria-label="Nguồn điểm tham quan" className="flex flex-col gap-2 text-sm">{r.items.map((p:any)=><div key={p.id}><Link to={p.href} className="break-words underline">Xem nguồn TravelGo: {p.name}</Link><button disabled={busy} onClick={()=>choose(p)} className="ml-3 rounded border p-2">Đưa {p.name} vào lịch trình</button></div>)}</nav>; if(customer&&advisory?.goal==='PRICE'&&r.type==='listing_details')
        return <Link className="inline-block text-sm underline" to={r.listing.href||'/places/'+r.listing.id}>Xem nguồn giá và thông tin {r.listing.name}</Link>; if (r.type === 'itinerary')
        return <AgentResultCard result={r} customer={customer}/>; if (r.type === 'registered_options')
        return <>{cards(r.items)}{r.warnings?.map((x: string, i: number) => <p key={i} className="text-xs text-slate-600">{x}</p>)}</>; if (r.type === 'comparison')
        return <div role="region" aria-label="Bảng so sánh dịch vụ" tabIndex={0} className="overflow-x-auto"><table className="min-w-[680px] w-full text-left text-sm [&_th]:px-3 [&_th]:py-2 [&_td]:px-3 [&_td]:py-2"><thead><tr><th>Dịch vụ</th><th>Giá từ</th><th>Tiện ích</th><th>Đánh giá</th></tr></thead><tbody>{r.items.map((p: any) => <tr key={p.id}><td>{p.name}</td><td className="whitespace-nowrap">{money(p.priceFrom)}</td><td>{p.amenities.join(', ')}</td><td>{p.reviewCount > 0 ? `${p.rating}/5 (${p.reviewCount})` : 'Chưa có'}</td></tr>)}</tbody></table><p>{customer?"So sánh giá tham khảo trong TravelGo; đơn vị giá chưa xác minh và chưa xác nhận còn phòng/bàn.":r.warning}</p></div>; if (r.type === 'listing_details')
        return cards([r.listing]); if (r.type === 'trip')
        return <section aria-label="Chuyến đi đã mở" className="space-y-3"><h3 className="font-bold">{r.trip.title}</h3><p>{r.trip.startDate} – {r.trip.endDate}</p>{Number.isFinite(r.trip.totalEstimatedCostVND)&&<p>Dự toán cả nhóm đã lưu: {money(r.trip.totalEstimatedCostVND)} · Ngân sách: {money(r.trip.totalBudgetUserVND)}</p>}<p className="text-sm">Dự toán có giả định; chưa xác minh đơn vị giá, còn chỗ hoặc giá Booking. Mở chuyến đi không ghi thay đổi.</p>{Array.isArray(r.trip.days)&&<ol className="space-y-2">{r.trip.days.map((d:any)=><li key={d.dayNumber} className="rounded border p-3"><p className="font-semibold">Ngày {d.dayNumber} · {d.date}</p><ul>{(Array.isArray(d.activities)?d.activities:[]).map((a:any)=><li key={a.id}>{a.title}</li>)}</ul>{Number.isFinite(d.dayEstimatedCostVND)&&<p>Dự toán ngày: {money(d.dayEstimatedCostVND)}</p>}</li>)}</ol>}<Link to={'/my-trips/' + encodeURIComponent(r.trip.id)} className="underline">Mở và chỉnh sửa Trip</Link></section>; if (r.type === 'booking_preview')
        return <div className="space-y-2"><h3 className="font-bold">Booking: {r.listing.name}</h3>{r.pricing && <><p>Đơn giá: {money(r.pricing.unitPrice)} · Số đơn vị: {r.pricing.quantity}</p><p>Giảm giá: {money(r.pricing.discountAmount)} · {customer?"Tổng dự tính":"Tổng dự tính từ Booking server"}: {money(r.pricing.totalAmount)}</p></>}<p>Chưa tạo Booking, chưa thanh toán hoặc xác nhận availability. Giá MVP tính theo khách, không phải phòng theo đêm.</p>{r.bookable && <button className="rounded border px-4 py-2" onClick={() => openBooking({ serviceType: r.listing.category, serviceId: r.listing.id, serviceName: r.listing.name, unitPrice: r.listing.priceFrom, imageUrl: r.listing.heroImage || undefined })}>Mở màn hình xác nhận Booking</button>}</div>; return null; };
    if(customer&&notice?.provider==='siwc'&&chatgptStatus!=='ready')return <section className="mx-auto flex min-h-[70dvh] max-w-xl items-center justify-center px-4 pt-24"><div className="w-full rounded-2xl border bg-white p-6 text-sm">{chatgptStatus==='loading'?'Đang kiểm tra kết nối ChatGPT…':<><p role="alert">Chưa kiểm tra được kết nối ChatGPT.</p><button type="button" className="mt-3 rounded border px-3 py-2" onClick={()=>void loadChatgptStatus()}>Thử lại</button></>}</div></section>;
    if(customer&&notice?.provider==='siwc'&&chatgpt?.enabled&&!chatgpt.connected)return <section className="mx-auto flex min-h-[70dvh] max-w-xl items-center justify-center px-4 pt-24">
      <div className="w-full space-y-4 rounded-2xl border bg-white p-6 shadow-sm">
        <h1 className="text-xl font-bold">Kết nối ChatGPT để dùng trợ lý TravelGo</h1>
        <p className="text-sm text-slate-700">Mỗi khách hàng đăng nhập ChatGPT của chính mình. TravelGo chỉ dùng kết nối đó cho cuộc trò chuyện của tài khoản này.</p>
        <button type="button" disabled={chatgptBusy} className="rounded-lg bg-slate-900 px-4 py-3 font-semibold text-white disabled:opacity-50" onClick={()=>void connectChatgpt()}>Tiếp tục với ChatGPT</button>
        {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
      </div>
    </section>;
    const simpleGemini=customer&&notice?.provider==='gemini';
    return <section className="mx-auto flex max-w-5xl flex-col gap-3 px-3 pb-5 pt-24 sm:px-6">
  {!simpleGemini&&<header className="flex items-center justify-between gap-3"><div className="min-w-0"><h1 className="truncate text-xl font-bold text-slate-900">{customer?'Trợ lý du lịch TravelGo':'Trợ lý AI · Catalog và Trip'}</h1><p className="text-xs text-slate-500">{notice?.provider==='gemini'?(notice.modelConfigured?'Gemini được cấu hình · chưa kiểm tra kết nối':'Gemini chưa được cấu hình'):notice?.provider==='siwc'&&chatgpt?.connected?'ChatGPT đã kết nối':notice?.modelConfigured?'AI local được cấu hình':'Agent Core · model OFF'}</p></div>{customer?<button onClick={()=>void end()} className="shrink-0 rounded-xl border bg-white px-3 py-2 text-sm font-semibold">+ Cuộc trò chuyện mới</button>:<button onClick={onBack} className="underline">Trở về hội thoại G1/G2</button>}</header>}
  {!simpleGemini&&<>
  <div className="space-y-2 rounded-xl border bg-white px-3 py-2">{customer&&notice?.provider==='gemini'&&<p className="text-xs text-slate-700">{notice.text}</p>}<div className="flex flex-wrap items-center justify-between gap-2"><label className="flex items-center gap-2 text-xs text-slate-700"><input type="checkbox" checked={agreed} onChange={e=>{setAgreed(e.target.checked);if(!e.target.checked&&meta)void end();}}/>{customer?'Tôi đồng ý dùng dữ liệu chuyến đi trong phiên 15 phút và gửi câu hỏi, dữ liệu cần thiết đến nhà cung cấp AI khi được bật':'Đồng ý giữ slots tạm tối đa 15 phút'}</label>{!customer&&<button onClick={()=>void end()} className="rounded border px-2 py-1 text-xs">Kết thúc phiên Core</button>}</div></div>
 {customer&&notice?.provider==='siwc'&&chatgpt?.enabled&&!chatgpt.connected&&<aside className="rounded-xl border bg-white p-3 text-sm"><p>ChatGPT chưa kết nối. Chỉ tài khoản TravelGo này được dùng kết nối.</p><div className="mt-2 flex flex-wrap gap-3"><button disabled={chatgptBusy} className="rounded bg-slate-900 px-3 py-2 text-white" onClick={()=>void connectChatgpt()}>Tiếp tục với ChatGPT</button><a className="underline" href="https://chatgpt.com/settings/usage" target="_blank" rel="noreferrer">Xem giới hạn sử dụng</a></div><p className="mt-2 text-xs">Bạn sẽ đăng nhập và chọn quyền sử dụng gói trong trang OpenAI. Không nhập mã xác minh vào TravelGo.</p></aside>}
 <details className="rounded-xl border bg-white px-3 py-2 text-sm"><summary className="cursor-pointer font-semibold text-slate-700">Quyền riêng tư và tuỳ chọn</summary><div className="mt-3 space-y-3">
 <p className="text-xs text-slate-600">{notice?.text||'Đang lấy thông báo quyền riêng tư…'}</p>
 {customer&&notice?.provider==='siwc'&&chatgpt?.connected&&<div className="flex flex-wrap items-center gap-3 rounded-lg border p-3 text-xs"><span>ChatGPT đang kết nối{chatgpt.model?' · '+chatgpt.model:''}. TravelGo tự nhớ thông tin chuyến đi trong phiên tối đa 15 phút.</span><button type="button" disabled={chatgptBusy} className="underline" onClick={()=>void disconnectChatgpt()}>Ngắt kết nối</button><a className="underline" href="https://chatgpt.com/settings/usage" target="_blank" rel="noreferrer">Xem giới hạn sử dụng</a></div>}
 <details className="rounded-xl border bg-white p-4"><summary className="cursor-pointer font-semibold">{customer?"Tuỳ chọn lọc và chuyến đi đã lưu":"Bộ lọc catalog và Trip của tôi"}</summary><div className="mt-3 grid gap-3 sm:grid-cols-2"><LocationCombobox label="Khu vực Agent" value={city} onChange={setCity}/><label>Giá từ tối đa (VND)<input aria-label={customer?"Giá từ tối đa":"Giá từ tối đa Core"} type="number" min="0" className="w-full rounded border p-2" value={cap} onChange={e => setCap(e.target.value)}/></label><label>Tiện ích bắt buộc, ngăn bởi dấu phẩy<input className="w-full rounded border p-2" value={amenities} onChange={e => setAmenities(e.target.value)}/></label><label>Sở thích ưu tiên<input className="w-full rounded border p-2" value={preferences} onChange={e => setPreferences(e.target.value)}/></label>{customer?<label>Chuyến đi đã lưu<select aria-label="Chuyến đi đã lưu" className="w-full rounded border p-2" value={tripId} onChange={e=>{setTripId(e.target.value);setUseTrip(false);setTicket(undefined);}}><option value="">Chọn chuyến đi của bạn</option>{ownedTrips.map(t=><option key={t.id} value={t.id}>{t.title} · {t.startDate}</option>)}</select></label>:<label>Mã Trip của tôi (trống để lưu mới)<input aria-label="Mã Trip Core" className="w-full rounded border p-2" value={tripId} onChange={e=>{setTripId(e.target.value);setTicket(undefined);}}/></label>}<label className="flex gap-2 text-sm"><input type="checkbox" checked={useTrip} onChange={e => setUseTrip(e.target.checked)}/>Cho phép dùng thông tin chuyến đi đã lưu để tính lại trong phiên; không dùng ghi chú riêng tư hoặc thông tin tài khoản.</label>{customer&&<button type="button" disabled={!tripId||!useTrip||!agreed||busy||blocked||expired} className="rounded border p-3 disabled:opacity-50" onClick={()=>void send("Xem Trip của tôi",{tripId,useTripContext:true})}>Mở chuyến đi để tiếp tục</button>}</div></details>
 {customer&&<label className="flex items-center gap-2 text-xs text-slate-700"><input type="checkbox" checked={useBookingHistory} onChange={e=>setUseBookingHistory(e.target.checked)}/>Cho phép AI dùng tối đa 5 đặt dịch vụ gần đây của tôi để tư vấn trong phiên này.</label>}
 {!customer&&<div className="flex flex-wrap gap-2">{['Tìm khách sạn', 'Tìm nhà hàng', 'So sánh các lựa chọn này', 'Xem Trip của tôi', 'Lưu Trip'].map(m => <button key={m} onClick={() => void send(m)} disabled={busy || !agreed || expired || blocked} className="rounded border bg-white px-3 py-2 text-sm disabled:opacity-40">{m}</button>)}</div>}
 {customer&&editingTrip&&<p role="status" className="rounded border border-sky-200 bg-sky-50 p-3">Đang chỉnh sửa: {editingTrip.title}. Mọi thay đổi chỉ là bản dự tính cho đến khi bạn xem trước và xác nhận cập nhật.</p>}{tripMessage&&<p role="status">{tripMessage}</p>}{customer&&ids.length>=2&&<button disabled={busy||blocked||expired} onClick={()=>void send('So sánh các lựa chọn này')} className="rounded border p-3">So sánh các lựa chọn đã chọn</button>}
 {error && <p role="alert" className="rounded-xl border bg-amber-50 p-4 text-amber-950">{error}</p>}{(blocked || expired) && <p role="status">Phiên chưa tiếp tục được; kết thúc và đồng ý lại để tạo phiên mới.</p>}{savedId && <p role="status">Đã lưu Trip. <Link to={'/my-trips/' + encodeURIComponent(savedId)} className="underline">Mở Trip đã lưu</Link></p>}
  {customer&&<details className="rounded-xl border bg-white p-3"><summary className="cursor-pointer font-semibold">Quản lý sở thích AI ghi nhớ</summary><CustomerMemoryPanel token={token}/></details>}{memoryMessage&&<p role="status" className="text-sm">{memoryMessage}</p>}</div></details>
  </>}
  <div className="flex min-h-[calc(100dvh-12rem)] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
  {simpleGemini&&<div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3"><h1 className="font-semibold text-slate-900">Trợ lý du lịch TravelGo</h1><div className="flex flex-wrap items-center gap-2"><button type="button" onClick={()=>setShowPersonalDrawer(v=>!v)} className="rounded-lg border px-3 py-2 text-sm">{showPersonalDrawer?'Đóng cá nhân hóa':'Cá nhân hóa'}</button><button type="button" onClick={()=>setShowMemoryDrawer(v=>!v)} className="rounded-lg border border-orange-200 bg-orange-50 px-3 py-2 text-sm font-medium text-orange-800 hover:bg-orange-100">{showMemoryDrawer?'Đóng Trí nhớ AI':'Trí nhớ & Sở thích AI'}</button><button type="button" onClick={()=>void end()} className="rounded-lg border px-3 py-2 text-sm">Cuộc trò chuyện mới</button></div></div>}
  {simpleGemini&&showPersonalDrawer&&<div className="space-y-3 border-b border-slate-200 bg-white p-4 text-sm">
    <label className="block">Chuyến đi đã lưu<select className="mt-1 w-full rounded border p-2" value={tripId} onChange={e=>{setTripId(e.target.value);setUseTrip(false);}}><option value="">Chọn chuyến đi của bạn</option>{ownedTrips.map(t=><option key={t.id} value={t.id}>{t.title} · {t.startDate}</option>)}</select></label>
    <label className="flex items-center gap-2"><input type="checkbox" checked={useTrip} disabled={!tripId} onChange={e=>setUseTrip(e.target.checked)}/>Cho phép AI dùng chuyến đi này trong phiên; không dùng ghi chú riêng tư.</label>
    {tripId&&useTrip&&<button type="button" disabled={busy||!agreed} className="rounded border px-3 py-2" onClick={()=>void send('Xem Trip của tôi',{tripId,useTripContext:true})}>Mở chuyến đi</button>}
    <label className="flex items-center gap-2"><input type="checkbox" checked={useBookingHistory} onChange={e=>setUseBookingHistory(e.target.checked)}/>Cho phép AI dùng tối đa 5 đặt dịch vụ gần đây của tôi để tư vấn trong phiên này.</label>
  </div>}
  {simpleGemini&&showMemoryDrawer&&<div className="max-h-[46dvh] space-y-3 overflow-y-auto border-b border-slate-200 bg-slate-50 p-3"><CustomerMemoryPanel token={token}/></div>}
  {simpleGemini&&memoryMessage&&<div role="status" className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-950"><span>{memoryMessage}</span>{pendingConsentCandidate&&<button type="button" disabled={memoryBusy} onClick={()=>void savePreference(pendingConsentCandidate,true)} className="rounded-lg bg-orange-600 px-3 py-1.5 font-semibold text-white disabled:opacity-50">Đồng ý bật Trí nhớ dài hạn & lưu "{pendingConsentCandidate.label}"</button>}</div>}
 <div ref={chatPanel} role="log" aria-label={customer?'Hội thoại TravelGo':'Hội thoại Core'} aria-live="polite" onScroll={()=>{const p=chatPanel.current;if(p)nearBottom.current=p.scrollHeight-p.scrollTop-p.clientHeight<100;}} className="min-h-[300px] flex-1 space-y-4 overflow-y-auto bg-slate-50 p-3 [overflow-wrap:anywhere] sm:p-5" style={{maxHeight:'calc(100dvh - 16rem)'}}>
 {sessionNotice&&<p role="status" className="mx-auto max-w-md rounded-full bg-slate-200 px-3 py-1 text-center text-xs text-slate-600">{sessionNotice}</p>}
  {customer&&<article data-testid="agent-greeting" className="mr-auto max-w-[92%] rounded-2xl rounded-tl-sm bg-white p-4 text-slate-800 shadow-sm"><p className="mb-2 text-xs font-semibold text-orange-700">HuGo Assistant</p><p>{greeting}</p>{simpleGemini&&<p className="mt-3 text-xs text-slate-600">Khi Gemini được bật, câu hỏi và dữ liệu chuyến đi cần thiết có thể được gửi đến Google Gemini để tư vấn. Phiên chat chỉ nhớ tạm tối đa 15 phút.</p>}</article>}
 {incomingListing&&<aside className="space-y-2 rounded-xl border border-teal-200 bg-teal-50 p-4"><p className="font-semibold">Bạn vừa chọn: {incomingListing.name}</p><p className="text-sm">{incomingListing.isDemo?'DEMO, giá giả định; không phải dịch vụ Booking thật.':'Trợ lý sẽ kiểm tra lại thông tin hiện tại trước khi sử dụng.'}</p><button disabled={!agreed||busy||blocked||expired} className="rounded border bg-white px-3 py-2 text-sm disabled:opacity-50" onClick={()=>void send('Xem chi tiết',{selectedIds:[incomingListing.id]})}>Xem dịch vụ trong cuộc trò chuyện</button></aside>}
 {turns.map((t, i) => <div key={i} data-turn-latest={i===turns.length-1?'true':undefined} className="min-w-0 space-y-2"><article aria-label="Tin nhắn của bạn" className="ml-auto w-fit max-w-[86%] rounded-2xl rounded-tr-sm bg-orange-600 px-4 py-3 text-white shadow-sm"><p className="whitespace-pre-wrap text-sm leading-6">{t.message}</p></article><article aria-label="Phản hồi của trợ lý" className={`${t.data.result ? 'w-full max-w-[92%]' : 'w-fit max-w-[80%]'} mr-auto space-y-3 rounded-2xl rounded-tl-sm bg-white px-4 py-3 text-slate-800 shadow-sm`}><p className="mb-1 text-xs font-semibold text-orange-700">HuGo Assistant</p><p className="whitespace-pre-wrap text-sm leading-6">{t.data.reply}</p>{t.data.memoryCandidates?.map((p:any)=><button key={p.type+p.value} disabled={memoryBusy} className="rounded border px-3 py-2 text-sm" onClick={()=>void savePreference(p)}>Xác nhận lưu: {p.label}</button>)}{t.data.languageWarning&&<p role="status" className="text-sm text-amber-800">{t.data.languageWarning}</p>}{result(t.data.result,t.data.advisory)}{t.data.knowledge?.sources?.length>0&&<nav aria-label="Nguồn kiến thức đã duyệt" className="flex flex-col gap-2 text-sm">{t.data.knowledge.sources.map((k:any,index:number)=><a key={index} href={k.href} rel="noopener noreferrer" className="break-words underline">{k.title} · Kiểm tra {k.reviewedAt?.slice(0,10)}</a>)}</nav>}{t.data.costIntelligence&&<CostAdviceCards value={t.data.costIntelligence}/>} {t.data.webRetrieval&&<WebSourceCards value={t.data.webRetrieval}/>}<LanguageTurnActions token={token} data={t.data} latest={i===turns.length-1} onClarify={(message,extra)=>void send(message,extra)}/>{i === turns.length - 1 && clarification(t.data)}{!customer&&t.data.missingFields?.includes('transportation') && i === turns.length - 1 && <div className="flex gap-3"><button disabled={busy} onClick={() => void send('Phương tiện: xe máy')} className="rounded border p-2">Xe máy</button><button disabled={busy} onClick={() => void send('Phương tiện: ô tô')} className="rounded border p-2">Ô tô</button></div>}</article></div>)}
 {busy&&<p role="status" className="text-sm text-sky-800">Trợ lý đang xử lý tin nhắn…</p>}</div>
 {ticket && <section aria-label={customer?"Xác nhận lưu chuyến đi":"Xác nhận lưu Trip Core"} className="space-y-3 rounded-xl border border-orange-300 bg-white p-4"><h2 className="font-bold">{ticket.operation === 'CREATE' ? 'Xem trước Trip mới' : 'Xem trước cập nhật Trip đã chọn'}</h2><p>{ticket.plan.title} · {ticket.plan.startDate} – {ticket.plan.endDate}</p><p>Dự toán: {money(ticket.plan.totalEstimatedCostVND)} · Ngân sách: {money(ticket.plan.totalBudgetUserVND)}</p><ol>{ticket.plan.days.map((d: any, i: number) => <li key={i}>Ngày {i + 1} ({d.date}): {d.activities.map((a: any) => a.title).join(' · ')} · {money(d.dayEstimatedCostVND)}</li>)}</ol><label className="flex gap-2"><input type="checkbox" checked={confirmChecked} onChange={e => setConfirmChecked(e.target.checked)}/>Tôi đã xem lịch trình/chi phí và đồng ý ghi Trip này.</label><button onClick={() => void confirm()} disabled={!confirmChecked || busy || expired || Date.parse(ticket.expiresAt) <= clock} className="rounded bg-orange-700 px-4 py-3 text-white disabled:opacity-50">{customer?(ticket.operation==="UPDATE"?"Xác nhận cập nhật chuyến đi":"Xác nhận lưu chuyến đi"):"Xác nhận lưu Trip Core"}</button><button type="button" disabled={busy} onClick={()=>void cancelPreview()} className="ml-3 rounded border p-3">Hủy bản xem trước</button></section>}
 {customer&&!ticket&&turns[turns.length-1]?.data.result?.type==="itinerary"&&<button disabled={busy||!agreed||blocked||expired} onClick={()=>void send("Lưu lịch trình")} className="m-3 rounded border bg-white p-3">Xem trước lưu chuyến đi</button>}<form onSubmit={e => { e.preventDefault(); void send(); }} className="border-t border-slate-200 bg-white p-3 sm:p-4"><label htmlFor="core-message" className="sr-only">{customer?'Tin nhắn của bạn':'Yêu cầu Core'}</label><div className="flex items-end gap-2"><textarea id="core-message" rows={2} maxLength={2000} value={draft} onChange={e => setDraft(e.target.value)} onKeyDown={e=>{if(customer&&e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();void send();}}} className="min-w-0 flex-1 resize-none rounded-xl border border-slate-300 p-3 text-base focus:border-orange-500 focus:outline-none" placeholder="Nhắn cho trợ lý…"/><button aria-describedby={customer&&!agreed?'chat-consent-help':undefined} disabled={busy || !agreed || !notice || !draft.trim() || blocked || expired} className="shrink-0 rounded-xl bg-orange-600 px-4 py-3 font-semibold text-white disabled:opacity-50">{busy ? 'Đang gửi…' : 'Gửi'}</button></div>{customer&&!agreed&&<p id="chat-consent-help" className="mt-2 text-xs text-slate-600">Chọn quyền nhớ phiên ở phía trên để gửi tin nhắn.</p>}{error&&<p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}</form>
 </div></section>;
}
