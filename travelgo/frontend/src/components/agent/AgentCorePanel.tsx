import {WebSourceCards,CostAdviceCards} from './WebSourceCards';
import {LocationCombobox} from '../common/LocationCombobox';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Calendar, Camera, Check, Clock, Compass, MapPin, Mic, Phone, Send, Square, Star, Utensils, Sparkles, CheckCircle2, X } from 'lucide-react';
import { useVoice } from '../hugo-local-ai/useVoice';
import { askPhoto, shrinkImage } from '../hugo-local-ai/client';
import { ChatTypingBubble } from './ChatTypingBubble';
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
const AMENITY_VI: Record<string, string> = { WIFI: 'Wi-Fi', PARKING: 'Bãi đỗ xe', POOL: 'Hồ bơi', TV: 'TV', AIR_CONDITIONING: 'Điều hòa', REFRIGERATOR: 'Tủ lạnh', SHOWER: 'Vòi sen', HAIR_DRYER: 'Máy sấy tóc', BALCONY: 'Ban công', SAFE: 'Két an toàn', TOWELS: 'Khăn tắm', KITCHEN: 'Bếp', BATHTUB: 'Bồn tắm' };
const money = (v: any) => v === null ? 'Chưa có giá' : new Intl.NumberFormat('vi-VN').format(v) + ' ₫';
const fmtViDate = (iso: any) => typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split('-').reverse().join('/') : String(iso || '');
const renderReplyText = (text: string) => {
    const cleaned = text.replace(/(^|\n)[*-]\s+/g, '$1• ');
    return cleaned.split(/(\*\*[^*]+\*\*|\*[^*\n]+\*)/g).map((part, idx) => {
        if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
            return <strong key={idx} className="font-semibold text-slate-900">{part.slice(2, -2)}</strong>;
        }
        if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
            return <em key={idx} className="italic text-slate-700">{part.slice(1, -1)}</em>;
        }
        return <span key={idx}>{part}</span>;
    });
};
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
    const [photo,setPhoto]=useState<string|null>(null);
    const photoPickerRef=useRef<HTMLInputElement>(null);
    const [ownedTrips,setOwnedTrips]=useState<any[]>([]),[editingTrip,setEditingTrip]=useState<{id:string;title:string}>(),[tripMessage,setTripMessage]=useState('');
    const chatPanel=useRef<HTMLDivElement>(null),ticketSectionRef=useRef<HTMLElement>(null),nearBottom=useRef(true);
    const [notice, setNotice] = useState<any>(), [agreed, setAgreed] = useState(false), [draft, setDraft] = useState(''), [pendingMessage, setPendingMessage] = useState(''), [turns, setTurns] = useState<any[]>([]), [busy, setBusy] = useState(false), [error, setError] = useState(''), [sessionNotice,setSessionNotice]=useState(''), [blocked, setBlocked] = useState(false), [clock, setClock] = useState(Date.now()), [meta, setMeta] = useState<CoreMetadata>(), [city, setCity] = useState(''), [cap, setCap] = useState(''), [amenities, setAmenities] = useState(''), [preferences, setPreferences] = useState(''), [ids, setIds] = useState<string[]>([]), [tripId, setTripId] = useState(''), [useTrip, setUseTrip] = useState(false), [ticket, setTicket] = useState<any>(), [confirmChecked, setConfirmChecked] = useState(false), [savedId, setSavedId] = useState('');
    useEffect(()=>{if(notice?.provider==='siwc')void loadChatgptStatus();},[notice?.provider,token]);
    const clarification = (data: any) => {
        const action = data.clarification && CORE_CLARIFICATION_ACTIONS[data.clarification.suggestedOperation as keyof typeof CORE_CLARIFICATION_ACTIONS];
        return action && <button disabled={busy || expired || blocked || !agreed} onClick={() => void send(action.message)} className="rounded border px-3 py-2">Xác nhận tác vụ: {action.label}</button>;
    };
    const { openBooking } = useBooking();
    const [memoryBusy,setMemoryBusy]=useState(false),[savingPrefKey,setSavingPrefKey]=useState(''),[savedPrefs,setSavedPrefs]=useState<Record<string,boolean>>({}),[memoryMessage,setMemoryMessage]=useState(''),[showMemoryDrawer,setShowMemoryDrawer]=useState(false),[pendingConsentCandidate,setPendingConsentCandidate]=useState<any>(null);
    useEffect(()=>{
        let live=true;
        const syncMemory=()=>{
            api.get('/agent/memory',{headers:{Authorization:'Bearer '+token}}).then((r:any)=>{
                if(!live||!current())return;
                const map:Record<string,boolean>={};
                for(const item of (r?.data?.items||[]))map[`${item.type}:${item.value}`]=true;
                setSavedPrefs(map);
            }).catch(()=>{});
        };
        syncMemory();
        window.addEventListener('travelgo:memory-changed',syncMemory);
        return()=>{live=false;window.removeEventListener('travelgo:memory-changed',syncMemory);};
    },[token]);
    const savePreference=async(candidate:any,enableFirst=false)=>{
        const key=`${candidate.type}:${candidate.value}`;
        if(memoryBusy||!current()||savedPrefs[key])return;
        setMemoryBusy(true);
        setSavingPrefKey(key);
        const postPref=()=>api.post('/agent/memory/preferences',{type:candidate.type,value:candidate.value,confirmed:true},{headers:{Authorization:'Bearer '+token}});
        const enableSettings=()=>api.put('/agent/memory/settings',{enabled:true,allowNew:true,policyVersion:MEMORY_POLICY},{headers:{Authorization:'Bearer '+token}});
        try{
            if(enableFirst)await enableSettings();
            try{
                await postPref();
            }catch(firstErr:any){
                const needConsent=firstErr?.response?.status===428||firstErr?.status===428||firstErr?.code==='MEMORY_CONSENT_REQUIRED'||firstErr?.response?.data?.code==='MEMORY_CONSENT_REQUIRED';
                if(needConsent){
                    await enableSettings();
                    await postPref();
                }else{
                    throw firstErr;
                }
            }
            if(current()){
                setSavedPrefs(prev=>({...prev,[key]:true}));
                setPendingConsentCandidate(null);
                setMemoryMessage('Đã lưu sở thích "'+(candidate.label||candidate.value)+'" vào Sở thích AI của bạn.');
                window.dispatchEvent(new Event('travelgo:memory-changed'));
            }
        }catch{
            if(current()){
                setMemoryMessage('Chưa lưu được sở thích "'+(candidate.label||candidate.value)+'". Bạn thử bấm lại hoặc kiểm tra mục Sở thích AI.');
            }
        }finally{
            if(current()){
                setMemoryBusy(false);
                setSavingPrefKey('');
            }
        }
    };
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
        setPendingMessage(message.trim());
        if (message === draft) setDraft('');
        setError('');
        setTicket(undefined);
        setConfirmChecked(false);
        const c = new AbortController();
        abort.current = c;
        const prior = metadata.current, req = prior ? { action: 'continue', id: prior.id, revision: prior.revision, requestId: crypto.randomUUID(), consentVersion: CORE_CONSENT } : { action: 'start', requestId: crypto.randomUUID(), consentVersion: CORE_CONSENT };
        try {
            const filters = { ...(city.trim() ? (/^\d{2}$|^destination:|^area:|^all$/.test(city)?{locationId:city}:{city:city.trim()}) : {}), ...(cap !== '' ? { maxPriceFrom: Number(cap) } : {}), ...(amenities.trim() ? { amenities: amenities.split(',').map(x => x.trim()).filter(Boolean) } : {}), ...(preferences.trim() ? { preferences: preferences.split(',').map(x => x.trim()).filter(Boolean) } : {}) };
            const r = await client.chat({ message, conversation: req, consentVersion: CORE_CONSENT, ...(Object.keys(filters).length ? { filters } : {}), ...(ids.length&&(!customer||message==="So sánh các lựa chọn này") ? { selectedIds: ids } : incomingListing && !turns.length ? { selectedIds: [incomingListing.id] } : {}), ...(customer?{useBookingHistory,...(useTrip?{}:{useTripContext:false})}:tripId ? { tripId, useTripContext: useTrip } : {}), ...extra }, c.signal);
            if (!current() || c.signal.aborted)
                return;
            const d = readCoreResponse(r, req, prior);
            apply(d.conversation);
            setTurns(v => [...v.slice(-15), { message, data: d }]);
            if(d.editingTrip)setEditingTrip(d.editingTrip);
            if(d.result?.type==='itinerary')setSavedId('');
            setDraft('');
            if (d.confirmation) {
                setTicket(d.confirmation);
                setConfirmChecked(true);
                setTimeout(() => ticketSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 80);
            }
        }
        catch (e: any) {
            if (!current() || c.signal.aborted)
                return;
            const errCode = String(e?.code || e?.response?.data?.code || '');
            const errStatus = Number(e?.status || e?.response?.status || 0);
            if (prior && (errCode.includes('SESSION_UNAVAILABLE') || errStatus === 404 || errStatus === 409)) {
                // Backend reloaded or session expired in RAM — transparently recover with a fresh session and resend once
                metadata.current = undefined;
                setMeta(undefined);
                setBlocked(false);
                try {
                    const freshReq = { action: 'start' as const, requestId: crypto.randomUUID(), consentVersion: CORE_CONSENT };
                    const retryRes = await client.chat({ message, conversation: freshReq, consentVersion: CORE_CONSENT, ...extra }, c.signal);
                    if (!current() || c.signal.aborted) return;
                    const retryData = readCoreResponse(retryRes, freshReq, undefined);
                    apply(retryData.conversation);
                    setTurns(v => [...v.slice(-15), { message, data: retryData }]);
                    if (retryData.editingTrip) setEditingTrip(retryData.editingTrip);
                    if (retryData.result?.type === 'itinerary') setSavedId('');
                    setDraft('');
                    if (retryData.confirmation) {
                        setTicket(retryData.confirmation);
                        setConfirmChecked(true);
                        setTimeout(() => ticketSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 80);
                    }
                    return;
                } catch (retryErr: any) {
                    if (!current() || c.signal.aborted) return;
                    setError(customer ? naturalChatError(retryErr) : retryErr?.message || 'Không xử lý được yêu cầu.');
                    return;
                }
            }
            try {
                if (e.conversation)
                    apply(coreMetadata(e.conversation, req, prior));
                else if (prior && !customer)
                    setBlocked(true);
            }
            catch {
                if (!customer) setBlocked(true);
            }
            setError(customer?naturalChatError(e):e.message || 'Không xử lý được yêu cầu. Không tự gửi lại.');
        }
        finally {
            pending.current = false;
            if (current()) {
                setBusy(false);
                setPendingMessage('');
            }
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
    const cards = (items: any[]) => <div className="grid gap-3 sm:grid-cols-2">{items.map((p,index) => {
        const catLabel = p.category === 'hotel' ? 'Lưu trú' : p.category === 'restaurant' ? 'Ẩm thực' : 'Tham quan';
        const catStyle = p.category === 'hotel' ? 'bg-sky-50 text-sky-700' : p.category === 'restaurant' ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700';
        return <article key={p.id} className="flex min-w-0 flex-col justify-between overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs hover:border-orange-300 hover:shadow-sm transition-all">
            <div>
                {p.heroImage && <div className="relative h-32 w-full bg-slate-100"><img src={p.heroImage} alt={p.name} loading="lazy" className="h-full w-full object-cover"/><span className={`absolute top-2.5 left-2.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold shadow-xs ${catStyle}`}>{catLabel}</span></div>}
                <div className="space-y-2 p-3.5">
                    <div className="flex items-start justify-between gap-2">
                        <h3 className="text-sm font-extrabold text-slate-900 leading-snug"><span className="mr-1.5 inline-flex h-5 w-5 items-center justify-center rounded-full bg-orange-100 text-[11px] font-bold text-orange-700">{index+1}</span>{p.name}</h3>
                        {p.reviewCount > 0 && p.rating !== null && <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-bold text-amber-700"><Star className="h-3 w-3 fill-amber-400 text-amber-400"/>{Number(p.rating).toFixed(1)}</span>}
                    </div>
                    <p className="flex items-start gap-1.5 text-xs text-slate-600"><MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-orange-500"/><span className="line-clamp-2">{p.address || `${p.city} · ${p.province}`}</span></p>
                    {p.category === 'hotel' && p.priceFrom !== null && <p className="text-sm font-extrabold text-orange-600">Từ {money(p.priceFrom)} <span className="text-xs font-medium text-slate-500">/ đêm</span></p>}
                    {p.amenities?.length > 0 && <div className="flex flex-wrap gap-1.5 pt-0.5">{p.amenities.slice(0, 4).map((a: string) => <span key={a} className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">{AMENITY_VI[a] || a}</span>)}</div>}
                </div>
            </div>
            <div className="border-t border-slate-100 px-3.5 py-2.5"><Link to={p.href || '/places/' + p.id} className="inline-flex items-center gap-1 text-xs font-bold text-orange-600 hover:text-orange-700 transition-colors">Xem trang dịch vụ <ArrowRight className="h-3.5 w-3.5"/></Link></div>
        </article>;
    })}</div>;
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
    const voice = useVoice('vi', {
        onInterim: (text) => setDraft(text),
        onFinal: (text) => {
            if (text && !pending.current) setDraft(text);
        },
        onError: (msg) => setError(msg),
    });

    const sendWithPhoto = async () => {
        if (!photo || pending.current || !current()) return;
        const caption = draft.trim() || 'Hãy xem ảnh này và tư vấn giúp mình.';
        const img = photo;
        setPhoto(null);
        setDraft('');
        pending.current = true;
        setBusy(true);
        setPendingMessage(caption);
        setError('');
        const c = new AbortController();
        abort.current = c;
        try {
            const res = await askPhoto(img, caption, 'vi', c.signal, {
                onStatus: () => {},
                onToken: () => {},
            });
            if (!current() || c.signal.aborted) return;
            setTurns((v) => [...v.slice(-15), { message: `📷 ${caption}`, data: { reply: res.answer || 'Mình đã xem ảnh của bạn.' } }]);
        } catch {
            if (current() && !c.signal.aborted) setError('Chưa phân tích được ảnh lúc này. Bạn thử gửi lại nhé.');
        } finally {
            pending.current = false;
            if (current()) { setBusy(false); setPendingMessage(''); }
        }
    };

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
 {customer&&editingTrip&&<p role="status" className="rounded border border-sky-200 bg-sky-50 p-3">Đang chỉnh sửa: {editingTrip.title}. Mọi thay đổi chỉ là bản dự tính cho đến khi bạn xem trước và xác nhận cập nhật.</p>}{tripMessage&&<p role="status">{tripMessage}</p>}
 {error && <p role="alert" className="rounded-xl border bg-amber-50 p-4 text-amber-950">{error}</p>}{(blocked || expired) && <p role="status">Phiên chưa tiếp tục được; kết thúc và đồng ý lại để tạo phiên mới.</p>}{savedId && <p role="status">Đã lưu Trip. <Link to={'/my-trips/' + encodeURIComponent(savedId)} className="underline">Mở Trip đã lưu</Link></p>}
  {customer&&<details className="rounded-xl border bg-white p-3"><summary className="cursor-pointer font-semibold">Quản lý sở thích AI ghi nhớ</summary><CustomerMemoryPanel token={token}/></details>}{memoryMessage&&<p role="status" className="text-sm">{memoryMessage}</p>}</div></details>
  </>}
  <div className="flex min-h-[calc(100dvh-12rem)] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-md">
  {simpleGemini&&<div className="flex flex-wrap items-center justify-between gap-3 bg-gradient-to-r from-[#083B63] via-[#0B4978] to-[#0C4D7D] px-5 py-3.5 text-white"><div className="flex items-center gap-3"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F25C05] text-white shadow-sm"><Sparkles className="h-4 w-4"/></span><div><h1 className="text-base font-extrabold text-white leading-tight">Trợ lý du lịch HuGo AI</h1><p className="text-xs text-sky-100/90">Tư vấn khách sạn, quán ăn, giọng nói, hình ảnh &amp; lập lịch trình thông minh</p></div></div><div className="flex flex-wrap items-center gap-2"><a href="tel:115" className="inline-flex items-center gap-1.5 rounded-xl bg-[#B42324] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#951B1C] transition-colors"><Phone className="h-3.5 w-3.5"/>Gọi 115</a><button type="button" onClick={()=>setShowPersonalDrawer(v=>!v)} className="rounded-xl border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20 transition-colors">{showPersonalDrawer?'Đóng cá nhân hóa':'Cá nhân hóa'}</button><button type="button" onClick={()=>setShowMemoryDrawer(v=>!v)} className="rounded-xl border border-orange-300/60 bg-[#F25C05] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#D94E04] transition-colors">{showMemoryDrawer?'Đóng sở thích AI':'Sở thích AI'}</button><button type="button" onClick={()=>void end()} className="rounded-xl border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20 transition-colors">+ Hội thoại mới</button></div></div>}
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
  {customer&&<article data-testid="agent-greeting" className="mr-auto max-w-[92%] rounded-2xl rounded-tl-sm bg-white p-4 text-slate-800 shadow-sm"><p className="mb-2 text-xs font-semibold text-orange-700">HuGo Assistant</p><p>{greeting}</p></article>}
 {incomingListing&&<aside className="space-y-2 rounded-xl border border-teal-200 bg-teal-50 p-4"><p className="font-semibold">Bạn vừa chọn: {incomingListing.name}</p><p className="text-sm">{incomingListing.isDemo?'DEMO, giá giả định; không phải dịch vụ Booking thật.':'Trợ lý sẽ kiểm tra lại thông tin hiện tại trước khi sử dụng.'}</p><button disabled={!agreed||busy||blocked||expired} className="rounded border bg-white px-3 py-2 text-sm disabled:opacity-50" onClick={()=>void send('Xem chi tiết',{selectedIds:[incomingListing.id]})}>Xem dịch vụ trong cuộc trò chuyện</button></aside>}
 {turns.map((t, i) => <div key={i} data-turn-latest={i===turns.length-1?'true':undefined} className="min-w-0 space-y-2.5"><article aria-label="Tin nhắn của bạn" className="ml-auto w-fit max-w-[82%] rounded-2xl rounded-tr-sm bg-orange-600 px-4 py-2.5 text-white shadow-xs"><p className="whitespace-pre-wrap text-sm leading-6">{t.message}</p></article><article aria-label="Phản hồi của trợ lý" className={`${t.data.result ? 'w-full max-w-[95%]' : 'w-fit max-w-[84%]'} mr-auto space-y-3 rounded-2xl rounded-tl-sm border border-slate-200/80 bg-white px-4 py-3.5 text-slate-800 shadow-xs`}><p className="mb-1 text-xs font-bold text-orange-600">HuGo Assistant</p><p className="whitespace-pre-wrap text-sm leading-6 text-slate-700">{renderReplyText(t.data.reply)}</p>{Array.isArray(t.data.memoryCandidates)&&t.data.memoryCandidates.length>0&&<div className="flex flex-wrap gap-2 pt-1">{t.data.memoryCandidates.map((p:any)=>{const prefKey=`${p.type}:${p.value}`;const isSaved=!!savedPrefs[prefKey];const isSaving=savingPrefKey===prefKey;return <button key={prefKey} type="button" disabled={memoryBusy||isSaved} className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-all ${isSaved?'border-emerald-300 bg-emerald-50 text-emerald-800 cursor-default':'border-orange-200 bg-orange-50 text-orange-800 hover:border-orange-400 hover:bg-orange-100 cursor-pointer disabled:opacity-60'}`} onClick={()=>void savePreference(p)}>{isSaved&&<Check className="h-3.5 w-3.5 text-emerald-600"/>}{isSaving?'Đang lưu…':isSaved?`Đã lưu: ${p.label}`:`Xác nhận lưu: ${p.label}`}</button>;})}</div>}{t.data.languageWarning&&<p role="status" className="text-sm text-amber-800">{t.data.languageWarning}</p>}{result(t.data.result,t.data.advisory)}{t.data.knowledge?.sources?.length>0&&<nav aria-label="Nguồn kiến thức đã duyệt" className="flex flex-col gap-1.5 text-xs text-slate-500">{t.data.knowledge.sources.map((k:any,index:number)=><a key={index} href={k.href} rel="noopener noreferrer" className="break-words text-orange-600 hover:underline">{k.title}</a>)}</nav>}{t.data.costIntelligence&&<CostAdviceCards value={t.data.costIntelligence}/>} {t.data.webRetrieval&&<WebSourceCards value={t.data.webRetrieval}/>}{!customer&&<LanguageTurnActions token={token} data={t.data} latest={i===turns.length-1} onClarify={(message,extra)=>void send(message,extra)}/>}{i === turns.length - 1 && clarification(t.data)}{!customer&&t.data.missingFields?.includes('transportation') && i === turns.length - 1 && <div className="flex gap-3"><button disabled={busy} onClick={() => void send('Phương tiện: xe máy')} className="rounded border p-2">Xe máy</button><button disabled={busy} onClick={() => void send('Phương tiện: ô tô')} className="rounded border p-2">Ô tô</button></div>}</article></div>)}
 {busy&&<div className="min-w-0 space-y-2.5">{pendingMessage&&<article aria-label="Tin nhắn đang gửi" className="ml-auto w-fit max-w-[82%] rounded-2xl rounded-tr-sm bg-orange-600 px-4 py-2.5 text-white shadow-xs"><p className="whitespace-pre-wrap text-sm leading-6">{pendingMessage}</p></article>}<ChatTypingBubble/></div>}</div>
 {ticket && (
   <section ref={ticketSectionRef} aria-label={customer?"Xác nhận lưu chuyến đi":"Xác nhận lưu Trip Core"} className="mx-3 my-2 overflow-hidden rounded-2xl border border-orange-200 bg-white shadow-md sm:mx-4">
     <div className="flex items-start justify-between gap-3 border-b border-orange-100 bg-gradient-to-r from-orange-50 to-amber-50/70 px-4 py-3.5">
       <div className="min-w-0">
         <div className="flex flex-wrap items-center gap-2">
           <span className="inline-flex items-center gap-1 rounded-full bg-orange-600 px-2.5 py-0.5 text-[11px] font-bold text-white">
             <Sparkles className="h-3 w-3" /> {ticket.operation === 'CREATE' ? 'Xem trước chuyến đi mới' : 'Xem trước cập nhật chuyến đi'}
           </span>
           <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold text-slate-700 border border-orange-200/80">
             {ticket.plan.days.length} ngày {Math.max(0, ticket.plan.days.length - 1)} đêm
           </span>
         </div>
         <h2 className="mt-1.5 text-base font-extrabold text-slate-900">{ticket.plan.title}</h2>
         <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
           <span className="inline-flex items-center gap-1 font-medium">
             <Calendar className="h-3.5 w-3.5 text-orange-500" />
             {fmtViDate(ticket.plan.startDate)} – {fmtViDate(ticket.plan.endDate)}
           </span>
           <span>Dự toán tham khảo: <strong className="text-slate-900">{money(ticket.plan.totalEstimatedCostVND)}</strong></span>
         </div>
       </div>
       <button type="button" onClick={() => void cancelPreview()} disabled={busy} aria-label="Đóng bản xem trước" className="rounded-lg p-1.5 text-slate-400 hover:bg-white hover:text-slate-700 transition-colors">
         <X className="h-4 w-4" />
       </button>
     </div>

     <div className="max-h-[42dvh] space-y-3 overflow-y-auto bg-slate-50/70 p-4">
       {ticket.plan.days.map((d: any, i: number) => (
         <div key={i} className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
           <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/90 px-3.5 py-2">
             <div className="flex items-center gap-2">
               <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-orange-500 text-xs font-bold text-white">{i + 1}</span>
               <span className="text-sm font-bold text-slate-900">Ngày {i + 1}</span>
               <span className="text-xs font-medium text-slate-500">· {fmtViDate(d.date)}</span>
             </div>
             {Number.isFinite(d.dayEstimatedCostVND) && (
               <span className="rounded-md bg-orange-50 px-2 py-0.5 text-xs font-semibold text-orange-700">
                 ~{money(d.dayEstimatedCostVND)}
               </span>
             )}
           </div>
           <ul className="divide-y divide-slate-100 px-3.5 py-1">
             {(Array.isArray(d.activities) ? d.activities : []).map((a: any, idx: number) => {
               const isFood = a.category === 'food' || /ăn trưa|ăn tối|ăn sáng|nhà hàng|quán/i.test(a.title || '');
               const isRest = /nghỉ ngơi|dự phòng|nhận phòng|trả phòng/i.test(a.title || '');
               return (
                 <li key={idx} className="flex items-start gap-2.5 py-2 text-sm">
                   <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg ${isFood ? 'bg-amber-50 text-amber-600' : isRest ? 'bg-slate-100 text-slate-500' : 'bg-sky-50 text-sky-600'}`}>
                     {isFood ? <Utensils className="h-3.5 w-3.5" /> : isRest ? <Clock className="h-3.5 w-3.5" /> : <Compass className="h-3.5 w-3.5" />}
                   </span>
                   <div className="min-w-0 flex-1">
                     <p className="font-medium text-slate-800 leading-snug">{a.title}</p>
                     {((a.expectedStart && a.expectedEnd) || (a.startTime && a.endTime)) && (
                       <p className="mt-0.5 text-xs text-slate-500">{a.expectedStart || a.startTime} – {a.expectedEnd || a.endTime}</p>
                     )}
                   </div>
                 </li>
               );
             })}
           </ul>
         </div>
       ))}
     </div>

     <div className="space-y-3 border-t border-slate-200 bg-white px-4 py-3.5">
       <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-700 hover:border-orange-300 transition-colors">
         <input type="checkbox" checked={confirmChecked} onChange={e => setConfirmChecked(e.target.checked)} className="h-4 w-4 accent-orange-600 rounded" />
         <span>Tôi đã xem lịch trình và đồng ý lưu vào <strong>Chuyến đi của tôi</strong>.</span>
       </label>
       <div className="flex flex-wrap items-center gap-2.5">
         <button
           onClick={() => void confirm()}
           disabled={!confirmChecked || busy || expired || Date.parse(ticket.expiresAt) <= clock}
           className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-orange-700 disabled:cursor-not-allowed disabled:opacity-45 transition-colors"
         >
           <CheckCircle2 className="h-4 w-4" />
           {customer ? (ticket.operation === 'UPDATE' ? 'Xác nhận cập nhật chuyến đi' : 'Xác nhận lưu chuyến đi') : 'Xác nhận lưu Trip Core'}
         </button>
         <button
           type="button"
           disabled={busy}
           onClick={() => void cancelPreview()}
           className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
         >
           Hủy bản xem trước
         </button>
       </div>
     </div>
   </section>
 )}
 {savedId&&<div role="status" className="mx-3 my-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900 sm:mx-4"><span className="inline-flex items-center gap-2 font-semibold"><CheckCircle2 className="h-4 w-4 text-emerald-600"/>Đã lưu chuyến đi vào Chuyến đi của tôi!</span><div className="flex flex-wrap items-center gap-2"><Link to="/my-trips" className="rounded-lg border border-emerald-600 bg-white px-3 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-50 transition-colors">Danh sách Chuyến đi</Link><Link to={'/my-trips/' + encodeURIComponent(savedId)} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 transition-colors">Mở chuyến đi đã lưu →</Link></div></div>}
 {customer&&!ticket&&!savedId&&turns.some(t=>t.data.result?.type==="itinerary")&&<div className="border-t border-slate-100 bg-orange-50/50 px-4 py-2.5 flex justify-end"><button disabled={busy||!agreed||blocked||expired} onClick={()=>void send("Lưu lịch trình")} className="inline-flex items-center gap-2 rounded-xl bg-orange-600 px-4 py-2 text-sm font-bold text-white shadow-sm hover:bg-orange-700 disabled:opacity-50 transition-colors"><CheckCircle2 className="h-4 w-4"/>Xem trước &amp; lưu vào Chuyến đi của tôi</button></div>}
 {photo&&<div className="flex items-center gap-3 border-t border-slate-200 bg-slate-50 px-4 py-2"><img src={`data:image/jpeg;base64,${photo}`} alt="Ảnh đính kèm" className="h-12 w-12 rounded-lg object-cover border border-slate-200"/><p className="flex-1 text-xs text-slate-600">Ảnh đã sẵn sàng — bấm Gửi để HuGo AI phân tích.</p><button type="button" onClick={()=>setPhoto(null)} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200"><X className="h-4 w-4"/></button></div>}
 <form onSubmit={e => { e.preventDefault(); if (photo) void sendWithPhoto(); else void send(); }} className="border-t border-slate-200 bg-white p-3 sm:p-4"><input ref={photoPickerRef} type="file" accept="image/*" className="hidden" onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void shrinkImage(f).then(setPhoto,()=>setError('Không đọc được ảnh này. Bạn thử chọn ảnh khác nhé.'));}}/><label htmlFor="core-message" className="sr-only">{customer?'Tin nhắn của bạn':'Yêu cầu Core'}</label><div className="flex items-end gap-2"><textarea id="core-message" rows={2} maxLength={2000} value={draft} onChange={e => setDraft(e.target.value)} onKeyDown={e=>{if(customer&&e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();if(photo)void sendWithPhoto();else void send();}}} className="min-w-0 flex-1 resize-none rounded-xl border border-slate-300 p-3 text-base focus:border-orange-500 focus:outline-none" placeholder={voice.listening?'Đang nghe giọng nói của bạn…':'Hỏi HuGo AI về địa điểm, món ngon, khách sạn hoặc tạo lịch trình…'}/><button type="button" disabled={busy} onClick={()=>photoPickerRef.current?.click()} title="Chụp hoặc chọn ảnh để hỏi" aria-label="Chụp hoặc chọn ảnh để hỏi" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-slate-300 text-orange-600 hover:border-orange-500 hover:bg-orange-50 disabled:opacity-40"><Camera className="h-5 w-5"/></button>{voice.supported&&<button type="button" disabled={busy} onClick={()=>{if(voice.listening)voice.stop();else voice.listen();}} title={voice.listening?'Dừng nghe':'Hỏi bằng giọng nói'} aria-label={voice.listening?'Dừng nghe':'Hỏi bằng giọng nói'} className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl disabled:opacity-40 ${voice.listening?'bg-rose-600 text-white':'border border-slate-300 text-orange-600 hover:border-orange-500 hover:bg-orange-50'}`}>{voice.listening?<Square className="h-4 w-4"/>:<Mic className="h-5 w-5"/>}</button>}<button aria-describedby={customer&&!agreed?'chat-consent-help':undefined} disabled={busy || (!photo && (!agreed || !notice || !draft.trim() || blocked || expired))} className="inline-flex h-12 shrink-0 items-center gap-1.5 rounded-xl bg-orange-600 px-4 font-semibold text-white hover:bg-orange-700 disabled:opacity-50"><Send className="h-4 w-4"/><span>{busy ? 'Đang gửi…' : 'Gửi'}</span></button></div>{customer&&!agreed&&<p id="chat-consent-help" className="mt-2 text-xs text-slate-600">Chọn quyền nhớ phiên ở phía trên để gửi tin nhắn.</p>}{error&&<p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}</form>
 </div></section>;
}
