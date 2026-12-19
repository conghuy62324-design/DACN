import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { QueryTypes, Transaction } from 'sequelize';
import { sequelize } from '../config/database.js';
import { MUTABLE_VPS_IDENTITY, mutableVpsManifest } from '../config/mutableVpsIdentity.js';
import { AuthUser } from '../types/auth.js';
import { HttpError } from '../utils/httpError.js';
import { audit } from '../web/common.js';
import { sendAdminInvitation } from './adminTeamMail.js';

export const ADMIN_PERMISSIONS = [
  'MANAGE_CUSTOMERS','MANAGE_PARTNERS','MANAGE_HOTELS','APPROVE_HOTELS','MANAGE_BOOKINGS',
  'MANAGE_REVIEWS','MANAGE_TRAVEL_KNOWLEDGE','MANAGE_WEBSITE_CONTENT','VIEW_ANALYTICS','VIEW_AUDIT_LOGS',
] as const;
export const OPERATIVE_ADMIN_PERMISSIONS = [
  'MANAGE_CUSTOMERS','MANAGE_PARTNERS','MANAGE_HOTELS','APPROVE_HOTELS','MANAGE_BOOKINGS',
  'MANAGE_REVIEWS','MANAGE_WEBSITE_CONTENT','VIEW_ANALYTICS',
] as const;
export const DEFERRED_ADMIN_PERMISSIONS = [
  'MANAGE_TRAVEL_KNOWLEDGE','VIEW_AUDIT_LOGS',
] as const;
export type AdminPermission = typeof ADMIN_PERMISSIONS[number];
export type OperativeAdminPermission = typeof OPERATIVE_ADMIN_PERMISSIONS[number];
const isOperativePermission = (v: unknown): v is OperativeAdminPermission =>
  typeof v === 'string' && (OPERATIVE_ADMIN_PERMISSIONS as readonly string[]).includes(v);
const q = (s:string,b:unknown[]=[],t?:Transaction) => sequelize.query(s,{bind:b,transaction:t,type:QueryTypes.SELECT}) as Promise<any[]>;
const denied = () => new HttpError(403,'Chỉ chủ sở hữu đã xác minh được quản lý nhóm quản trị.','OWNER_ONLY');
const invalid = () => new HttpError(400,'Dữ liệu quản trị không hợp lệ.','ADMIN_TEAM_INPUT_INVALID');
const deferredPerm = () => new HttpError(400,'Quyền đang tạm hoãn, chưa hỗ trợ cấp cho quản trị viên được ủy quyền.','ADMIN_PERMISSION_DEFERRED');
const normalizeEmail = (v:unknown) => {
  if (typeof v !== 'string' || v.length > 255 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(v)) throw invalid();
  return v.trim().toLowerCase();
};
const permissions = (v:unknown): OperativeAdminPermission[] => {
  if (!Array.isArray(v) || v.length < 1 || v.length > ADMIN_PERMISSIONS.length ||
      new Set(v).size !== v.length || v.some(x=>!ADMIN_PERMISSIONS.includes(x))) throw invalid();
  if (v.some(x=>!isOperativePermission(x))) throw deferredPerm();
  return [...(v as OperativeAdminPermission[])].sort();
};
const hmacKey = () => {
  const raw=process.env.ADMIN_INVITE_HMAC_KEY_HEX;
  if (!raw || !/^[a-f0-9]{64}$/i.test(raw)) throw Error('ADMIN_INVITE_KEY_UNCONFIGURED');
  return Buffer.from(raw,'hex');
};
const digest = (token:string) => createHmac('sha256',hmacKey()).update('admin-invite\0').update(token).digest();
const uuid = (v:unknown):v is string => typeof v==='string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(v);

async function teamTransaction<T>(work:(t:Transaction)=>Promise<T>):Promise<T> {
  assertAdminTeamEnabled();
  return sequelize.transaction(async t=>{
    const rows=await q(`SELECT current_database() db,session_user login_role,
      shobj_description(d.oid,'pg_database') sentinel,r.rolinherit,
      pg_has_role(session_user,'vps_demo_team','MEMBER') team_member,
      current_setting('transaction_read_only') ro
      FROM pg_database d JOIN pg_roles r ON r.rolname=session_user WHERE d.datname=current_database()`,[],t);
    const row=rows[0];
    if (row?.db!==MUTABLE_VPS_IDENTITY.database || row.login_role!==MUTABLE_VPS_IDENTITY.appRole ||
        row.sentinel!==MUTABLE_VPS_IDENTITY.sentinel || row.rolinherit!==false ||
        row.team_member!==true || row.ro!=='off') throw Error('ADMIN_TEAM_IDENTITY_REJECTED');
    await sequelize.query('SET LOCAL ROLE vps_demo_team',{transaction:t});
    const effective=await q('SELECT current_user role',[],t);
    if (effective[0]?.role!==MUTABLE_VPS_IDENTITY.teamRole) throw Error('ADMIN_TEAM_ROLE_REJECTED');
    return work(t);
  });
}

export function assertAdminTeamEnabled(): void {
  if (process.env.ADMIN_TEAM_ENABLED !== 'true' ||
      process.env.TRAVELGO_DEPLOYMENT_MODE !== MUTABLE_VPS_IDENTITY.mode ||
      process.env.AUTH_EMAIL_OTP_ENABLED !== 'true' || process.env.WEB_ACCOUNT_SECURITY_ENABLED !== 'true')
    throw new HttpError(404,'Quản lý nhóm quản trị chưa được bật.','ADMIN_TEAM_DISABLED');
  mutableVpsManifest(process.env);
  hmacKey();
}

export async function isPrincipalOwner(actor:AuthUser):Promise<boolean> {
  assertAdminTeamEnabled();
  if (!actor.roles.includes('SUPER_ADMIN')) return false;
  const rows=await q(`SELECT o.user_id FROM platform_owner o JOIN users u ON u.id=o.user_id
    LEFT JOIN web_account_security s ON s.user_id=u.id
    WHERE o.singleton=true AND u.id=$1 AND lower(u.email)=lower($2) AND u.email_verified_at IS NOT NULL
      AND COALESCE(s.status,'ACTIVE')='ACTIVE'
      AND EXISTS(SELECT 1 FROM user_roles r WHERE r.user_id=u.id AND r.role='SUPER_ADMIN')`,
    [actor.id,process.env.TRAVELGO_OWNER_EMAIL ?? '']);
  return rows.length===1;
}

export async function myAdminPermissions(actor:AuthUser):Promise<AdminPermission[]> {
  if (actor.roles.includes('SUPER_ADMIN')) return [...ADMIN_PERMISSIONS];
  assertAdminTeamEnabled();
  if (!actor.roles.includes('ADMIN')) throw denied();
  const rows=await q(`SELECT p.permission FROM admin_permissions p
    JOIN web_account_security s ON s.user_id=p.user_id AND s.status='ACTIVE'
    WHERE p.user_id=$1 ORDER BY p.permission`,[actor.id]);
  return rows.map(r=>r.permission).filter((p:AdminPermission)=>isOperativePermission(p));
}

export async function assertPrincipalOwner(actor:AuthUser): Promise<void> {
  if (actor.otpVerified !== true || !Number.isSafeInteger(actor.authTime) ||
      Date.now()/1000 - actor.authTime! > 300 || Date.now()/1000 < actor.authTime! ||
      !await isPrincipalOwner(actor)) throw denied();
}

export async function listAdminTeam() {
  assertAdminTeamEnabled();
  const members=await q(`SELECT u.id,u.email,u.full_name "fullName",u.created_at "createdAt",r.role,
    COALESCE(s.status,'ACTIVE') status,o.user_id IS NOT NULL "isOwner",
    COALESCE((SELECT jsonb_agg(p.permission ORDER BY p.permission) FROM admin_permissions p WHERE p.user_id=u.id),'[]'::jsonb) permissions
    FROM users u JOIN user_roles r ON r.user_id=u.id AND r.role IN ('ADMIN','SUPER_ADMIN')
    LEFT JOIN platform_owner o ON o.user_id=u.id LEFT JOIN web_account_security s ON s.user_id=u.id
    ORDER BY "isOwner" DESC,u.created_at DESC LIMIT 100`);
  const invitations=await q(`SELECT id,email,permissions,created_at "createdAt",expires_at "expiresAt",
    accepted_at "acceptedAt",revoked_at "revokedAt" FROM admin_invitations ORDER BY created_at DESC LIMIT 100`);
  return {members,invitations};
}

export async function listAdminTeamAudit() {
  assertAdminTeamEnabled();
  return q(`SELECT action,entity_type "entityType",entity_id "entityId",created_at "createdAt",
    previous_data "previousData",new_data "newData" FROM audit_logs
    WHERE action IN ('WEB_ADMIN_INVITED','WEB_ADMIN_INVITE_MAIL_FAILED','WEB_ADMIN_INVITE_ACCEPTED',
      'WEB_ADMIN_PERMISSIONS_CHANGED','WEB_ADMIN_REVOKED','WEB_ADMIN_INVITE_REVOKED','OWNER_BOOTSTRAP')
    ORDER BY created_at DESC LIMIT 100`);
}

export async function inviteAdmin(actor:AuthUser,address:unknown,requested:unknown) {
  await assertPrincipalOwner(actor);
  const email=normalizeEmail(address), perms=permissions(requested), id=randomUUID();
  if (email===process.env.TRAVELGO_OWNER_EMAIL?.trim().toLowerCase()) throw invalid();
  const token=randomBytes(32).toString('base64url');
  await teamTransaction(async t=>{
    await q("SELECT pg_advisory_xact_lock(hashtext('travelgo_admin_team'))",[],t);
    const existing=await q('SELECT id FROM admin_invitations WHERE email=$1 AND accepted_at IS NULL AND revoked_at IS NULL FOR UPDATE',[email],t);
    if (existing.length) throw new HttpError(409,'Đã có lời mời đang chờ.','ADMIN_INVITE_PENDING');
    const privileged=await q(`SELECT 1 FROM users u JOIN user_roles r ON r.user_id=u.id AND r.role='SUPER_ADMIN'
      WHERE lower(u.email)=$1`,[email],t);
    if (privileged.length) throw denied();
    const sent=await q("SELECT count(*)::int n FROM admin_invitations WHERE email=$1 AND created_at>now()-interval '24 hours'",[email],t);
    if (sent[0].n>=5) throw new HttpError(429,'Đã gửi quá nhiều lời mời.','ADMIN_INVITE_RATE_LIMIT');
    await q(`INSERT INTO admin_invitations(id,email,permissions,token_hmac,invited_by,expires_at)
      VALUES($1,$2,$3,$4,$5,now()+interval '24 hours')`,[id,email,perms,digest(token),actor.id],t);
    await audit(actor.id,'ADMIN_INVITED','AdminInvitation',id,'Owner invitation',null,{email,permissions:perms},t);
  });
  try { await sendAdminInvitation(email,token); }
  catch {
    await teamTransaction(async t=>{
      await q('UPDATE admin_invitations SET revoked_at=now() WHERE id=$1 AND accepted_at IS NULL',[id],t);
      await audit(actor.id,'ADMIN_INVITE_MAIL_FAILED','AdminInvitation',id,'Delivery failed',null,{revoked:true},t);
    });
    throw new HttpError(503,'Chưa gửi được lời mời.','ADMIN_INVITE_MAIL_UNAVAILABLE');
  }
  return {id,email,permissions:perms,status:'PENDING'};
}

export async function acceptAdminInvitation(actor:AuthUser,token:unknown) {
  assertAdminTeamEnabled();
  if (actor.otpVerified !== true || typeof token!=='string' || !/^[A-Za-z0-9_-]{40,60}$/.test(token)) throw invalid();
  const mac=digest(token);
  return teamTransaction(async t=>{
    await q("SELECT pg_advisory_xact_lock(hashtext('travelgo_admin_team'))",[],t);
    const rows=await q(`SELECT id,email,permissions,token_hmac,invited_by,accepted_at,revoked_at,expires_at
      FROM admin_invitations WHERE token_hmac=$1 FOR UPDATE`,[mac],t);
    const invitation=rows[0];
    if (!invitation || !timingSafeEqual(Buffer.from(invitation.token_hmac),mac) || invitation.accepted_at ||
        invitation.revoked_at || new Date(invitation.expires_at).getTime()<=Date.now()) throw invalid();
    const users=await q(`SELECT u.id,u.email,u.email_verified_at,COALESCE(s.status,'ACTIVE') status
      FROM users u LEFT JOIN web_account_security s ON s.user_id=u.id WHERE u.id=$1 FOR UPDATE OF u`,[actor.id],t);
    const user=users[0];
    if (!user || user.email.toLowerCase()!==invitation.email || user.email_verified_at===null ||
        user.status!=='ACTIVE' || actor.email.toLowerCase()!==invitation.email ||
        actor.roles.includes('SUPER_ADMIN')) throw denied();
    await q("INSERT INTO user_roles(id,user_id,role,granted_by) VALUES($1,$2,'ADMIN',$3) ON CONFLICT(user_id,role) DO NOTHING",
      [randomUUID(),actor.id,invitation.invited_by],t);
    for(const permission of invitation.permissions) {
      if (!isOperativePermission(permission)) throw deferredPerm();
      await q('INSERT INTO admin_permissions(user_id,permission,granted_by) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',
        [actor.id,permission,invitation.invited_by],t);
    }
    await q('UPDATE admin_invitations SET accepted_at=now(),accepted_by=$2 WHERE id=$1',[invitation.id,actor.id],t);
    await q(`INSERT INTO web_account_security(user_id,token_version) VALUES($1,1)
      ON CONFLICT(user_id) DO UPDATE SET token_version=web_account_security.token_version+1,updated_at=now()`,[actor.id],t);
    await q("UPDATE auth_otp_challenges SET revoked_at=now() WHERE user_id=$1 AND consumed_at IS NULL AND revoked_at IS NULL",[actor.id],t);
    await audit(actor.id,'ADMIN_INVITE_ACCEPTED','AdminInvitation',invitation.id,'Email and OTP verified',null,
      {email:invitation.email,permissions:invitation.permissions},t);
    return {accepted:true,reauthRequired:true};
  });
}

export async function changeAdminPermissions(actor:AuthUser,target:unknown,requested:unknown) {
  await assertPrincipalOwner(actor);
  if (!uuid(target) || target===actor.id) throw denied();
  const perms=permissions(requested);
  await teamTransaction(async t=>{
    await q("SELECT pg_advisory_xact_lock(hashtext('travelgo_admin_team'))",[],t);
    const owner=await q('SELECT user_id FROM platform_owner WHERE singleton=true',[ ],t);
    if (owner[0]?.user_id===target) throw denied();
    // The transaction advisory lock serializes every Team membership mutation.
    // FOR UPDATE also requires user_roles UPDATE privilege, which Team intentionally lacks.
    const rows=await q("SELECT role FROM user_roles WHERE user_id=$1 AND role IN ('ADMIN','SUPER_ADMIN')",[target],t);
    if (!rows.some(r=>r.role==='ADMIN') || rows.some(r=>r.role==='SUPER_ADMIN')) throw denied();
    const before=(await q('SELECT permission FROM admin_permissions WHERE user_id=$1 ORDER BY permission',[target],t)).map(x=>x.permission);
    await q('DELETE FROM admin_permissions WHERE user_id=$1',[target],t);
    for(const permission of perms) await q('INSERT INTO admin_permissions(user_id,permission,granted_by) VALUES($1,$2,$3)',[target,permission,actor.id],t);
    await q('UPDATE web_account_security SET token_version=token_version+1,updated_at=now() WHERE user_id=$1',[target],t);
    await q("UPDATE auth_otp_challenges SET revoked_at=now() WHERE user_id=$1 AND consumed_at IS NULL AND revoked_at IS NULL",[target],t);
    await audit(actor.id,'ADMIN_PERMISSIONS_CHANGED','WebUser',target,'Owner authorization',{permissions:before},{permissions:perms},t);
  });
  return {updated:true,reauthRequired:true};
}

export async function revokeAdmin(actor:AuthUser,target:unknown) {
  await assertPrincipalOwner(actor);
  if (!uuid(target) || target===actor.id) throw denied();
  await teamTransaction(async t=>{
    await q("SELECT pg_advisory_xact_lock(hashtext('travelgo_admin_team'))",[],t);
    const owner=await q('SELECT user_id FROM platform_owner WHERE singleton=true',[],t);
    if (owner[0]?.user_id===target) throw denied();
    const roles=await q('SELECT role FROM user_roles WHERE user_id=$1',[target],t);
    if (!roles.some(r=>r.role==='ADMIN') || roles.some(r=>r.role==='SUPER_ADMIN')) throw denied();
    await q("DELETE FROM user_roles WHERE user_id=$1 AND role='ADMIN'",[target],t);
    await q('DELETE FROM admin_permissions WHERE user_id=$1',[target],t);
    await q('UPDATE web_account_security SET token_version=token_version+1,updated_at=now() WHERE user_id=$1',[target],t);
    await q("UPDATE auth_otp_challenges SET revoked_at=now() WHERE user_id=$1 AND consumed_at IS NULL AND revoked_at IS NULL",[target],t);
    await audit(actor.id,'ADMIN_REVOKED','WebUser',target,'Owner authorization',null,{adminRemoved:true},t);
  });
  return {revoked:true,reauthRequired:true};
}

export async function revokeInvitation(actor:AuthUser,id:unknown) {
  await assertPrincipalOwner(actor);
  if (!uuid(id)) throw invalid();
  await teamTransaction(async t=>{
    const rows=await q('SELECT id FROM admin_invitations WHERE id=$1 AND accepted_at IS NULL AND revoked_at IS NULL FOR UPDATE',[id],t);
    if (!rows.length) throw invalid();
    await q('UPDATE admin_invitations SET revoked_at=now() WHERE id=$1',[id],t);
    await audit(actor.id,'ADMIN_INVITE_REVOKED','AdminInvitation',id,'Owner authorization',null,{revoked:true},t);
  });
  return {revoked:true};
}

export async function resendInvitation(actor:AuthUser,id:unknown) {
  await assertPrincipalOwner(actor);
  if (!uuid(id)) throw invalid();
  const rows=await q('SELECT email,permissions,accepted_at,revoked_at FROM admin_invitations WHERE id=$1',[id]);
  const row=rows[0];
  if (!row || row.accepted_at || row.revoked_at) throw invalid();
  await revokeInvitation(actor,id);
  return inviteAdmin(actor,row.email,row.permissions);
}
