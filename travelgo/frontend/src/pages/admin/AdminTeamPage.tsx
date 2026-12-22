import React, {useEffect,useState} from 'react';
import {KeyRound,Mail,RotateCcw,Save,Send,ShieldOff,X} from 'lucide-react';
import {AdminTeamService,OPERATIVE_ADMIN_PERMISSIONS,DEFERRED_ADMIN_PERMISSIONS,type AdminPermission,type AdminMember,type AdminInvitation} from '../../services/adminTeamService';
import {Alert,BoButton,EmptyState,PageHeader,StatusPill,useBackofficeBreadcrumbs,type StatusTone} from '../../components/backoffice';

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
const inviteState=(i:AdminInvitation):{label:string;tone:StatusTone}=>i.acceptedAt?{label:'Đã nhận',tone:'success'}:i.revokedAt?{label:'Đã hủy',tone:'neutral'}:new Date(i.expiresAt)<new Date()?{label:'Hết hạn',tone:'warning'}:{label:'Đang chờ',tone:'info'};

/** Ô chọn quyền dùng chung cho form mời và form phân quyền. */
const PermissionChecks:React.FC<{selected:AdminPermission[];onToggle:(p:AdminPermission)=>void;legend:string}>=({selected,onToggle,legend})=>(
  <fieldset className="hgbo-checks">
    <legend className="hgbo-field__label">{legend}</legend>
    <div className="hgbo-checks__grid hgbo-checks__grid--3 hgbo-checks__grid--1">
      {OPERATIVE_ADMIN_PERMISSIONS.map(p=><label key={p} className="hgbo-check"><input type="checkbox" checked={selected.includes(p)} onChange={()=>onToggle(p)}/>{names[p]}</label>)}
    </div>
  </fieldset>
);

export const AdminTeamPage:React.FC=()=>{
  const [members,setMembers]=useState<AdminMember[]>([]),[invitations,setInvitations]=useState<AdminInvitation[]>([]);
  const [audit,setAudit]=useState<Array<{action:string;createdAt:string;entityType:string;entityId:string}>>([]);
  const [email,setEmail]=useState(''),[selected,setSelected]=useState<AdminPermission[]>([]);
  const [editing,setEditing]=useState<string|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const load=async()=>{const [team,logs]=await Promise.all([AdminTeamService.list(),AdminTeamService.audit()]);
    setMembers(team.members);setInvitations(team.invitations);setAudit(logs);};
  useEffect(()=>{void load().catch(e=>setError(message(e)));},[]);
  const act=async(fn:()=>Promise<unknown>)=>{setBusy(true);setError('');try{await fn();await load();setEditing(null);}catch(e){setError(message(e));}finally{setBusy(false);}};
  useBackofficeBreadcrumbs([{label:'Hệ thống'},{label:'Quản trị viên'}]);
  const toggle=(p:AdminPermission)=>{if(!operativeSet.has(p))return;setSelected(v=>v.includes(p)?v.filter(x=>x!==p):[...v,p]);};
  return <div className="hgbo-stack">
    <PageHeader title="Quản trị viên" subtitle="Chỉ chủ sở hữu cấp hoặc thu hồi quyền đang hoạt động. Sau khi đổi quyền, thành viên cần đăng nhập lại."/>
    {error&&<Alert tone="danger" role="alert">{error}</Alert>}

    <section className="hgbo-card hgbo-stack hgbo-stack--sm" aria-labelledby="team-invite">
      <h2 id="team-invite" className="hgbo-section-title">Thêm quản trị viên</h2>
      <form className="hgbo-stack hgbo-stack--sm" onSubmit={e=>{e.preventDefault();void act(async()=>{await AdminTeamService.invite(email,selected.filter(p=>operativeSet.has(p)));setEmail('');setSelected([]);});}}>
        <label className="hgbo-field"><span className="hgbo-field__label">Email thành viên</span><input type="email" required value={email} onChange={e=>setEmail(e.target.value)} className="hgbo-input" placeholder="ten@hugotravel.vn"/></label>
        <PermissionChecks legend="Quyền được cấp (đang hoạt động)" selected={selected} onToggle={toggle}/>
        <Alert tone="info">
          <b>Quyền tạm hoãn (chưa mở cho ADMIN ủy quyền):</b>
          <ul className="hgbo-small" style={{margin:'4px 0 0',paddingLeft:18}}>{DEFERRED_ADMIN_PERMISSIONS.map(p=><li key={p}>{names[p]} — {deferredReason[p]}</li>)}</ul>
        </Alert>
        <div className="hg-ui-actions">
          <BoButton type="submit" variant="primary" icon={Send} loading={busy} disabled={selected.length===0}>Gửi lời mời</BoButton>
        </div>
      </form>
    </section>

    <section className="hgbo-card hgbo-stack hgbo-stack--sm" aria-labelledby="team-members">
      <h2 id="team-members" className="hgbo-section-title">Thành viên</h2>
      {members.length===0&&<EmptyState plain title="Chưa có thành viên" description="Thành viên được mời và đã nhận lời mời sẽ hiện ở đây."/>}
      {members.map(m=><article key={m.id} className="hgbo-card" style={{padding:16}}>
        <div className="hgbo-section-head" style={{marginBottom:8}}>
          <div style={{minWidth:0}}>
            <strong>{m.fullName}</strong> {m.isOwner&&<StatusPill status="OWNER" label="Chủ sở hữu" tone="warning" size="sm"/>}
            <p className="hgbo-small hgbo-muted" style={{margin:'2px 0 0',overflowWrap:'anywhere'}}>{m.email} · {m.role} · {m.status} · {new Date(m.createdAt).toLocaleDateString('vi-VN')}</p>
          </div>
          {!m.isOwner&&m.role==='ADMIN'&&<div className="hg-ui-actions">
            <BoButton size="sm" variant="secondary" icon={KeyRound} disabled={busy} onClick={()=>{setEditing(m.id);setSelected(m.permissions.filter(p=>operativeSet.has(p)));}}>Phân quyền</BoButton>
            <BoButton size="sm" variant="danger" icon={ShieldOff} disabled={busy} onClick={()=>{if(window.confirm(`Thu hồi quyền ADMIN của ${m.email}?`))void act(()=>AdminTeamService.revokeAdmin(m.id));}}>Thu hồi ADMIN</BoButton>
          </div>}
        </div>
        <p className="hgbo-small" style={{margin:0}}>{m.permissions.filter(p=>operativeSet.has(p)).map(p=>names[p]).join(', ')||'Không có quyền được cấp'}</p>
        {editing===m.id&&<div className="hgbo-stack hgbo-stack--sm" style={{marginTop:12,padding:12,borderRadius:'var(--hg-radius-md)',background:'var(--hg-surface-muted)'}}>
          <PermissionChecks legend={`Quyền của ${m.email}`} selected={selected} onToggle={toggle}/>
          <div className="hg-ui-actions">
            <BoButton size="sm" variant="secondary" icon={X} disabled={busy} onClick={()=>setEditing(null)}>Hủy</BoButton>
            <BoButton size="sm" variant="primary" icon={Save} loading={busy} disabled={selected.length===0} onClick={()=>{if(window.confirm(`Lưu quyền mới cho ${m.email}?`))void act(()=>AdminTeamService.updatePermissions(m.id,selected.filter(p=>operativeSet.has(p))));}}>Lưu quyền</BoButton>
          </div>
        </div>}
      </article>)}
    </section>

    <section className="hgbo-card hgbo-stack hgbo-stack--sm" aria-labelledby="team-invites">
      <h2 id="team-invites" className="hgbo-section-title">Lời mời</h2>
      {invitations.length===0&&<EmptyState plain icon={Mail} title="Chưa có lời mời" description="Lời mời đã gửi sẽ hiện ở đây cùng trạng thái."/>}
      {invitations.map(i=>{const s=inviteState(i);return <article key={i.id} className="hgbo-section-head" style={{margin:0,paddingBottom:8,borderBottom:'1px solid var(--hg-border)'}}>
        <div style={{minWidth:0}}><p style={{margin:0,fontWeight:600,overflowWrap:'anywhere'}}>{i.email}</p><p className="hgbo-small hgbo-muted" style={{margin:'2px 0 0'}}><StatusPill status={s.label} label={s.label} tone={s.tone} size="sm"/> · {new Date(i.createdAt).toLocaleDateString('vi-VN')}</p></div>
        {!i.acceptedAt&&!i.revokedAt&&<div className="hg-ui-actions">
          <BoButton size="sm" variant="ghost-danger" icon={X} disabled={busy} onClick={()=>{if(window.confirm(`Hủy lời mời tới ${i.email}?`))void act(()=>AdminTeamService.revokeInvite(i.id));}}>Hủy</BoButton>
          <BoButton size="sm" variant="secondary" icon={RotateCcw} disabled={busy} onClick={()=>{if(window.confirm(`Gửi lại lời mời tới ${i.email}?`))void act(()=>AdminTeamService.resend(i.id));}}>Gửi lại</BoButton>
        </div>}
      </article>;})}
    </section>

    <section className="hgbo-card hgbo-stack hgbo-stack--sm" aria-labelledby="team-audit">
      <h2 id="team-audit" className="hgbo-section-title">Nhật ký hoạt động</h2>
      {audit.length===0?<p className="hgbo-muted hgbo-small" style={{margin:0}}>Chưa có hoạt động.</p>:<ul className="hgbo-small" style={{margin:0,padding:0,listStyle:'none'}}>{audit.map((item,idx)=><li key={`${item.entityId}-${idx}`} style={{padding:'8px 0',borderBottom:'1px solid var(--hg-border)'}}>{new Date(item.createdAt).toLocaleString('vi-VN')} · {item.action} · {item.entityType}</li>)}</ul>}
    </section>
  </div>;
};
