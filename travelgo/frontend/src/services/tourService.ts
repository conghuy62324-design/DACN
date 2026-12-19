import {validTimeAwarePlan} from '../utils/plannerContract';
import { api } from './api';
import { TourPackage, PlannerInput, GeneratedItinerary } from '../types';

export type DayEdit = { pace: GeneratedItinerary['pacing'] } | { orderedIds: string[] } | { removeActivityId: string };
// Draft handles never enter exported documents or saved trip snapshots.
const drafts = new WeakMap<GeneratedItinerary, string>();
function readPlan(response: { data: GeneratedItinerary; draftId?: string }) {
  if (!validTimeAwarePlan(response.data)) throw Error('Lịch trình trả về chưa khớp hợp đồng thời gian.');
  if (response.draftId) drafts.set(response.data, response.draftId);
  return response.data;
}

export const TourService = {
  async getTours(params?: {
    city?: string;
    category?: string;
    maxPrice?: number;
    durationDays?: number;
    sortBy?: string;
    search?: string;
  }): Promise<TourPackage[]> {
    // Backend đọc tham số `sort` (priceAsc | priceDesc), không phải `sortBy`.
    const { sortBy, ...rest } = params || {};
    const res: any = await api.get('/tours', { params: { ...rest, sort: sortBy } });
    const list: TourPackage[] = res.data || [];
    // Backend chưa hỗ trợ sắp theo thời lượng nên sắp ở giao diện.
    return sortBy === 'duration' ? [...list].sort((a, b) => (b.durationDays || 0) - (a.durationDays || 0)) : list;
  },

  async getTourById(id: string): Promise<TourPackage> {
    const res: any = await api.get(`/tours/${id}`);
    return res.data;
  },

  async planItinerary(input: PlannerInput): Promise<GeneratedItinerary> {
    const res: any = await api.post('/tours/plan', input);
    return readPlan(res);
  },

  async replanItinerary(plan: GeneratedItinerary, dayNumber: number, edit: DayEdit) {
    const draftId = drafts.get(plan);
    if (!draftId) throw Error('Cần tạo lại lịch trình trước khi sửa ngày.');
    return readPlan(await api.post('/tours/replan', { draftId, dayNumber, ...edit }));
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
