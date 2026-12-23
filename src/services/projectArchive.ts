import JSZip from 'jszip';
import type { BookProject, FontAsset } from '../types/book';
import { getDB, saveProject, type MediaAsset } from '../storage/db';
import { registerFontInBrowser } from './fontVault';

/**
 * Exports a complete, portable `.mdbook.zip` containing the manuscript,
 * typography config, front matter, BibTeX references, media assets, and uploaded custom fonts.
 */
export async function exportProjectZip(project: BookProject): Promise<Blob> {
  const zip = new JSZip();
  const db = await getDB();

  zip.file('manuscript.md', project.markdown);
  zip.file('references.bib', project.bibtex || '');
  zip.file(
    'book.config.json',
    JSON.stringify(
      {
        id: project.id,
        name: project.name,
        activePresetId: project.activePresetId,
        cover: project.cover,
        frontMatter: project.frontMatter,
        style: project.style,
      },
      null,
      2
    )
  );

  const mediaAssets = await db.getAll('media');
  for (const media of mediaAssets) {
    zip.file(media.path, media.buffer);
  }

  const fonts = await db.getAll('fonts');
  const fontManifest: Array<Omit<FontAsset, 'buffer'>> = [];
  for (const font of fonts) {
    if (font.buffer) {
      zip.file(`fonts/${font.fileName}`, font.buffer);
      const { buffer: _buf, ...meta } = font;
      fontManifest.push(meta);
    }
  }
  zip.file('fonts/manifest.json', JSON.stringify(fontManifest, null, 2));

  return zip.generateAsync({ type: 'blob' });
}

/**
 * Imports a `.mdbook.zip` archive into IndexedDB and hydrates fonts.
 */
export async function importProjectZip(file: File): Promise<BookProject> {
  const zip = await JSZip.loadAsync(file);
  const db = await getDB();

  const markdown = (await zip.file('manuscript.md')?.async('string')) ?? '';
  const bibtex = (await zip.file('references.bib')?.async('string')) ?? '';
  const configStr = await zip.file('book.config.json')?.async('string');

  if (!configStr) {
    throw new Error('فایل ZIP معتبر نیست: book.config.json پیدا نشد.');
  }

  const parsedConfig = JSON.parse(configStr);
  const project: BookProject = {
    id: parsedConfig.id || `project-${Date.now()}`,
    name: parsedConfig.name || file.name.replace(/\.zip$/i, ''),
    updatedAt: new Date().toISOString(),
    markdown,
    bibtex,
    cover: parsedConfig.cover,
    frontMatter: parsedConfig.frontMatter,
    activePresetId: parsedConfig.activePresetId,
    style: parsedConfig.style,
  };

  await saveProject(project);

  // Restore media assets
  const assetFiles = Object.keys(zip.files).filter(
    (p) => p.startsWith('assets/') && !zip.files[p].dir
  );
  for (const path of assetFiles) {
    const buffer = await zip.files[path].async('arraybuffer');
    const fileName = path.split('/').pop() || 'image.png';
    const ext = fileName.split('.').pop()?.toLowerCase();
    const mimeType =
      ext === 'png'
        ? 'image/png'
        : ext === 'webp'
          ? 'image/webp'
          : ext === 'gif'
            ? 'image/gif'
            : 'image/jpeg';

    const media: MediaAsset = {
      path,
      fileName,
      mimeType,
      sizeBytes: buffer.byteLength,
      width: 800,
      height: 600,
      uploadedAt: new Date().toISOString(),
      buffer,
    };
    await db.put('media', media);
  }

  // Restore fonts
  const manifestStr = await zip.file('fonts/manifest.json')?.async('string');
  if (manifestStr) {
    const manifest: Array<Omit<FontAsset, 'buffer'>> = JSON.parse(manifestStr);
    for (const meta of manifest) {
      const fontZipFile = zip.file(`fonts/${meta.fileName}`);
      if (fontZipFile) {
        const buffer = await fontZipFile.async('arraybuffer');
        const asset: FontAsset = { ...meta, buffer };
        await db.put('fonts', asset);
        await registerFontInBrowser(asset);
      }
    }
  }

  return project;
}
