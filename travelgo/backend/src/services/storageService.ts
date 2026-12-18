import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { QueryTypes } from 'sequelize';
import { sequelize } from '../config/database.js';
import { HttpError } from '../utils/httpError.js';

export const UPLOADS_ROOT = process.env.UPLOADS_DIR || path.resolve(__dirname, '../../storage/uploads');
const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;

export interface UploadedImageResult {
  id: string;
  url: string;
  driver: 'local' | 's3' | 'cloudinary';
  mimeType: string;
  sizeBytes: number;
  checksumSha256: string;
}

export class StorageService {
  static async saveImageBuffer(userId: string, rawBuffer: Buffer, purpose = 'general'): Promise<UploadedImageResult> {
    if (!rawBuffer || rawBuffer.length === 0) {
      throw new HttpError(400, 'Tệp ảnh trống.', 'EMPTY_IMAGE');
    }
    if (rawBuffer.length > MAX_UPLOAD_BYTES) {
      throw new HttpError(413, 'Ảnh vượt quá giới hạn 8MB.', 'IMAGE_TOO_LARGE');
    }

    let webpBuffer: Buffer;
    try {
      webpBuffer = await sharp(rawBuffer)
        .rotate()
        .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 84 })
        .toBuffer();
    } catch {
      throw new HttpError(400, 'Định dạng ảnh không hợp lệ (hỗ trợ JPG, PNG, WebP).', 'INVALID_IMAGE');
    }

    const checksum = crypto.createHash('sha256').update(webpBuffer).digest('hex');
    const id = crypto.randomUUID();
    const ym = new Date().toISOString().slice(0, 7);
    const storageKey = `${ym}/${id}.webp`;

    let driver: 'local' | 's3' | 'cloudinary' = 'local';
    let publicUrl = `/uploads/${storageKey}`;

    // Optional Cloudinary direct upload if configured in .env
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
    const uploadPreset = process.env.CLOUDINARY_UPLOAD_PRESET?.trim();
    if (process.env.STORAGE_DRIVER === 'cloudinary' && cloudName && uploadPreset) {
      const form = new FormData();
      form.append('file', `data:image/webp;base64,${webpBuffer.toString('base64')}`);
      form.append('upload_preset', uploadPreset);
      form.append('folder', `hugotravel/${purpose}`);
      const resp = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
        method: 'POST',
        body: form,
      });
      if (resp.ok) {
        const json: any = await resp.json();
        if (typeof json?.secure_url === 'string') {
          driver = 'cloudinary';
          publicUrl = json.secure_url;
        }
      }
    }

    if (driver === 'local') {
      const absPath = path.join(UPLOADS_ROOT, storageKey);
      await fs.mkdir(path.dirname(absPath), { recursive: true });
      await fs.writeFile(absPath, webpBuffer);
    }

    await sequelize.query(
      `INSERT INTO uploaded_media (id, user_id, driver, storage_key, public_url, mime_type, size_bytes, checksum_sha256, purpose)
       VALUES ($1,$2,$3,$4,$5,'image/webp',$6,$7,$8)`,
      {
        bind: [id, userId, driver, storageKey, publicUrl, webpBuffer.length, checksum, purpose.slice(0, 40)],
        type: QueryTypes.INSERT,
      }
    );

    return {
      id,
      url: publicUrl,
      driver,
      mimeType: 'image/webp',
      sizeBytes: webpBuffer.length,
      checksumSha256: checksum,
    };
  }

  static async saveBase64DataUrl(userId: string, dataUrl: string, purpose = 'general'): Promise<UploadedImageResult> {
    const match = /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,([A-Za-z0-9+/=\s]+)$/i.exec(dataUrl.trim());
    if (!match) {
      throw new HttpError(400, 'Chuỗi ảnh tải lên không hợp lệ.', 'INVALID_DATA_URL');
    }
    const buf = Buffer.from(match[1], 'base64');
    return this.saveImageBuffer(userId, buf, purpose);
  }
}
