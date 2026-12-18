import { api } from './api';

export type CommunityPostType = 'EXPERIENCE' | 'ALBUM' | 'REVIEW' | 'QA';

export interface CommunityPost {
  id: string;
  userId?: string | null;
  authorName: string;
  authorAvatar?: string | null;
  postType: CommunityPostType;
  title: string;
  excerpt?: string;
  content: string;
  destinationName?: string | null;
  startDate?: string;
  tripDuration?: string;
  costEstimate?: string;
  images: string[];
  tags: string[];
  likesCount: number;
  commentsCount: number;
  createdAt: string;
}

export interface CommunityComment {
  id: string;
  postId: string;
  userId?: string | null;
  authorName: string;
  authorAvatar?: string | null;
  comment: string;
  imageUrl?: string | null;
  createdAt: string;
}

export interface RecentCommunityComment {
  id: string;
  authorName: string;
  authorAvatar?: string | null;
  comment: string;
  imageUrl?: string | null;
  targetTitle: string;
  source: 'community' | 'blog';
  targetId: string;
  createdAt: string;
}

export interface CommunityPostsPage {
  items: CommunityPost[];
  meta: { total: number; page: number; limit: number; pages: number };
}

export const CommunityService = {
  async getPosts(params?: { type?: string; search?: string; destination?: string; page?: number; limit?: number }): Promise<CommunityPost[]> {
    const res: any = await api.get('/community/posts', { params: { limit: 60, ...params } });
    return res.data || [];
  },

  async getPostsPage(params?: { type?: string; search?: string; destination?: string; page?: number; limit?: number }): Promise<CommunityPostsPage> {
    const res: any = await api.get('/community/posts', { params: { page: 1, limit: 10, ...params } });
    return {
      items: res.data || [],
      meta: res.meta || { total: (res.data || []).length, page: 1, limit: 10, pages: 1 },
    };
  },

  async getPostById(id: string): Promise<{ post: CommunityPost; comments: CommunityComment[]; related: CommunityPost[] }> {
    const res: any = await api.get(`/community/posts/${id}`);
    return res.data;
  },

  async createPost(payload: {
    authorName: string;
    authorAvatar?: string;
    postType: CommunityPostType;
    title: string;
    excerpt?: string;
    content: string;
    destinationName?: string;
    startDate?: string;
    tripDuration?: string;
    costEstimate?: string;
    images?: string[];
    tags?: string[];
  }): Promise<CommunityPost> {
    const res: any = await api.post('/community/posts', payload);
    return res.data;
  },

  async likePost(id: string): Promise<number> {
    const res: any = await api.post(`/community/posts/${id}/like`);
    return res.data?.likesCount ?? 0;
  },

  async getComments(postId: string): Promise<CommunityComment[]> {
    const res: any = await api.get(`/community/posts/${postId}/comments`);
    return res.data || [];
  },

  async addComment(
    postId: string,
    payload: { authorName: string; authorAvatar?: string; comment: string; imageUrl?: string }
  ): Promise<CommunityComment> {
    const res: any = await api.post(`/community/posts/${postId}/comments`, payload);
    return res.data;
  },

  async getRecentComments(): Promise<RecentCommunityComment[]> {
    const res: any = await api.get('/community/recent-comments');
    return res.data || [];
  },
};

export interface TravelMapState {
  visitedProvinces: string[];
  wishlistProvinces: string[];
  notes: Record<string, { year?: string; note?: string }>;
  mapColor: string;
  updatedAt?: string | null;
}

export const TravelMapService = {
  async load(): Promise<TravelMapState> {
    const res: any = await api.get('/travel-map');
    return res.data;
  },

  async save(state: Omit<TravelMapState, 'updatedAt'>): Promise<TravelMapState> {
    const res: any = await api.put('/travel-map', state);
    return res.data;
  },
};
