import { Router, type ErrorRequestHandler } from 'express';
import { authenticate, requireRoles, type AuthenticatedRequest } from '../middlewares/authMiddleware.js';
import { AgentCoreService } from '../services/agentCoreService.js';
import { HttpError } from '../utils/httpError.js';
import {siwcStart,siwcStatus,siwcDisconnect} from '../agent/siwcLocal.js';
export function createAgentCoreRouter(service = new AgentCoreService()) {
    const r = Router();
    r.use((_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });
    r.use(authenticate, requireRoles('CUSTOMER'));
    r.get('/chatgpt/status',async(req:AuthenticatedRequest,res,next)=>{try{res.json({success:true,data:await siwcStatus(req.user!.id)});}catch(e){next(e);}});
    r.post('/chatgpt/start',(req:AuthenticatedRequest,res,next)=>{try{res.json({success:true,data:siwcStart(req.user!.id)});}catch(e){next(e);}});
    r.post('/chatgpt/disconnect',async(req:AuthenticatedRequest,res,next)=>{try{res.json({success:true,data:await siwcDisconnect(req.user!.id)});}catch(e){next(e);}});
    r.get('/privacy', (req: AuthenticatedRequest, res) => res.json({ success: true, data: service.privacy(req.user) }));
    r.post('/chat', async (req: AuthenticatedRequest, res, next) => { const abort = new AbortController(), close = () => { if (!res.writableEnded)
        abort.abort(); }; res.on('close', close); try {
        res.json({ success: true, data: await service.chat(req.user!, req.body, abort.signal) });
    }
    catch (e) {
        next(e);
    }
    finally {
        res.off('close', close);
    } });
    r.post('/confirm', async (req: AuthenticatedRequest, res, next) => { try {
        res.json({ success: true, data: await service.confirm(req.user!, req.body) });
    }
    catch (e) {
        next(e);
    } });
    r.post('/preview/cancel',(req:AuthenticatedRequest,res,next)=>{try{res.json({success:true,data:service.cancelPreview(req.user!,req.body)});}catch(e){next(e);}});
    r.delete('/sessions', (req: AuthenticatedRequest, res) => res.json({ success: true, data: service.revoke(req.user!.id) }));
    r.post('/language/confirm',async(req:AuthenticatedRequest,res,next)=>{try{res.json({success:true,data:await service.confirmLanguage(req.user!,req.body)});}catch(e){next(e);}});
    r.post('/language/feedback',async(req:AuthenticatedRequest,res,next)=>{try{res.json({success:true,data:await service.languageFeedback(req.user!,req.body)});}catch(e){next(e);}});
    const safe: ErrorRequestHandler = (e, _req, res, _next) => { const ok = e instanceof HttpError; res.status(ok ? e.statusCode : 500).json({ success: false, code: ok ? e.code : 'AGENT_INTERNAL_ERROR', message: ok ? e.message : 'Chưa xử lý được Agent Core.', ...(ok && (e as any).conversation ? { conversation: (e as any).conversation } : {}) }); };
    r.use(safe);
    return r;
}
