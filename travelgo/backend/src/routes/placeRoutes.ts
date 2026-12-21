import { Router } from 'express';
import { QueryTypes } from 'sequelize';
import { sequelize } from '../config/database.js';
import { PlaceController } from '../controllers/placeController.js';
import { authenticate, requireRoles } from '../middlewares/authMiddleware.js';
import {GEOGRAPHY_VERSION,PROVINCES,searchLocations,resolveLocation,locationsWithCatalog,type GeoLocation} from '../geography/vietnam.js';
import {ReviewInsightService} from '../services/reviewInsightService.js';

let cachedLocations: { at: number; items: GeoLocation[] } | null = null;
const LOCATIONS_TTL_MS = 60_000;

async function getFastCatalogLocations(): Promise<GeoLocation[]> {
  if (cachedLocations && Date.now() - cachedLocations.at < LOCATIONS_TTL_MS) {
    return cachedLocations.items;
  }
  const rows = await sequelize.query<{ city: string; province: string }>(
    `SELECT DISTINCT p.city, p.province
     FROM places p
     LEFT JOIN businesses b ON b.id = p.business_id
     WHERE p.status = 'APPROVED'
       AND (p.business_id IS NULL OR b.status = 'ACTIVE')`,
    { type: QueryTypes.SELECT }
  );
  const items = locationsWithCatalog(rows);
  cachedLocations = { at: Date.now(), items };
  return items;
}

const router = Router();
router.get('/locations',async(req,res)=>{
 if(req.query.q!==undefined&&typeof req.query.q!=='string'||req.query.value!==undefined&&typeof req.query.value!=='string'||String(req.query.q||'').length>120){res.status(400).json({success:false,message:'Từ khóa địa điểm không hợp lệ.'});return;}
 let locations=locationsWithCatalog([]),catalogAvailable=true;
 try{locations=await getFastCatalogLocations();}catch{catalogAvailable=false;}
 const value=String(req.query.value||'');res.setHeader('Cache-Control','no-store');res.json({success:true,data:{version:GEOGRAPHY_VERSION,provinceCount:PROVINCES.length,items:searchLocations(String(req.query.q||''),locations),selected:locations.find(g=>g.id===value)||resolveLocation(value)||null,catalogAvailable}});
});

router.get('/', PlaceController.getPlaces);
router.get('/:id', PlaceController.getPlaceById);
router.get('/:id/reviews', PlaceController.getPlaceReviews);
router.get('/:id/review-insights',async(req,res,next)=>{try{res.setHeader('Cache-Control','no-store');res.json({success:true,data:await ReviewInsightService.get(String(req.params.id))});}catch(e){next(e);}});
router.post('/:id/reviews', authenticate, requireRoles('CUSTOMER', 'PARTNER', 'SUPER_ADMIN'), PlaceController.addReview);
router.post('/', authenticate, requireRoles('SUPER_ADMIN'), PlaceController.createPlace);
router.delete('/:id', authenticate, requireRoles('SUPER_ADMIN'), PlaceController.deletePlace);

export default router;
