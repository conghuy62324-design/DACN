import crypto from 'node:crypto';
import { QueryTypes } from 'sequelize';
import { sequelize } from '../config/database.js';
import { AuditLog, BlogPost, Business } from '../models/index.js';
import { BlogListQuery, BlogRepository } from '../repositories/blogRepository.js';
import { HttpError } from '../utils/httpError.js';
import { BusinessAccessService } from './businessAccessService.js';

export interface BlogCommentRow {
  id: string;
  blogId: string;
  userId?: string | null;
  userName: string;
  authorAvatar?: string | null;
  comment: string;
  imageUrl?: string | null;
  createdAt: string;
}

const slugify=(value:string)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/đ/g,'d').replace(/[^a-z0-9]+/g,'-').replace(/(^-|-$)/g,'');
export interface BlogInput {title:string;excerpt:string;content:string;destinationName:string;coverImage:string;placeId?:string;costEstimate?:string;tripDuration?:string;tags?:string[];}
export class BlogService {
  static async getAllBlogs(query:BlogListQuery={}){const result=await BlogRepository.list({...query,page:query.page||1,limit:query.limit||100},{publicOnly:true});return result.items;}
  static async listPublic(query:BlogListQuery={}){return BlogRepository.list(query,{publicOnly:true});}
  static async getBlogByIdOrSlug(value:string){return BlogRepository.find(value,true);}
  static async listComments(blogIdOrSlug:string):Promise<BlogCommentRow[]>{
    const blog=await BlogRepository.find(blogIdOrSlug,true);
    if(!blog)throw new HttpError(404,'Không tìm thấy bài viết');
    try {
      await sequelize.query(`ALTER TABLE blog_comments ADD COLUMN IF NOT EXISTS author_avatar TEXT NULL; ALTER TABLE blog_comments ADD COLUMN IF NOT EXISTS image_url TEXT NULL;`);
      const rows=await sequelize.query<{id:string;blog_id:string;user_id:string|null;user_name:string;author_avatar:string|null;comment:string;image_url:string|null;created_at:string}>(
        `SELECT id, blog_id, user_id, user_name, author_avatar, comment, image_url, created_at FROM blog_comments WHERE blog_id = $1 ORDER BY created_at DESC LIMIT 100`,
        {bind:[blog.id],type:QueryTypes.SELECT}
      );
      return rows.map((r)=>({id:r.id,blogId:r.blog_id,userId:r.user_id,userName:r.user_name,authorAvatar:r.author_avatar||'/images/avatars/av-04.jpg',comment:r.comment,imageUrl:r.image_url||null,createdAt:r.created_at}));
    } catch {
      return [];
    }
  }
  static async addComment(blogIdOrSlug:string,input:{userId?:string;userName:string;authorAvatar?:string;comment:string;imageUrl?:string}):Promise<BlogCommentRow>{
    const blog=await BlogRepository.find(blogIdOrSlug,true);
    if(!blog)throw new HttpError(404,'Không tìm thấy bài viết');
    const userName=String(input.userName||'').trim();
    const comment=String(input.comment||'').trim();
    const authorAvatar=String(input.authorAvatar||'').trim()||`/images/avatars/av-${String((userName.length%20)+1).padStart(2,'0')}.jpg`;
    const imageUrl=typeof input.imageUrl==='string'&&input.imageUrl.trim()?input.imageUrl.trim():null;
    if(userName.length<2)throw new HttpError(400,'Vui lòng nhập họ tên tối thiểu 2 ký tự');
    if(comment.length<4)throw new HttpError(400,'Vui lòng nhập nội dung bình luận tối thiểu 4 ký tự');
    await sequelize.query(`CREATE TABLE IF NOT EXISTS blog_comments (id UUID PRIMARY KEY, blog_id UUID NOT NULL REFERENCES blog_posts(id) ON DELETE CASCADE, user_id UUID NULL REFERENCES users(id) ON DELETE SET NULL, user_name VARCHAR(120) NOT NULL, author_avatar TEXT NULL, comment TEXT NOT NULL, image_url TEXT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()); ALTER TABLE blog_comments ADD COLUMN IF NOT EXISTS author_avatar TEXT NULL; ALTER TABLE blog_comments ADD COLUMN IF NOT EXISTS image_url TEXT NULL;`);
    const id=crypto.randomUUID();
    const [row]=await sequelize.query<{id:string;blog_id:string;user_id:string|null;user_name:string;author_avatar:string|null;comment:string;image_url:string|null;created_at:string}>(
      `INSERT INTO blog_comments(id, blog_id, user_id, user_name, author_avatar, comment, image_url) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id, blog_id, user_id, user_name, author_avatar, comment, image_url, created_at`,
      {bind:[id,blog.id,input.userId||null,userName.slice(0,120),authorAvatar.slice(0,500000),comment.slice(0,2000),imageUrl?imageUrl.slice(0,2500000):null],type:QueryTypes.SELECT}
    );
    return {id:row.id,blogId:row.blog_id,userId:row.user_id,userName:row.user_name,authorAvatar:row.author_avatar,comment:row.comment,imageUrl:row.image_url,createdAt:row.created_at};
  }
  static async likeBlog(id:string){const blog=await BlogRepository.find(id,true);if(!blog)throw new HttpError(404,'Không tìm thấy bài viết');await blog.increment('likesCount');await blog.reload();return blog.likesCount;}
  static async createCustomer(author:{id:string;fullName:string;avatarUrl?:string},input:BlogInput){return BlogPost.create({...input,slug:`${slugify(input.title)}-${Date.now().toString(36)}`,authorId:author.id,authorName:author.fullName,authorAvatar:author.avatarUrl,tags:input.tags||[],status:'PENDING',likesCount:0,isFeatured:false});}
  static async partnerList(userId:string,query:BlogListQuery={}){const ids=await BusinessAccessService.businessIds(userId);return BlogRepository.list(query,{businessIds:ids});}
  static async getManaged(userId:string,id:string){const blog=await BlogPost.findByPk(id);if(!blog?.businessId)throw new HttpError(404,'Không tìm thấy bài viết');await BusinessAccessService.assert(userId,blog.businessId);return blog;}
  static async createForPartner(user:{id:string;fullName:string},businessId:string,input:BlogInput){await BusinessAccessService.assert(user.id,businessId,'MANAGE_BUSINESS');return BlogPost.create({...input,businessId,slug:`${slugify(input.title)}-${Date.now().toString(36)}`,authorId:user.id,authorName:user.fullName,tags:input.tags||[],status:'DRAFT',likesCount:0,isFeatured:false});}
  static async updateForPartner(userId:string,id:string,input:Partial<BlogInput>){const blog=await BlogPost.findByPk(id);if(!blog?.businessId)throw new HttpError(404,'Không tìm thấy bài viết');await BusinessAccessService.assert(userId,blog.businessId);if(!['DRAFT','REJECTED'].includes(blog.status))throw new HttpError(409,'Chỉ có thể sửa bài nháp hoặc bị từ chối');await blog.update(input);return blog;}
  static async archiveForPartner(userId:string,id:string){const blog=await BlogPost.findByPk(id);if(!blog?.businessId)throw new HttpError(404,'Không tìm thấy bài viết');await BusinessAccessService.assert(userId,blog.businessId,'MANAGE_BUSINESS');await blog.update({status:'SUSPENDED'});return blog;}
  static async submit(userId:string,id:string){const blog=await BlogPost.findByPk(id);if(!blog?.businessId)throw new HttpError(404,'Không tìm thấy bài viết');await BusinessAccessService.assert(userId,blog.businessId);if(!['DRAFT','REJECTED'].includes(blog.status))throw new HttpError(409,'Trạng thái không cho phép gửi duyệt');await blog.update({status:'PENDING'});return blog;}
  static async adminList(query:BlogListQuery={}){return BlogRepository.list(query);}
  static async adminGet(id:string){const blog=await BlogPost.findByPk(id,{include:[{model:Business,as:'business',attributes:['id','name','type']}]});if(!blog)throw new HttpError(404,'Không tìm thấy bài viết');return blog;}
  static async moderate(id:string,status:'APPROVED'|'REJECTED'|'SUSPENDED'|'DRAFT',actorUserId:string,reason?:string){if((status==='REJECTED'||status==='DRAFT')&&!reason?.trim())throw new HttpError(400,'Cần nhập lý do moderation');return sequelize.transaction(async transaction=>{const blog=await BlogPost.findByPk(id,{transaction,lock:transaction.LOCK.UPDATE});if(!blog)throw new HttpError(404,'Không tìm thấy bài viết');const previous=blog.status;await blog.update({status},{transaction});await AuditLog.create({actorUserId,action:`BLOG_${status}`,entityType:'BlogPost',entityId:id,previousData:{status:previous},newData:{status},reason},{transaction});return blog;});}
  static async createBlog(input:any){throw new HttpError(410,'Sử dụng API tạo blog có xác thực');}
}
