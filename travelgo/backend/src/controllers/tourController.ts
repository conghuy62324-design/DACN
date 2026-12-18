import { Request, Response, NextFunction } from 'express';
import { TourService } from '../services/tourService.js';
import { TourPlannerService } from '../services/tourPlannerService.js';
import { AuthenticatedRequest } from '../middlewares/authMiddleware.js';
import { Review, Tour, User } from '../models/index.js';
import { sequelize } from '../config/database.js';
import { ENV } from '../config/env.js';
import { HttpError } from '../utils/httpError.js';

const tourFields=['businessId','title','destinationCity','departureCity','durationDays','durationNights','category','summary','description','meetingPoint','heroImage','galleryImages','priceVND','capacity','inclusions','exclusions','highlights','itineraryDays','startDate','endDate','isTemplate'] as const;
const tourInput=(body:any)=>Object.fromEntries(tourFields.filter(key=>body[key]!==undefined).map(key=>[key,body[key]]));

export class TourController {
  /**
   * GET /api/tours
   * Lấy danh sách tour du lịch với bộ lọc và phân loại
   */
  public static async getTours(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { city, category, maxPrice, durationDays, sort, sortBy, search, page, limit } = req.query;

      const result = await TourService.listPublic({
        city: city as string,
        category: category as any,
        maxPrice: maxPrice ? Number(maxPrice) : undefined,
        days: durationDays ? Number(durationDays) : undefined,
        sort: (sort || sortBy) as string,
        search: search as string,
        page: page ? Number(page) : undefined,
        limit: limit ? Number(limit) : undefined,
      });

      res.json({
        success: true,
        count: result.items.length,
        data: result.items,
        pagination: { total: result.total, page: result.page, limit: result.limit },
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/tours/:id
   * Lấy chi tiết một tour theo id hoặc slug
   */
  public static async getTourById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = (Array.isArray(req.params.id) ? req.params.id[0] : req.params.id) as string;
      const tour = await TourService.getTourByIdOrSlug(id);

      if (!tour) {
        res.status(404).json({
          success: false,
          message: 'Không tìm thấy tour du lịch yêu cầu',
        });
        return;
      }

      res.json({
        success: true,
        data: tour,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/tours/:id/reviews
   */
  public static async getTourReviews(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = (Array.isArray(req.params.id) ? req.params.id[0] : req.params.id) as string;
      const tour = await TourService.getTourByIdOrSlug(id);
      if (!tour) {
        res.status(404).json({ success: false, message: 'Không tìm thấy tour du lịch yêu cầu' });
        return;
      }
      const rows = await Review.findAll({
        where: { targetType: 'tour', targetId: tour.id, moderationStatus: 'PUBLISHED' },
        order: [['createdAt', 'DESC']],
        limit: 50,
      });
      const data = rows.map((r) => {
        const v: any = r.toJSON();
        return {
          id: v.id,
          targetType: v.targetType,
          targetId: v.targetId,
          userName: v.userName,
          userAvatar: v.userAvatar,
          rating: Number(v.rating),
          comment: v.comment,
          verificationStatus: v.verificationStatus,
          moderationStatus: v.moderationStatus,
          createdAt: v.createdAt,
        };
      });
      res.json({ success: true, count: data.length, data });
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /api/tours/:id/reviews
   */
  public static async addTourReview(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = (Array.isArray(req.params.id) ? req.params.id[0] : req.params.id) as string;
      const tour = await TourService.getTourByIdOrSlug(id);
      if (!tour) throw new HttpError(404, 'Không tìm thấy tour du lịch yêu cầu', 'TOUR_NOT_FOUND');

      const rating = Number(req.body?.rating);
      const comment = typeof req.body?.comment === 'string' ? req.body.comment.trim() : '';
      if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
        throw new HttpError(400, 'Điểm đánh giá phải là số nguyên từ 1 đến 5', 'INVALID_REVIEW_RATING');
      }
      if (comment.length < 10 || comment.length > 2000) {
        throw new HttpError(400, 'Nội dung đánh giá phải từ 10 đến 2000 ký tự', 'INVALID_REVIEW_COMMENT');
      }
      const user = await User.findByPk(req.user!.id);
      if (!user) throw new HttpError(401, 'Tài khoản không tồn tại', 'AUTH_REQUIRED');

      const created = await sequelize.transaction(async (transaction) => {
        const review = await Review.create({
          targetType: 'tour',
          targetId: tour.id,
          userId: user.id,
          userName: user.fullName,
          userAvatar: user.avatarUrl || undefined,
          rating,
          comment,
          verificationStatus: 'UNVERIFIED',
          moderationStatus: 'PUBLISHED',
          source: 'CUSTOMER_SUBMISSION',
          environment: ENV.NODE_ENV === 'production' ? 'production' : ENV.NODE_ENV === 'test' ? 'test' : 'development',
          criteriaProvided: { service: false, price: false, location: false, experience: false },
          aiUsageAllowed: false,
        }, { transaction });

        const agg = await Review.findOne({
          attributes: [
            [sequelize.fn('COUNT', sequelize.col('id')), 'count'],
            [sequelize.fn('AVG', sequelize.col('rating')), 'average'],
          ],
          where: { targetType: 'tour', targetId: tour.id, moderationStatus: 'PUBLISHED' },
          raw: true,
          transaction,
        }) as any;

        await Tour.update(
          { reviewCount: Number(agg?.count || 0), rating: Number(Number(agg?.average || 0).toFixed(2)) },
          { where: { id: tour.id }, transaction }
        );
        return review;
      });

      const v: any = created.toJSON();
      res.status(201).json({
        success: true,
        message: 'Đã gửi đánh giá tour thành công',
        data: {
          id: v.id,
          targetType: v.targetType,
          targetId: v.targetId,
          userName: v.userName,
          userAvatar: v.userAvatar,
          rating: Number(v.rating),
          comment: v.comment,
          verificationStatus: v.verificationStatus,
          moderationStatus: v.moderationStatus,
          createdAt: v.createdAt,
        },
      });
    } catch (error) {
      next(error);
    }
  }


  /**
   * POST /api/tours/plan
   * Thuật toán Heuristic & Bayesian Planner tạo lịch trình tour thông minh cá nhân hóa
   */
  public static async planItinerary(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const itinerary = await TourPlannerService.generateSmartItinerary(req.body);

      res.json({
        success: true,
        message: itinerary.planningVersion?'Đã tạo bản lịch trình dự kiến; xem giả định và cảnh báo.':'Tạo lịch trình du lịch thông minh thành công',
        data: itinerary,
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /api/tours (Admin)
   */
  public static async createTour(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const tour = await TourService.createTour(tourInput(req.body));
      res.status(201).json({
        success: true,
        data: tour,
        message: 'Tạo tour du lịch thành công',
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * PUT /api/tours/:id (Admin)
   */
  public static async updateTour(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = (Array.isArray(req.params.id) ? req.params.id[0] : req.params.id) as string;
      const updated = await TourService.updateTour(id, tourInput(req.body));

      if (!updated) {
        res.status(404).json({
          success: false,
          message: 'Không tìm thấy tour để cập nhật',
        });
        return;
      }

      res.json({
        success: true,
        data: updated,
        message: 'Cập nhật tour du lịch thành công',
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * DELETE /api/tours/:id (Admin)
   */
  public static async deleteTour(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = (Array.isArray(req.params.id) ? req.params.id[0] : req.params.id) as string;
      const success = await TourService.deleteTour(id);


      if (!success) {
        res.status(404).json({
          success: false,
          message: 'Không tìm thấy tour để xóa',
        });
        return;
      }

      res.json({
        success: true,
        message: 'Đã xóa tour thành công',
      });
    } catch (error) {
      next(error);
    }
  }
}
