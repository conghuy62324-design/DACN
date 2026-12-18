import { api } from './api';
import { BlogPost } from '../types';

export interface BlogCommentItem {
  id: string;
  blogId: string;
  userId?: string | null;
  userName: string;
  authorAvatar?: string | null;
  comment: string;
  imageUrl?: string | null;
  createdAt: string;
}

export const BlogService = {
  async getBlogs(params?: { tag?: string; search?: string; page?: number; limit?: number }): Promise<BlogPost[]> {
    const res: any = await api.get('/blogs', { params: { limit: 60, ...params } });
    return res.data || [];
  },

  async getBlogsPage(params?: { tag?: string; search?: string; page?: number; limit?: number }): Promise<{
    items: BlogPost[];
    meta: { total: number; page: number; pages: number };
  }> {
    const res: any = await api.get('/blogs', { params: { page: 1, limit: 9, ...params } });
    return {
      items: res.data || [],
      meta: res.meta || { total: (res.data || []).length, page: 1, pages: 1 },
    };
  },

  async getBlogById(id: string): Promise<BlogPost> {
    const res: any = await api.get(`/blogs/${id}`);
    return res.data;
  },

  async getComments(id: string): Promise<BlogCommentItem[]> {
    const res: any = await api.get(`/blogs/${id}/comments`);
    return res.data || [];
  },

  async addComment(
    id: string,
    payload: { userName: string; authorAvatar?: string; comment: string; imageUrl?: string }
  ): Promise<BlogCommentItem> {
    const res: any = await api.post(`/blogs/${id}/comments`, payload);
    return res.data;
  },

  async createBlog(payload: {
    title: string;
    excerpt: string;
    content: string;
    destinationName: string;
    authorName: string;
    authorAvatar?: string;
    coverImage: string;
    costEstimate?: string;
    tripDuration?: string;
    tags?: string[];
  }): Promise<BlogPost> {
    const res: any = await api.post('/blogs', payload);
    return res.data;
  },

  async likeBlog(id: string): Promise<number> {
    const res: any = await api.post(`/blogs/${id}/like`);
    return res.data.likesCount;
  },
};

export const StatsService = {
  async getDashboard(): Promise<any> {
    const res: any = await api.get('/stats/dashboard');
    return res.data;
  },
};
