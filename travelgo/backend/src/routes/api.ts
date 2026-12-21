import travelWebRoutes from './travelWebRoutes.js';
import { Router } from 'express';
import placeRoutes from './placeRoutes.js';
import ticketRoutes from './ticketRoutes.js';
import bookingRoutes from './bookingRoutes.js';
import blogRoutes from './blogRoutes.js';
import authRoutes from './authRoutes.js';
import statsRoutes from './statsRoutes.js';
import tourRoutes from './tourRoutes.js';
import tripRoutes from './tripRoutes.js';
import adminRoutes from './adminRoutes.js';
import adminTeamRoutes from './adminTeamRoutes.js';
import travelKnowledgeRoutes from './travelKnowledgeRoutes.js';
import languageMemoryRoutes from './languageMemoryRoutes.js';
import languageLexiconRoutes from './languageLexiconRoutes.js';
import partnerRoutes from './partnerRoutes.js';
import partnerApplicationRoutes from './partnerApplicationRoutes.js';
import intelligenceRoutes from './intelligenceRoutes.js';
import favoriteRoutes from './favoriteRoutes.js';
import reviewRoutes from './reviewRoutes.js';
import customerMemoryRoutes from './customerMemoryRoutes.js';
import agentRoutes from './agentRoutes.js';
import mapsRoutes from './mapsRoutes.js';
import directionsRoutes from './directionsRoutes.js';
import mapTilesRoutes from './mapTilesRoutes.js';
import publicAgentRoutes from './publicAgentRoutes.js';
import communityRoutes from './communityRoutes.js';
import travelMapRoutes from './travelMapRoutes.js';
import paymentRoutes from './paymentRoutes.js';
import uploadRoutes from './uploadRoutes.js';
import directChatRoutes from './directChatRoutes.js';
import { sequelize } from '../config/database.js';
import {publicHotels,hotelMedia} from './hotelRoutes.js';
import webFoundationRoutes from './webFoundationRoutes.js';

const router = Router();

// Health check endpoint
router.get('/health', async (_req, res) => {
  try {
    await sequelize.authenticate();
    res.json({ status:'ok',service:'HuGo Travel API Backend',timestamp:new Date().toISOString(),version:'1.0.0',database:'connected',ratingEngine:'Bayesian Average Algorithm Active',plannerEngine:'Heuristic & Geo Clustering Recommendation Active' });
  } catch {
    res.status(503).json({ success:false,status:'degraded',error:{code:'DATABASE_UNAVAILABLE',message:'PostgreSQL không khả dụng'} });
  }
});

// Resource endpoints
router.use(webFoundationRoutes);
router.use('/places', placeRoutes);
router.use('/hotels',publicHotels);
router.use('/hotel-media',hotelMedia);
router.use('/tickets', ticketRoutes);
router.use('/bookings', bookingRoutes);
router.use('/blogs', blogRoutes);
router.use('/auth', authRoutes);
router.use('/stats', statsRoutes);
router.use('/tours', tourRoutes);
router.use('/trips', tripRoutes);
router.use('/admin', adminRoutes);
router.use('/admin-team', adminTeamRoutes);
router.use('/admin/travel-knowledge', travelKnowledgeRoutes);
router.use('/admin/travel-web',travelWebRoutes);
router.use('/partner', partnerRoutes);
router.use('/partner-applications', partnerApplicationRoutes);
router.use('/intelligence', intelligenceRoutes);
router.use('/favorites', favoriteRoutes);
router.use('/reviews', reviewRoutes);
router.use('/agent', agentRoutes);
router.use('/agent/memory',customerMemoryRoutes);
router.use('/agent/language',languageMemoryRoutes);
router.use('/admin/language-lexicon',languageLexiconRoutes);
router.use('/maps', mapsRoutes);
router.use('/directions', directionsRoutes);
router.use('/map', mapTilesRoutes);
router.use('/public-agent', publicAgentRoutes);
router.use('/community', communityRoutes);
router.use('/travel-map', travelMapRoutes);
router.use('/payments', paymentRoutes);
router.use('/uploads', uploadRoutes);
router.use('/direct-chat', directChatRoutes);

export default router;

