import { api } from './api';

const readFileAsResizedDataUrl = (file: File, maxDim = 1400): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Không thể đọc tệp ảnh.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Tệp ảnh không hợp lệ.'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result || ''));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });

/**
 * Uploads an image file to the backend File/Object Storage endpoint (/api/uploads/image),
 * returning a clean short URL (/uploads/YYYY-MM/<uuid>.webp or Cloudinary HTTPS URL).
 */
export async function uploadImageToStorage(file: File, purpose = 'general'): Promise<string> {
  const dataUrl = await readFileAsResizedDataUrl(file);
  try {
    const res: any = await api.post('/uploads/image', { dataUrl, purpose });
    if (res?.data?.url) return String(res.data.url);
  } catch {
    // Graceful fallback if user is not signed in or storage unavailable
  }
  return dataUrl;
}
