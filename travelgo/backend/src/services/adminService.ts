import { Op, QueryTypes } from 'sequelize';
import { sequelize } from '../config/database.js';
import { AuditLog, BlogPost, Booking, Business, PartnerApplication, Place, Review, Tour, User, UserRole } from '../models/index.js';
import { HttpError } from '../utils/httpError.js';
import { attachHotelStays } from '../hotels/hotelStay.js';

export class AdminService {
  static async getDashboard() {
    const [totalUsers, totalCustomers, totalPartners, pendingPartners, totalBusinesses, totalHotels, totalRestaurants, totalPlaces, totalTours, totalBlogs, totalReviews, totalBookings, pendingBookings, confirmedBookings, completedBookings, cancelledBookings, rejectedBookings, revenueRows, recentActivity, commCountRows] = await Promise.all([
      User.count(),
      UserRole.count({ where: { role: 'CUSTOMER' } }),
      UserRole.count({ where: { role: 'PARTNER' } }),
      PartnerApplication.count({ where: { status: 'PENDING' } }),
      Business.count(),
      Place.count({ where: { category: 'hotel', status: 'APPROVED' } }),
      Place.count({ where: { category: 'restaurant', status: 'APPROVED' } }),
      Place.count({ where: { status: 'APPROVED' } }),
      Tour.count({ where: { status: 'APPROVED' } }),
      BlogPost.count({ where: { status: 'APPROVED' } }),
      Review.count({ where: { moderationStatus: 'PUBLISHED' } }),
      Booking.count(),
      Booking.count({ where: { bookingStatus: 'PENDING' } }),
      Booking.count({ where: { bookingStatus: 'CONFIRMED' } }),
      Booking.count({ where: { bookingStatus: 'COMPLETED' } }),
      Booking.count({ where: { bookingStatus: 'CANCELLED' } }),
      Booking.count({ where: { bookingStatus: 'REJECTED' } }),
      sequelize.query<{ service_type: string; booking_status: string; amount: string }>(
        `SELECT service_type, booking_status, COALESCE(SUM(total_amount), 0)::text AS amount
         FROM bookings
         WHERE booking_status NOT IN ('CANCELLED', 'REJECTED')
         GROUP BY service_type, booking_status`,
        { type: QueryTypes.SELECT }
      ),
      AuditLog.findAll({ limit: 8, order: [['createdAt', 'DESC']] }),
      sequelize.query<{ cnt: number }>(`SELECT count(*)::int AS cnt FROM community_posts`, { type: QueryTypes.SELECT }).catch(() => [{ cnt: 0 }]),
    ]);

    let totalRevenue = 0;
    let confirmedRevenue = 0;
    let pendingRevenue = 0;
    const revenueByService: Record<string, number> = { hotel: 0, tour: 0, ticket: 0 };
    for (const r of revenueRows) {
      const amt = Number(r.amount || 0);
      totalRevenue += amt;
      if (r.booking_status === 'CONFIRMED' || r.booking_status === 'COMPLETED') confirmedRevenue += amt;
      if (r.booking_status === 'PENDING') pendingRevenue += amt;
      const st = String(r.service_type || 'other').toLowerCase();
      revenueByService[st] = (revenueByService[st] || 0) + amt;
    }

    return {
      totalUsers,
      totalCustomers,
      totalPartners,
      pendingPartners,
      totalBusinesses,
      totalHotels,
      totalRestaurants,
      totalPlaces,
      totalTours,
      totalBlogs,
      totalReviews,
      totalCommunityPosts: Number(commCountRows[0]?.cnt || 0),
      totalBookings,
      pendingBookings,
      confirmedBookings,
      completedBookings,
      cancelledBookings,
      rejectedBookings,
      totalRevenue,
      confirmedRevenue,
      pendingRevenue,
      revenueByService,
      pendingPlaces: await Place.count({ where: { status: 'PENDING' } }),
      pendingTours: await Tour.count({ where: { status: 'PENDING' } }),
      pendingBlogs: await BlogPost.count({ where: { status: 'PENDING' } }),
      recentActivity,
      source: 'DATABASE',
    };
  }

  static async getBusinesses(page: number, limit: number) {
    const safeLimit = Math.min(Math.max(limit, 1), 100);
    const safePage = Math.max(page, 1);
    const result = await Business.findAndCountAll({ limit: safeLimit, offset: (safePage - 1) * safeLimit, order: [['createdAt', 'DESC']] });
    return { items: result.rows, total: result.count, page: safePage, limit: safeLimit };
  }

  static async getBookings(page: number, limit: number, filters?: { status?: string; serviceType?: string; search?: string; businessId?: string; placeId?: string; from?: string; to?: string }) {
    const legacyCall = filters === undefined;
    filters = filters || {};
    const safeLimit = Math.min(Math.max(limit, 1), 100);
    const safePage = Math.max(page, 1);
    const where: any = {};
    if (filters.status) {
      if (!['PENDING','CONFIRMED','COMPLETED','CANCELLED','REJECTED'].includes(filters.status)) throw new HttpError(400,'Trạng thái không hợp lệ.','BOOKING_FILTER');
      where.bookingStatus=filters.status;
    }
    if (filters.serviceType) {
      if (!['hotel','tour','ticket','restaurant'].includes(filters.serviceType)) throw new HttpError(400,'Loại dịch vụ không hợp lệ.','BOOKING_FILTER');
      where.serviceType=filters.serviceType;
    }
    for (const key of ['placeId','businessId'] as const) if(filters[key]) {
      if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(filters[key]))throw new HttpError(400,'Mã bộ lọc không hợp lệ.','BOOKING_FILTER');where[key]=filters[key];
    }
    for(const key of ['from','to'] as const)if(filters[key]){const parsed=new Date(filters[key]+'T00:00:00Z');if(!/^\d{4}-\d\d-\d\d$/.test(filters[key])||!Number.isFinite(parsed.getTime())||parsed.toISOString().slice(0,10)!==filters[key])throw new HttpError(400,'Ngày lọc không hợp lệ.','BOOKING_FILTER');}
    if(filters.from&&filters.to&&filters.from>filters.to)throw new HttpError(400,'Khoảng ngày không hợp lệ.','BOOKING_FILTER');
    if(filters.from||filters.to)where.bookingDate={...(filters.from?{[Op.gte]:filters.from}:{}),...(filters.to?{[Op.lte]:filters.to}:{})};
    if(filters.search){if(filters.search.length>120)throw new HttpError(400,'Từ khóa quá dài.','BOOKING_FILTER');const pattern='%'+filters.search.replace(/[\\%_]/g,'\\$&')+'%';where[Op.or]=['bookingCode','customerName','serviceName'].map(k=>({[k]:{[Op.iLike]:pattern}}));}
    const result = await Booking.findAndCountAll({ where, limit: safeLimit, offset: (safePage - 1) * safeLimit, order: [['createdAt', 'DESC'],['id','DESC']] });
    // Calls without filters retain the pre-existing return contract exactly.
    if(legacyCall)return { items: result.rows, total: result.count, page: safePage, limit: safeLimit };
    const safe=result.rows.map(row=>{const {requestFingerprint,...value}=row.toJSON();return value;});
    return { items: await attachHotelStays(safe), total: result.count, page: safePage, limit: safeLimit, pages:Math.ceil(result.count/safeLimit) };
  }
}
