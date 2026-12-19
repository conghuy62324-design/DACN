import React, {useEffect,useState} from 'react';
import {AdminTeamService,OPERATIVE_ADMIN_PERMISSIONS,DEFERRED_ADMIN_PERMISSIONS,type AdminPermission,type AdminMember,type AdminInvitation} from '../../services/adminTeamService';

const names:Record<AdminPermission,string>={
  MANAGE_CUSTOMERS:'Quản lý khách hàng',MANAGE_PARTNERS:'Quản lý đối tác',
  MANAGE_HOTELS:'Quản lý ưu đãi khách sạn',APPROVE_HOTELS:'Duyệt khách sạn',
  MANAGE_BOOKINGS:'Quản lý đặt phòng',MANAGE_REVIEWS:'Quản lý đánh giá',
  MANAGE_TRAVEL_KNOWLEDGE:'Quản lý kiến thức du lịch AI',
  MANAGE_WEBSITE_CONTENT:'Quản lý nội dung website (CMS, địa điểm, tour, bài viết)',VIEW_ANALYTICS:'Xem phân tích',VIEW_AUDIT_LOGS:'Xem nhật ký toàn hệ thống',
};
const deferredReason:Record<typeof DEFERRED_ADMIN_PERMISSIONS[number],string>={
  MANAGE_TRAVEL_KNOWLEDGE:'Tạm hoãn — giữ chốt xuất bản độc lập chỉ dành cho SUPER_ADMIN',
  VIEW_AUDIT_LOGS:'Tạm hoãn — nhật ký quản trị toàn cục chỉ dành cho Chủ sở hữu',
};
const operativeSet=new Set<string>(OPERATIVE_ADMIN_PERMISSIONS);
const message=(error:unknown)=>error instanceof Error?error.message:'Không thực hiện được. Vui lòng thử lại.';
export const AdminTeamPage:React.FC=()=>{
  const [members,setMembers]=useState<AdminMember[]>([]),[invitations,setInvitations]=useState<AdminInvitation[]>([]);
  const [audit,setAudit]=useState<Array<{action:string;createdAt:string;entityType:string;entityId:string}>>([]);
  const [email,setEmail]=useState(''),[selected,setSelected]=useState<AdminPermission[]>([]);
  const [editing,setEditing]=useState<string|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const load=async()=>{const [team,logs]=await Promise.all([AdminTeamService.list(),AdminTeamService.audit()]);
    setMembers(team.members);setInvitations(team.invitations);setAudit(logs);};
  useEffect(()=>{void load().catch(e=>setError(message(e)));},[]);
  const act=async(fn:()=>Promise<unknown>)=>{setBusy(true);setError('');try{await fn();await load();setEditing(null);}catch(e){setError(message(e));}finally{setBusy(false);}};
  const toggle=(p:AdminPermission)=>{if(!operativeSet.has(p))return;setSelected(v=>v.includes(p)?v.filter(x=>x!==p):[...v,p]);};
  return <main className="hg-p-admin mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
    <header><h1 className="text-2xl font-semibold">Quản trị viên</h1><p className="text-sm text-slate-600">Chỉ chủ sở hữu cấp hoặc thu hồi quyền đang hoạt động. Sau khi đổi quyền, thành viên cần đăng nhập lại.</p></header>
    {error&&<p role="alert" className="rounded border border-red-400 bg-red-50 p-3">{error}</p>}
    <section className="rounded border bg-white p-4"><h2 className="text-lg font-semibold">Thêm quản trị viên</h2>
      <form className="mt-3 space-y-3" onSubmit={e=>{e.preventDefault();void act(async()=>{await AdminTeamService.invite(email,selected.filter(p=>operativeSet.has(p)));setEmail('');setSelected([]);});}}>
        <label className="block">Email thành viên<input type="email" required value={email} onChange={e=>setEmail(e.target.value)} className="mt-1 w-full rounded border p-2" /></label>
        <fieldset><legend className="font-medium">Quyền được cấp (đang hoạt động)</legend><div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{OPERATIVE_ADMIN_PERMISSIONS.map(p=><label key={p} className="flex items-center gap-2"><input type="checkbox" checked={selected.includes(p)} onChange={()=>toggle(p)}/>{names[p]}</label>)}</div></fieldset>
        <div className="rounded border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600"><p className="font-medium text-slate-700">Quyền tạm hoãn (chưa mở cho ADMIN ủy quyền):</p><ul className="mt-1 space-y-1">{DEFERRED_ADMIN_PERMISSIONS.map(p=><li key={p}><label className="inline-flex items-center gap-2 opacity-70"><input type="checkbox" disabled checked={false} readOnly/><span>{names[p]} — {deferredReason[p]}</span></label></li>)}</ul></div>
        <button disabled={busy||selected.length===0} className="rounded bg-slate-900 px-4 py-2 text-white disabled:opacity-50">Gửi lời mời</button>
      </form>
    </section>
    <section className="rounded border bg-white p-4"><h2 className="text-lg font-semibold">Thành viên</h2><div className="mt-3 space-y-3">{members.map(m=><article key={m.id} className="rounded border p-3">
      <div className="flex flex-wrap justify-between gap-2"><div><strong>{m.fullName}</strong> {m.isOwner&&<span className="rounded bg-amber-100 px-2 py-1 text-xs">Chủ sở hữu</span>}<p className="break-all text-sm">{m.email}</p><p className="text-xs">{m.role} · {m.status} · {new Date(m.createdAt).toLocaleDateString('vi-VN')}</p></div>
      {!m.isOwner&&m.role==='ADMIN'&&<div className="flex gap-2"><button disabled={busy} className="underline" onClick={()=>{setEditing(m.id);setSelected(m.permissions.filter(p=>operativeSet.has(p)));}}>Phân quyền</button><button disabled={busy} className="text-red-700 underline" onClick={()=>{if(window.confirm(`Thu hồi quyền ADMIN của ${m.email}?`))void act(()=>AdminTeamService.revokeAdmin(m.id));}}>Thu hồi ADMIN</button></div>}</div>
      <p className="mt-2 text-sm">{m.permissions.filter(p=>operativeSet.has(p)).map(p=>names[p]).join(', ')||'Không có quyền được cấp'}</p>
      {editing===m.id&&<div className="mt-3 rounded bg-slate-50 p-3"><div className="grid gap-2 sm:grid-cols-2">{OPERATIVE_ADMIN_PERMISSIONS.map(p=><label key={p} className="flex gap-2"><input type="checkbox" checked={selected.includes(p)} onChange={()=>toggle(p)}/>{names[p]}</label>)}</div><button disabled={busy||selected.length===0} className="mt-3 rounded bg-slate-900 px-3 py-2 text-white" onClick={()=>{if(window.confirm(`Lưu quyền mới cho ${m.email}?`))void act(()=>AdminTeamService.updatePermissions(m.id,selected.filter(p=>operativeSet.has(p))));}}>Lưu quyền</button></div>}
    </article>)}</div></section>
    <section className="rounded border bg-white p-4"><h2 className="text-lg font-semibold">Lời mời</h2><div className="mt-3 space-y-2">{invitations.map(i=><article key={i.id} className="flex flex-wrap justify-between gap-3 rounded border p-3"><div><p className="break-all font-medium">{i.email}</p><p className="text-sm">{i.acceptedAt?'Đã nhận':i.revokedAt?'Đã hủy':new Date(i.expiresAt)<new Date()?'Hết hạn':'Đang chờ'} · {new Date(i.createdAt).toLocaleDateString('vi-VN')}</p></div>{!i.acceptedAt&&!i.revokedAt&&<div className="flex gap-3"><button disabled={busy} className="underline" onClick={()=>{if(window.confirm(`Gửi lại lời mời tới ${i.email}?`))void act(()=>AdminTeamService.resend(i.id));}}>Gửi lại</button><button disabled={busy} className="text-red-700 underline" onClick={()=>{if(window.confirm(`Hủy lời mời tới ${i.email}?`))void act(()=>AdminTeamService.revokeInvite(i.id));}}>Hủy</button></div>}</article>)}</div></section>
    <section className="rounded border bg-white p-4"><h2 className="text-lg font-semibold">Nhật ký hoạt động</h2><ul className="mt-3 space-y-2 text-sm">{audit.map((item,i)=><li key={`${item.entityId}-${i}`} className="border-b pb-2">{new Date(item.createdAt).toLocaleString('vi-VN')} · {item.action} · {item.entityType}</li>)}</ul></section>
  </main>;
};
