import { api } from './api';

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
export type AdminMember = {id:string;email:string;fullName:string;role:'ADMIN'|'SUPER_ADMIN';status:string;isOwner:boolean;permissions:AdminPermission[];createdAt:string};
export type AdminInvitation = {id:string;email:string;permissions:AdminPermission[];createdAt:string;expiresAt:string;acceptedAt?:string|null;revokedAt?:string|null};
const data = <T>(response:any):T => response.data as T;
export const AdminTeamService = {
  ownerStatus: async()=>data<{isOwner:boolean}>(await api.get('/admin-team/owner-status')),
  myPermissions: async()=>data<AdminPermission[]>(await api.get('/admin-team/my-permissions')),
  list: async()=>data<{members:AdminMember[];invitations:AdminInvitation[]}>(await api.get('/admin-team')),
  audit: async()=>data<Array<{action:string;entityType:string;entityId:string;createdAt:string;previousData?:unknown;newData?:unknown}>>(await api.get('/admin-team/audit')),
  invite: async(email:string,permissions:AdminPermission[])=>data(await api.post('/admin-team/invitations',{email,permissions})),
  resend: async(id:string)=>data(await api.post(`/admin-team/invitations/${id}/resend`)),
  revokeInvite: async(id:string)=>data(await api.post(`/admin-team/invitations/${id}/revoke`)),
  updatePermissions: async(id:string,permissions:AdminPermission[])=>data(await api.patch(`/admin-team/members/${id}/permissions`,{permissions})),
  revokeAdmin: async(id:string)=>data(await api.post(`/admin-team/members/${id}/revoke`)),
  accept: async(token:string)=>data(await api.post('/admin-team/invitations/accept',{token})),
};
