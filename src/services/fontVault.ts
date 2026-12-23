import { getDB } from '../storage/db';
import type { FontAsset } from '../types/book';

const registeredFontIds = new Set<string>();

function detectFormat(fileName: string): FontAsset['format'] | null {
  const ext = fileName.toLowerCase().split('.').pop();
  if (ext === 'ttf' || ext === 'otf' || ext === 'woff2') {
    return ext;
  }
  return null;
}

function inferWeightFromName(fileName: string): FontAsset['weight'] {
  const lower = fileName.toLowerCase();
  if (lower.includes('black') || lower.includes('heavy')) return 900;
  if (lower.includes('extrabold')) return 800;
  if (lower.includes('bold')) return 700;
  if (lower.includes('semibold') || lower.includes('demibold')) return 600;
  if (lower.includes('medium')) return 500;
  if (lower.includes('light')) return 300;
  if (lower.includes('thin')) return 100;
  return 400;
}

function inferStyleFromName(fileName: string): FontAsset['style'] {
  const lower = fileName.toLowerCase();
  return lower.includes('italic') || lower.includes('oblique') ? 'italic' : 'normal';
}

function inferFamilyFromName(fileName: string): string {
  const base = fileName.replace(/\.(ttf|otf|woff2)$/i, '');
  return (
    base
      .replace(/[-_](regular|bold|italic|light|medium|semibold|extrabold|black|thin|oblique)+/gi, '')
      .replace(/[-_]+/g, ' ')
      .trim() || base
  );
}

/**
 * Registers a persisted FontAsset with the browser's CSS Font Loading API
 * so both the editor and live paged preview render with it immediately.
 */
export async function registerFontInBrowser(asset: FontAsset): Promise<boolean> {
  if (!asset.buffer || registeredFontIds.has(asset.id)) {
    return true;
  }
  try {
    const face = new FontFace(asset.family, asset.buffer.slice(0), {
      weight: String(asset.weight),
      style: asset.style,
    });
    const loaded = await face.load();
    document.fonts.add(loaded);
    registeredFontIds.add(asset.id);
    return true;
  } catch (err) {
    console.warn(`[FontVault] Failed to load font face "${asset.family}":`, err);
    return false;
  }
}

/**
 * Loads all stored fonts from IndexedDB and registers them in document.fonts.
 * Call once during app bootstrap.
 */
export async function hydrateFontVault(): Promise<FontAsset[]> {
  const db = await getDB();
  const assets = await db.getAll('fonts');
  await Promise.all(assets.map((asset) => registerFontInBrowser(asset)));
  return assets;
}

export async function uploadCustomFont(
  file: File,
  overrides?: Partial<Pick<FontAsset, 'family' | 'weight' | 'style'>>
): Promise<FontAsset> {
  const format = detectFormat(file.name);
  if (!format) {
    throw new Error('فرمت فونت پشتیبانی نمی‌شود. لطفاً فایل TTF، OTF یا WOFF2 آپلود کنید.');
  }

  const buffer = await file.arrayBuffer();
  const family = (overrides?.family?.trim() || inferFamilyFromName(file.name)).trim();
  const weight = overrides?.weight ?? inferWeightFromName(file.name);
  const style = overrides?.style ?? inferStyleFromName(file.name);

  const asset: FontAsset = {
    id: `${family.toLowerCase().replace(/\s+/g, '-')}-${weight}-${style}-${Date.now()}`,
    family,
    weight,
    style,
    format,
    fileName: file.name,
    sizeBytes: file.size,
    uploadedAt: new Date().toISOString(),
    buffer,
  };

  const db = await getDB();
  await db.put('fonts', asset);
  await registerFontInBrowser(asset);
  return asset;
}

export async function listCustomFonts(): Promise<FontAsset[]> {
  const db = await getDB();
  return db.getAll('fonts');
}

export async function deleteCustomFont(id: string): Promise<void> {
  const db = await getDB();
  await db.delete('fonts', id);
  registeredFontIds.delete(id);
}

export async function getDistinctUploadedFamilies(): Promise<string[]> {
  const fonts = await listCustomFonts();
  return Array.from(new Set(fonts.map((f) => f.family))).sort();
}
