import {validTimeAwarePlan} from '../utils/plannerContract';
import { api } from './api';
import { TourPackage, PlannerInput, GeneratedItinerary, Review } from '../types';

export const TourService = {
  async getTours(params?: {
    city?: string;
    category?: string;
    maxPrice?: number;
    durationDays?: number;
    sortBy?: string;
    search?: string;
  }): Promise<TourPackage[]> {
    const res: any = await api.get('/tours', { params });
    return res.data || [];
  },

  async getTourById(id: string): Promise<TourPackage> {
    const res: any = await api.get(`/tours/${id}`);
    return res.data;
  },

  async getReviews(tourId: string): Promise<Review[]> {
    const res: any = await api.get(`/tours/${tourId}/reviews`);
    return res.data || [];
  },

  async addReview(tourId: string, data: { rating: number; comment: string }): Promise<Review> {
    const res: any = await api.post(`/tours/${tourId}/reviews`, data);
    return res.data;
  },

  async planItinerary(input: PlannerInput): Promise<GeneratedItinerary> {
    const res: any = await api.post('/tours/plan', input, { timeout: 30000 }); // tính đường thật có thể lâu hơn mức chung 10 giây
    if(!validTimeAwarePlan(res.data))throw Error('Lịch trình trả về chưa khớp hợp đồng thời gian.');
    return res.data;
  },

  async createTour(data: Partial<TourPackage>): Promise<TourPackage> {
    const res: any = await api.post('/tours', data);
    return res.data;
  },

  async updateTour(id: string, data: Partial<TourPackage>): Promise<TourPackage> {
    const res: any = await api.put(`/tours/${id}`, data);
    return res.data;
  },

  async deleteTour(id: string): Promise<boolean> {
    const res: any = await api.delete(`/tours/${id}`);
    return res.success;
  },
};
