import fs from 'node:fs/promises';
import path from 'node:path';
import { compileProjectToDocx } from '../src/engine/docxCompiler';
import { parseExtendedFrontmatter } from '../src/engine/markdownDocumentParser';
import { BUILTIN_PRESETS, getPresetById } from '../src/presets';
import { createDefaultProject } from '../src/data/defaultProject';
import type { BookProject, FontAsset } from '../src/types/book';
import type { MediaAsset } from '../src/storage/db';

const ROOT_DIR = process.cwd();
const WORKSPACE_DIR = path.join(ROOT_DIR, 'workspace');
const OUTPUT_DIR = path.join(ROOT_DIR, 'output');
const FONTS_DIR = path.join(ROOT_DIR, 'fonts');

function isGuideOrPrompt(fileName: string): boolean {
  const upper = fileName.toUpperCase();
  return upper === 'README.MD' || upper.startsWith('PROMPT') || upper === 'NOTES.MD';
}

function compareChapterFiles(a: string, b: string): number {
  const priority = (name: string) => {
    const low = name.toLowerCase();
    if (low === 'index.md' || low === 'main.md') return 0;
    if (/^(?:00|meta|frontmatter)/.test(low)) return 1;
    return 2;
  };
  const pa = priority(a);
  const pb = priority(b);
  if (pa !== pb) return pa - pb;
  return a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' });
}

function inferMime(fileName: string): string {
  const ext = path.extname(fileName).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.gif') return 'image/gif';
  if (ext === '.bmp') return 'image/bmp';
  return 'image/jpeg';
}

function getImageDimensions(buf: Buffer): { width: number; height: number } {
  // PNG signature
  if (buf.length >= 24 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  // JPEG SOF0 / SOF2 markers
  if (buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < buf.length) {
      if (buf[offset] !== 0xff) {
        offset += 1;
        continue;
      }
      const marker = buf[offset + 1];
      if (marker === 0xc0 || marker === 0xc2) {
        return {
          height: buf.readUInt16BE(offset + 5),
          width: buf.readUInt16BE(offset + 7),
        };
      }
      const segLen = buf.readUInt16BE(offset + 2);
      if (segLen < 2) break;
      offset += 2 + segLen;
    }
  }
  return { width: 1200, height: 800 };
}

async function collectFilesRecursive(dir: string): Promise<string[]> {
  const out: string[] = [];
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const ent of entries) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      out.push(...(await collectFilesRecursive(full)));
    } else {
      out.push(full);
    }
  }
  return out;
}

async function loadLocalFonts(): Promise<FontAsset[]> {
  const fontFiles = await collectFilesRecursive(FONTS_DIR);
  const assets: FontAsset[] = [];
  for (const fp of fontFiles) {
    const ext = path.extname(fp).toLowerCase();
    if (ext !== '.ttf' && ext !== '.otf') continue;
    const raw = await fs.readFile(fp);
    const fileName = path.basename(fp);
    const base = fileName.replace(/\.(ttf|otf)$/i, '');
    const isBold = /bold|bd|heavy/i.test(base);
    const isItalic = /italic|oblique|it/i.test(base);
    const family = base
      .replace(/[-_ ]?(regular|bold|italic|bolditalic|bd|it)$/i, '')
      .replace(/[-_]+/g, ' ')
      .trim();
    const arrayBuf = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
    assets.push({
      id: `local-${fileName}`,
      family: family || base,
      fileName,
      format: ext === '.otf' ? 'otf' : 'ttf',
      weight: isBold ? 700 : 400,
      style: isItalic ? 'italic' : 'normal',
      buffer: arrayBuf as ArrayBuffer,
    });
  }
  return assets;
}

async function compileProjectSlug(slug: string, fonts: FontAsset[]): Promise<string> {
  const projDir = path.join(WORKSPACE_DIR, slug);
  const stat = await fs.stat(projDir);
  if (!stat.isDirectory()) {
    throw new Error(`مسیر workspace/${slug} یک پوشه معتبر نیست.`);
  }

  const allFiles = await collectFilesRecursive(projDir);
  const mdFiles = allFiles
    .filter((f) => f.toLowerCase().endsWith('.md') && !isGuideOrPrompt(path.basename(f)))
    .sort((a, b) => compareChapterFiles(path.relative(projDir, a), path.relative(projDir, b)));

  if (mdFiles.length === 0) {
    throw new Error(`هیچ فایل Markdown در workspace/${slug} پیدا نشد.`);
  }

  const chunks: string[] = [];
  for (const mf of mdFiles) {
    const text = (await fs.readFile(mf, 'utf8')).trim();
    if (text) chunks.push(text);
  }
  const markdown = chunks.join('\n\n') + '\n';

  const refFile = allFiles.find((f) => /\.(json|bib)$/i.test(f));
  const bibtex = refFile ? await fs.readFile(refFile, 'utf8') : '';

  const mediaAssets: MediaAsset[] = [];
  for (const fp of allFiles) {
    if (!/\.(png|jpe?g|webp|gif|bmp)$/i.test(fp)) continue;
    const raw = await fs.readFile(fp);
    const relPath = path.relative(projDir, fp).split(path.sep).join('/');
    const { width, height } = getImageDimensions(raw);
    const arrayBuf = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
    mediaAssets.push({
      path: relPath,
      fileName: path.basename(fp),
      mimeType: inferMime(fp),
      width,
      height,
      buffer: arrayBuf as ArrayBuffer,
    });
  }

  const { meta } = parseExtendedFrontmatter(markdown);
  const matchedPreset = meta.preset
    ? BUILTIN_PRESETS.find((pr) => pr.id === meta.preset)
    : undefined;
  const preset = matchedPreset ?? getPresetById('book-startuplab-editorial');
  const title = meta.title || slug;

  const project: BookProject = {
    ...createDefaultProject(),
    id: `cli:${slug}`,
    name: title,
    updatedAt: new Date().toISOString(),
    markdown,
    bibtex,
    activePresetId: preset.id,
    style: structuredClone(preset.config),
    cover: {
      enabled: true,
      title,
      author: meta.author ?? '',
      year: meta.year ?? '',
    },
  };

  const blob = await compileProjectToDocx(project, mediaAssets, {
    includeToc: true,
    uploadedFonts: fonts,
  });

  await fs.mkdir(OUTPUT_DIR, { recursive: true });
  const outPath = path.join(OUTPUT_DIR, `${slug}.docx`);
  const outBuf = Buffer.from(await blob.arrayBuffer());
  await fs.writeFile(outPath, outBuf);
  return outPath;
}

async function main() {
  const args = process.argv.slice(2).filter(Boolean);
  const fonts = await loadLocalFonts();
  if (fonts.length > 0) {
    console.log(`[md-book] Loaded ${fonts.length} local font(s) from fonts/`);
  }

  let targets: string[] = [];
  if (args.length === 0 || args.includes('--all')) {
    const entries = await fs.readdir(WORKSPACE_DIR, { withFileTypes: true });
    targets = entries.filter((e) => e.isDirectory()).map((e) => e.name);
  } else {
    targets = args;
  }

  if (targets.length === 0) {
    console.error('هیچ پوشه پروژه‌ای در workspace/ پیدا نشد.');
    process.exit(1);
  }

  for (const slug of targets) {
    const outPath = await compileProjectSlug(slug, fonts);
    console.log(`✓ Compiled workspace/${slug} -> ${path.relative(ROOT_DIR, outPath)}`);
  }
}

main().catch((err) => {
  console.error('[md-book CLI error]', err);
  process.exit(1);
});
