import { QueryTypes } from 'sequelize';
import { sequelize } from '../config/database.js';
import { PlaceData, serializePlace } from '../services/placeService.js';
import { PlaceRepository } from './placeRepository.js';

type ApprovedPlaceLoader = () => Promise<PlaceData[]>;

const databaseLoader: ApprovedPlaceLoader = async () => {
  const places: PlaceData[] = [];
  const limit = 100;
  let page = 1;
  let totalPages = 1;
  do {
    const result = await PlaceRepository.list({ page, limit }, { publicOnly: true });
    places.push(...result.items.map((place) => {
      const value = place.toJSON ? place.toJSON() : place;
      const raw: unknown = value.priceFrom;
      return { ...serializePlace(place), catalogPriceAvailable:
        (typeof raw === 'number' || (typeof raw === 'string' && raw.trim() !== '')) &&
        Number.isFinite(Number(raw)) && Number(raw) > 0 }; // Cột giá mặc định 0: danh mục chưa có giá, không phải miễn phí.
    }));
    totalPages = result.pages;
    page += 1;
  } while (page <= totalPages);

  // Enrich hotel listings with verified star ratings from hotel_profiles and catalog_metadata (accommodationType, cuisines)
  try {
    const [starRows, metaRows] = await Promise.all([
      sequelize.query<{ place_id: string; star_rating: number | null; verified: boolean }>(
        `SELECT place_id, star_rating, (star_verified_at IS NOT NULL) AS verified FROM hotel_profiles WHERE star_rating IS NOT NULL`,
        { type: QueryTypes.SELECT }
      ).catch(() => []),
      sequelize.query<{ id: string; catalog_metadata: any }>(
        `SELECT id, catalog_metadata FROM places WHERE catalog_metadata IS NOT NULL AND catalog_metadata <> '{}'::jsonb`,
        { type: QueryTypes.SELECT }
      ).catch(() => []),
    ]);
    const starMap = new Map<string, { place_id: string; star_rating: number | null; verified: boolean }>(
      starRows.map((r) => [r.place_id, r] as [string, { place_id: string; star_rating: number | null; verified: boolean }])
    );
    const metaMap = new Map<string, any>(
      metaRows.map((r) => [r.id, r.catalog_metadata] as [string, any])
    );
    for (const p of places as any[]) {
      const star = starMap.get(p.id);
      if (star) {
        p.hotelStarRating = Number(star.star_rating);
        p.hotelStarVerified = Boolean(star.verified);
      }
      if (!p.catalogMetadata && metaMap.has(p.id)) {
        p.catalogMetadata = metaMap.get(p.id);
      }
    }
  } catch {
    // optional enrichment tables may not exist in isolated minimal test schemas
  }

  return places;
};

export class RecommendationRepository {
  private static loader: ApprovedPlaceLoader = databaseLoader;
  static getApprovedPlaces() { return this.loader(); }
  static useLoaderForTests(loader: ApprovedPlaceLoader) { this.loader = loader; }
  static resetLoader() { this.loader = databaseLoader; }
}
