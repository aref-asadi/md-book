import { getDB, type MediaAsset } from '../storage/db';

const objectUrlCache = new Map<string, string>();

function sanitizeFileName(name: string): string {
  return name
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^a-zA-Z0-9._\u0600-\u06FF-]/g, '');
}

async function readImageDimensions(blob: Blob): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve({ width: img.naturalWidth || 800, height: img.naturalHeight || 600 });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve({ width: 800, height: 600 });
    };
    img.src = url;
  });
}

export async function uploadMediaFile(file: File, customPath?: string): Promise<MediaAsset> {
  if (!file.type.startsWith('image/')) {
    throw new Error('فقط فایل‌های تصویری (PNG، JPG، WEBP، GIF) پشتیبانی می‌شوند.');
  }

  const buffer = await file.arrayBuffer();
  const dims = await readImageDimensions(file);
  const safeName = sanitizeFileName(file.name) || `image-${Date.now()}.png`;
  const path = customPath || `assets/${safeName}`;

  const asset: MediaAsset = {
    path,
    fileName: safeName,
    mimeType: file.type,
    sizeBytes: file.size,
    width: dims.width,
    height: dims.height,
    uploadedAt: new Date().toISOString(),
    buffer,
  };

  const db = await getDB();
  await db.put('media', asset);

  const prevUrl = objectUrlCache.get(path);
  if (prevUrl) URL.revokeObjectURL(prevUrl);
  objectUrlCache.set(path, URL.createObjectURL(new Blob([buffer], { type: file.type })));

  return asset;
}

export async function getMediaByPath(path: string): Promise<MediaAsset | undefined> {
  const db = await getDB();
  return db.get('media', path);
}

export async function listMediaAssets(): Promise<MediaAsset[]> {
  const db = await getDB();
  return db.getAll('media');
}

export async function deleteMediaAsset(path: string): Promise<void> {
  const db = await getDB();
  await db.delete('media', path);
  const prevUrl = objectUrlCache.get(path);
  if (prevUrl) {
    URL.revokeObjectURL(prevUrl);
    objectUrlCache.delete(path);
  }
}

export async function getMediaObjectUrl(path: string): Promise<string | null> {
  const cached = objectUrlCache.get(path);
  if (cached) return cached;

  const asset = await getMediaByPath(path);
  if (!asset) return null;

  const url = URL.createObjectURL(new Blob([asset.buffer], { type: asset.mimeType }));
  objectUrlCache.set(path, url);
  return url;
}
