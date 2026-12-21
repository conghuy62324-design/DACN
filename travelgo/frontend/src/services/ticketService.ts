import { api } from './api';
import { Ticket } from '../types';

export const TicketService = {
  async getTickets(params?: {
    type?: string;
    fromCity?: string;
    toCity?: string;
    maxPrice?: number;
  }): Promise<Ticket[]> {
    const limit = 100;
    const all: Ticket[] = [];
    const seen = new Set<string>();
    for (let page = 1; page <= 10; page++) {
      const res: any = await api.get('/tickets', { params: { ...params, limit, page } });
      const batch: Ticket[] = res?.data || [];
      for (const t of batch) {
        if (!seen.has(t.id)) {
          seen.add(t.id);
          all.push(t);
        }
      }
      if (batch.length < limit) break;
    }
    return all;
  },

  async getTicketById(id: string): Promise<Ticket> {
    const res: any = await api.get(`/tickets/${id}`);
    return res.data;
  },
};
