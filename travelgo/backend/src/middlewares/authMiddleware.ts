import { NextFunction, Request, Response } from 'express';
import { AuthUser, Role } from '../types/auth.js';
import { HttpError } from '../utils/httpError.js';
import { verifyAccessToken } from '../services/tokenService.js';
import { BusinessMember } from '../models/BusinessMember.js';
import { validateWebSession } from '../web/accountSecurity.js';
import { securityEnabled } from '../web/common.js';
import { assertAdminTeamEnabled, ADMIN_PERMISSIONS, type AdminPermission } from '../services/adminTeamService.js';
import { sequelize } from '../config/database.js';
import { QueryTypes } from 'sequelize';

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

export function authenticate(req: AuthenticatedRequest, _res: Response, next: NextFunction): void {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      throw new HttpError(401, 'Vui lòng đăng nhập để tiếp tục', 'AUTH_REQUIRED');
    }
    req.user = verifyAccessToken(authHeader.slice(7));
    if (securityEnabled()) {
      void validateWebSession(req.user, authHeader.slice(7)).then(user => { req.user = user; next(); }).catch(next);
      return;
    }
    next();
  } catch (error) {
    next(error);
  }
}

export function optionalAuthenticate(req: AuthenticatedRequest, _res: Response, next: NextFunction): void {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) return next();
    if (!authHeader.startsWith('Bearer ')) throw new HttpError(401, 'Authorization header không hợp lệ', 'INVALID_AUTH_HEADER');
    req.user = verifyAccessToken(authHeader.slice(7));
    if (securityEnabled()) {
      void validateWebSession(req.user, authHeader.slice(7)).then(user => { req.user = user; next(); }).catch(next);
      return;
    }
    next();
  } catch (error) {
    next(error);
  }
}

export function requireRoles(...allowedRoles: Role[]) {
  return (req: AuthenticatedRequest, _res: Response, next: NextFunction): void => {
    if (!req.user) return next(new HttpError(401, 'Vui lòng đăng nhập để tiếp tục', 'AUTH_REQUIRED'));
    if (!allowedRoles.some((role) => req.user!.roles.includes(role))) {
      return next(new HttpError(403, 'Bạn không có quyền thực hiện thao tác này', 'FORBIDDEN'));
    }
    next();
  };
}

/** SUPER_ADMIN retains business administration; delegated ADMIN gets only stored operative grants. */
export async function hasAdminPermission(user:AuthUser|undefined,permission:AdminPermission):Promise<boolean> {
  if (!ADMIN_PERMISSIONS.includes(permission) || !user) return false;
  if (user.roles.includes('SUPER_ADMIN')) return true;
  if (!user.roles.includes('ADMIN')) return false;
  try { assertAdminTeamEnabled(); } catch { return false; }
  const rows=await sequelize.query<{permission:string}>(`SELECT permission FROM admin_permissions p
    JOIN web_account_security s ON s.user_id=p.user_id AND s.status='ACTIVE'
    WHERE p.user_id=$1 AND p.permission=$2 AND EXISTS
      (SELECT 1 FROM user_roles r WHERE r.user_id=p.user_id AND r.role='ADMIN')`,
    {bind:[user.id,permission],type:QueryTypes.SELECT});
  return rows.length===1;
}

export function requireAdminPermission(permission:AdminPermission) {
  if (!ADMIN_PERMISSIONS.includes(permission)) throw Error('ADMIN_PERMISSION_UNKNOWN');
  return async (req:AuthenticatedRequest,_res:Response,next:NextFunction):Promise<void> => {
    try {
      if (!req.user) throw new HttpError(401,'Vui lòng đăng nhập.','AUTH_REQUIRED');
      if (req.user.roles.includes('SUPER_ADMIN')) return next();
      if (!req.user.roles.includes('ADMIN')) throw new HttpError(403,'Không có quyền quản trị.','FORBIDDEN');
      assertAdminTeamEnabled();
      if (!await hasAdminPermission(req.user,permission))
        throw new HttpError(403,'Quyền quản trị chưa được cấp.','ADMIN_PERMISSION_DENIED');
      next();
    } catch(error) { next(error); }
  };
}

export function requireWebAdminPermission(req:AuthenticatedRequest,res:Response,next:NextFunction):void {
  const p=req.path;
  const permission:AdminPermission|undefined=p.startsWith('/admin/users')?'MANAGE_CUSTOMERS':
    p.startsWith('/admin/bookings')?'MANAGE_BOOKINGS':
    p.startsWith('/admin/businesses')?'MANAGE_PARTNERS':
    p.startsWith('/admin/promotions')?'MANAGE_HOTELS':
    p.startsWith('/admin/cms')||p.startsWith('/admin/settings')?'MANAGE_WEBSITE_CONTENT':undefined;
  if (!permission) return next(new HttpError(403,'Quyền quản trị chưa được cấp.','ADMIN_PERMISSION_DENIED'));
  void requireAdminPermission(permission)(req,res,next);
}

export function requireBusinessAccess(permission?: string) {
  return async (req: AuthenticatedRequest, _res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user) throw new HttpError(401, 'Vui lòng đăng nhập để tiếp tục', 'AUTH_REQUIRED');
      if (req.user.roles.includes('SUPER_ADMIN')) return next();

      const businessId = String(req.params.businessId || req.params.id || '');
      if (!businessId) throw new HttpError(400, 'Thiếu mã cơ sở kinh doanh', 'BUSINESS_ID_REQUIRED');

      const membership = await BusinessMember.findOne({ where: { businessId, userId: req.user.id } });
      if (!membership || (permission && !membership.permissions.includes(permission))) {
        throw new HttpError(403, 'Bạn không được cấp quyền với cơ sở kinh doanh này', 'BUSINESS_ACCESS_DENIED');
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}

// Compatibility alias for modules that previously imported authMiddleware.
export const authMiddleware = authenticate;
