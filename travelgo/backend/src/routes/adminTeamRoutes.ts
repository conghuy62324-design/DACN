import { Router } from 'express';
import { authenticate, type AuthenticatedRequest } from '../middlewares/authMiddleware.js';
import * as team from '../services/adminTeamService.js';

const router=Router();
router.use(authenticate);
const wrap=(fn:(r:AuthenticatedRequest)=>Promise<unknown>)=>(req:AuthenticatedRequest,res:any,next:any)=>{
  res.set('Cache-Control','no-store');
  Promise.resolve().then(()=>fn(req)).then(data=>res.json({success:true,data})).catch(next);
};
router.get('/',wrap(async r=>{await team.assertPrincipalOwner(r.user!);return team.listAdminTeam();}));
router.get('/owner-status',wrap(async r=>{
  if (process.env.ADMIN_TEAM_ENABLED !== 'true') return { isOwner: false, enabled: false };
  return { isOwner: await team.isPrincipalOwner(r.user!), enabled: true };
}));
router.get('/my-permissions',wrap(r=>team.myAdminPermissions(r.user!)));
router.get('/audit',wrap(async r=>{await team.assertPrincipalOwner(r.user!);return team.listAdminTeamAudit();}));
router.post('/invitations',wrap(r=>team.inviteAdmin(r.user!,r.body?.email,r.body?.permissions)));
router.post('/invitations/:id/resend',wrap(r=>team.resendInvitation(r.user!,r.params.id)));
router.post('/invitations/:id/revoke',wrap(r=>team.revokeInvitation(r.user!,r.params.id)));
router.post('/invitations/accept',wrap(r=>team.acceptAdminInvitation(r.user!,r.body?.token)));
router.patch('/members/:id/permissions',wrap(r=>team.changeAdminPermissions(r.user!,r.params.id,r.body?.permissions)));
router.post('/members/:id/revoke',wrap(r=>team.revokeAdmin(r.user!,r.params.id)));
export default router;
