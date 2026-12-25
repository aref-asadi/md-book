export interface GitHubRepoConfig {
  owner: string;
  repo: string;
  branch: string;
  /** Fork owner where the AI agent commits & opens PRs to `owner/repo` */
  forkOwner: string;
  token: string;
}

export type WorkspaceProjectKind = 'book' | 'research';

export type BookTranslationToneId = 'analytical' | 'modern-business' | 'narrative';

export interface BookTranslationToneProfile {
  id: BookTranslationToneId;
  label: string;
  shortLabel: string;
  domains: string;
  guidance: string[];
}

export const BOOK_TRANSLATION_TONES: BookTranslationToneProfile[] = [
  {
    id: 'analytical',
    label: 'فکری، تحلیلی و علمی (فلسفه، سیاسی، اجتماعی، علمی، اقتصاد نظری)',
    shortLabel: 'فکری و تحلیلی',
    domains: 'فلسفه، فلسفه سیاسی، علوم اجتماعی، تاریخ تحلیلی، ترویج علم، اقتصاد نظری، سیاست و حقوق',
    guidance: [
      'نثر فصیح، دقیق و روشن (به‌دور از تکلف و نثر خشک دانشگاهی) باشد.',
      'جملات بلند و تودرتو را بدون افت دقت منطقیِ استدلال به جملات فارسی کوتاه‌تر و شفاف بشکن.',
      'تمایز دقیق مفاهیم و اصطلاحات تخصصی را حفظ کن و در اولین کاربردِ اصطلاحات کلیدی، معادل انگلیسی آن‌ها را در پرانتز بیاور.',
    ],
  },
  {
    id: 'modern-business',
    label: 'کاربردی، کسب‌وکار و مدرن (استارتاپ، کارآفرینی، اقتصاد و مالی، فناوری)',
    shortLabel: 'کسب‌وکار و مدرن',
    domains: 'کارآفرینی، استارتاپ، مدیریت، اقتصاد و بازار مالی، فناوری، بازاریابی و توسعه فردی',
    guidance: [
      'نثر زنده، مدرن، سرراست و ژورنالیستی با جملات کوتاه و ریتم خواندنی باشد.',
      'از اصطلاحات جاافتاده بازار و اکوسیستم به‌شکل طبیعی استفاده کن و از لحن اداری یا کتابیِ سنگین کاملاً پرهیز کن.',
      'استدلال‌های عددی، روندهای بازار و مثال‌های عملی را شفاف و بدون ابهام منتقل کن.',
    ],
  },
  {
    id: 'narrative',
    label: 'روایی، عمومی و جستار (زندگینامه، تاریخ روایی، جستار، گزارش بلند)',
    shortLabel: 'روایی و عمومی',
    domains: 'زندگینامه، تاریخ روایی، جستارهای اجتماعی و فرهنگی، خاطره‌نگاری، گزارش‌های بلند و آثار عمومی',
    guidance: [
      'نثر داستان‌گو، طبیعی، ملموس و خوش‌خوان باشد و ریتم روایت، طنز و صدای نویسنده حفظ شود.',
      'ظرافت‌های فرهنگی و کنایه‌ها را به‌شکل طبیعی به فارسی برگردان و در صورت نیاز برای ارجاعات بومی یا تاریخی پاورقی کوتاه مترجم اضافه کن.',
    ],
  },
];

export const DEFAULT_BOOK_TRANSLATION_TONE: BookTranslationToneId = 'analytical';

export function getBookTranslationTone(id?: string): BookTranslationToneProfile {
  return (
    BOOK_TRANSLATION_TONES.find((t) => t.id === id) ?? BOOK_TRANSLATION_TONES[0]
  );
}

export interface GitHubWorkspaceProject {
  slug: string;
  /** Ordered list of output markdown paths (00-meta.md, chapters/*.md, index.md, etc.) */
  outputMdPaths: string[];
  /** Uploaded raw source files in workspace/<slug>/sources/ */
  sourcePaths: string[];
  /** Image assets in workspace/<slug>/assets/ */
  assetPaths: string[];
  /** Optional references.json or references.bib */
  refPath?: string;
  /** Path to TASK.md if present */
  taskPath?: string;
  /** Path to glossary.md if present */
  glossaryPath?: string;
  /** Whether TASK.md exists in this project */
  hasTaskFile: boolean;
  /** Every blob path under workspace/<slug>/ (used for full project deletion) */
  allPaths: string[];
}

export interface ProjectFileItem {
  repoPath: string;
  relPath: string;
  category: 'task' | 'glossary' | 'meta' | 'source' | 'chapter' | 'asset' | 'ref';
  isText: boolean;
}

export interface LoadedGitHubProject {
  project: GitHubWorkspaceProject;
  markdown: string;
  bibtex: string;
  images: Array<{ file: File; path: string }>;
}

export interface BookChapterSourceSpec {
  index: number;
  label: string;
  sourceFileName: string;
  targetMdFileName: string;
}

export const DOCLING_BATCH_COMMAND =
  'docling . --to md --image-export-mode referenced --output .';

const CONFIG_STORAGE_KEY = 'mdbook_github_config_v1';

export const DEFAULT_GITHUB_CONFIG: GitHubRepoConfig = {
  owner: 'aref-asadi',
  repo: 'md-book',
  branch: 'main',
  forkOwner: 'contrarianist',
  token: '',
};

export function loadGitHubConfig(): GitHubRepoConfig {
  try {
    const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_GITHUB_CONFIG };
    const parsed = JSON.parse(raw) as Partial<GitHubRepoConfig>;
    return {
      owner: parsed.owner?.trim() || DEFAULT_GITHUB_CONFIG.owner,
      repo: parsed.repo?.trim() || DEFAULT_GITHUB_CONFIG.repo,
      branch: parsed.branch?.trim() || DEFAULT_GITHUB_CONFIG.branch,
      forkOwner: parsed.forkOwner?.trim() || DEFAULT_GITHUB_CONFIG.forkOwner,
      token: parsed.token?.trim() || '',
    };
  } catch {
    return { ...DEFAULT_GITHUB_CONFIG };
  }
}

export function saveGitHubConfig(cfg: GitHubRepoConfig): void {
  localStorage.setItem(
    CONFIG_STORAGE_KEY,
    JSON.stringify({
      owner: cfg.owner.trim() || DEFAULT_GITHUB_CONFIG.owner,
      repo: cfg.repo.trim() || DEFAULT_GITHUB_CONFIG.repo,
      branch: cfg.branch.trim() || DEFAULT_GITHUB_CONFIG.branch,
      forkOwner: cfg.forkOwner.trim() || DEFAULT_GITHUB_CONFIG.forkOwner,
      token: cfg.token.trim(),
    })
  );
}

export function slugifyProjectName(input: string): string {
  const ascii = input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return ascii || `project-${Date.now().toString().slice(-5)}`;
}

export function sanitizeFileName(name: string): string {
  const dotIdx = name.lastIndexOf('.');
  const base = dotIdx > 0 ? name.slice(0, dotIdx) : name;
  const ext = dotIdx > 0 ? name.slice(dotIdx).toLowerCase() : '';
  const cleanBase = base
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return `${cleanBase || 'file'}${ext}`;
}

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * Generates clean, non-duplicated book source & target chapter file names:
 * e.g. `01-single-chapter.md` or `01-single-chapter-en.md` at index 1 ->
 *   sourceFileName: `01-single-chapter-en.md`
 *   targetMdFileName: `01-single-chapter.md`
 */
export function buildBookChapterFileNames(
  index: number,
  originalFileName: string
): { sourceFileName: string; targetMdFileName: string } {
  const sanitized = sanitizeFileName(originalFileName);
  const dotIdx = sanitized.lastIndexOf('.');
  const rawBase = dotIdx > 0 ? sanitized.slice(0, dotIdx) : sanitized;
  const cleanBase =
    rawBase
      .replace(/^\d+[-_.\s]+/, '')
      .replace(/[-_]en$/i, '')
      .replace(/^-+|-+$/g, '') || `ch${pad2(index)}`;
  const prefix = pad2(index);
  return {
    sourceFileName: `${prefix}-${cleanBase}-en.md`,
    targetMdFileName: `${prefix}-${cleanBase}.md`,
  };
}

export function isTextReadablePath(repoPath: string): boolean {
  return /\.(md|markdown|txt|json|bib|csv|tsv|yaml|yml)$/i.test(repoPath);
}

export function listAllProjectFiles(project: GitHubWorkspaceProject): ProjectFileItem[] {
  const prefix = `workspace/${project.slug}/`;
  const strip = (p: string) => (p.startsWith(prefix) ? p.slice(prefix.length) : p);
  const items: ProjectFileItem[] = [];

  if (project.taskPath) {
    items.push({
      repoPath: project.taskPath,
      relPath: strip(project.taskPath),
      category: 'task',
      isText: true,
    });
  }

  if (project.glossaryPath) {
    items.push({
      repoPath: project.glossaryPath,
      relPath: strip(project.glossaryPath),
      category: 'glossary',
      isText: true,
    });
  }

  for (const p of project.outputMdPaths) {
    const rel = strip(p);
    const isMeta = /^(?:00-meta|meta|frontmatter)\.md$/i.test(rel);
    items.push({
      repoPath: p,
      relPath: rel,
      category: isMeta ? 'meta' : 'chapter',
      isText: true,
    });
  }

  for (const p of project.sourcePaths) {
    items.push({
      repoPath: p,
      relPath: strip(p),
      category: 'source',
      isText: isTextReadablePath(p),
    });
  }

  for (const p of project.assetPaths) {
    items.push({
      repoPath: p,
      relPath: strip(p),
      category: 'asset',
      isText: false,
    });
  }

  if (project.refPath) {
    items.push({
      repoPath: project.refPath,
      relPath: strip(project.refPath),
      category: 'ref',
      isText: true,
    });
  }

  return items;
}

export function listProjectTextFiles(project: GitHubWorkspaceProject): ProjectFileItem[] {
  return listAllProjectFiles(project).filter((item) => item.isText);
}

function isExcludedMdFile(fileName: string): boolean {
  const upper = fileName.toUpperCase();
  return (
    upper === 'README.MD' ||
    upper === 'TASK.MD' ||
    upper === 'GLOSSARY.MD' ||
    upper === 'NOTES.MD' ||
    upper.startsWith('PROMPT')
  );
}

export function compareOutputMdPaths(a: string, b: string): number {
  const aBase = (a.split('/').pop() ?? '').toLowerCase();
  const bBase = (b.split('/').pop() ?? '').toLowerCase();
  const priority = (name: string) => {
    if (name === 'index.md' || name === 'main.md') return 0;
    if (/^(?:00|meta|frontmatter)/.test(name)) return 1;
    return 2;
  };
  const pa = priority(aBase);
  const pb = priority(bBase);
  if (pa !== pb) return pa - pb;
  return aBase.localeCompare(bBase, 'en', { numeric: true, sensitivity: 'base' });
}

export function groupTreeEntriesIntoProjects(
  treePaths: string[]
): GitHubWorkspaceProject[] {
  const map = new Map<string, GitHubWorkspaceProject>();

  for (const fullPath of treePaths) {
    if (!fullPath.startsWith('workspace/')) continue;
    const rel = fullPath.slice('workspace/'.length);
    const parts = rel.split('/');
    if (parts.length < 2) continue;

    const slug = parts[0];
    const subParts = parts.slice(1);
    const firstSub = subParts[0].toLowerCase();
    const fileName = subParts[subParts.length - 1];

    let proj = map.get(slug);
    if (!proj) {
      proj = {
        slug,
        outputMdPaths: [],
        sourcePaths: [],
        assetPaths: [],
        hasTaskFile: false,
        allPaths: [],
      };
      map.set(slug, proj);
    }

    proj.allPaths.push(fullPath);

    if (subParts.length === 1 && fileName.toUpperCase() === 'TASK.MD') {
      proj.hasTaskFile = true;
      proj.taskPath = fullPath;
      continue;
    }

    if (subParts.length === 1 && fileName.toUpperCase() === 'GLOSSARY.MD') {
      proj.glossaryPath = fullPath;
      continue;
    }

    if (firstSub === 'sources') {
      if (fileName !== '.gitkeep') proj.sourcePaths.push(fullPath);
      continue;
    }

    if (firstSub === 'assets' && /\.(png|jpe?g|webp|gif|bmp)$/i.test(fileName)) {
      proj.assetPaths.push(fullPath);
      continue;
    }

    if (/\.(json|bib)$/i.test(fileName) && subParts.length === 1) {
      proj.refPath = fullPath;
      continue;
    }

    if (fileName.toLowerCase().endsWith('.md') && !isExcludedMdFile(fileName)) {
      proj.outputMdPaths.push(fullPath);
    }
  }

  return Array.from(map.values())
    .map((p) => ({
      ...p,
      outputMdPaths: [...p.outputMdPaths].sort(compareOutputMdPaths),
      sourcePaths: [...p.sourcePaths].sort((a, b) =>
        a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' })
      ),
      assetPaths: [...p.assetPaths].sort((a, b) =>
        a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' })
      ),
      allPaths: [...p.allPaths].sort((a, b) => a.localeCompare(b, 'en')),
    }))
    .sort((a, b) => a.slug.localeCompare(b.slug, 'en'));
}

function buildHeaders(cfg: GitHubRepoConfig, json = false): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
  };
  if (cfg.token) {
    headers.Authorization = `Bearer ${cfg.token}`;
  }
  if (json) {
    headers['Content-Type'] = 'application/json';
  }
  return headers;
}

function encodeRepoPath(repoPath: string): string {
  return repoPath
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function utf8ToBase64(text: string): string {
  return bytesToBase64(new TextEncoder().encode(text));
}

function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/\s+/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function inferMime(fileName: string): string {
  const ext = fileName.toLowerCase().split('.').pop();
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'gif') return 'image/gif';
  if (ext === 'bmp') return 'image/bmp';
  return 'image/jpeg';
}

export async function listGitHubWorkspaceProjects(
  cfg: GitHubRepoConfig
): Promise<GitHubWorkspaceProject[]> {
  const url = `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(
    cfg.repo
  )}/git/trees/${encodeURIComponent(cfg.branch)}?recursive=1`;

  const resp = await fetch(url, {
    headers: buildHeaders(cfg),
    cache: 'no-store',
  });
  if (!resp.ok) {
    if (resp.status === 404) {
      throw new Error('ریپو یا شاخه در گیت‌هاب پیدا نشد (برای ریپو خصوصی، توکن را وارد کنید).');
    }
    if (resp.status === 401 || resp.status === 403) {
      throw new Error('دسترسی به GitHub API رد شد؛ توکن دسترسی (Fine-Grained Token) را بررسی کنید.');
    }
    throw new Error(`خطا در خواندن لیست پروژه‌ها از گیت‌هاب (HTTP ${resp.status}).`);
  }

  const data = (await resp.json()) as {
    tree?: Array<{ path: string; type: string }>;
  };
  const blobPaths = (data.tree ?? [])
    .filter((item) => item.type === 'blob')
    .map((item) => item.path);

  return groupTreeEntriesIntoProjects(blobPaths);
}

async function fetchGitHubFileBytes(cfg: GitHubRepoConfig, repoPath: string): Promise<Uint8Array> {
  const url = `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(
    cfg.repo
  )}/contents/${encodeRepoPath(repoPath)}?ref=${encodeURIComponent(cfg.branch)}`;

  const resp = await fetch(url, {
    headers: buildHeaders(cfg),
    cache: 'no-store',
  });
  if (!resp.ok) {
    throw new Error(`خطا در دریافت فایل ${repoPath} از گیت‌هاب (HTTP ${resp.status}).`);
  }
  const data = (await resp.json()) as {
    sha?: string;
    content?: string;
    encoding?: string;
    download_url?: string;
  };
  if (data.content && data.encoding === 'base64') {
    const decoded = base64ToBytes(data.content);
    if (decoded.length > 0) return decoded;
  }

  // GitHub Contents API omits `content` for files > 1 MB (e.g. cover images).
  // Use the CORS-safe Git Blobs API (supports up to 100 MB on public & private repos).
  if (data.sha) {
    const blobUrl = `https://api.github.com/repos/${encodeURIComponent(
      cfg.owner
    )}/${encodeURIComponent(cfg.repo)}/git/blobs/${encodeURIComponent(data.sha)}`;
    const blobResp = await fetch(blobUrl, {
      headers: buildHeaders(cfg),
      cache: 'no-store',
    });
    if (blobResp.ok) {
      const blobData = (await blobResp.json()) as { content?: string; encoding?: string };
      if (blobData.content && blobData.encoding === 'base64') {
        const decoded = base64ToBytes(blobData.content);
        if (decoded.length > 0) return decoded;
      }
    }
  }

  if (data.download_url) {
    const rawResp = await fetch(data.download_url, { cache: 'no-store' });
    if (rawResp.ok) {
      const arr = new Uint8Array(await rawResp.arrayBuffer());
      if (arr.length > 0) return arr;
    }
  }

  throw new Error(`محتوای فایل ${repoPath} از گیت‌هاب دریافت نشد.`);
}

export async function fetchGitHubFileText(
  cfg: GitHubRepoConfig,
  repoPath: string
): Promise<string> {
  const bytes = await fetchGitHubFileBytes(cfg, repoPath);
  return new TextDecoder('utf-8').decode(bytes);
}

export async function loadGitHubWorkspaceProject(
  cfg: GitHubRepoConfig,
  project: GitHubWorkspaceProject
): Promise<LoadedGitHubProject> {
  if (project.outputMdPaths.length === 0) {
    throw new Error(
      `هنوز هیچ فایل خروجی Markdown برای پروژه «${project.slug}» در گیت‌هاب ثبت نشده است.`
    );
  }

  const decoder = new TextDecoder('utf-8');
  const chunks: string[] = [];
  for (const mdPath of project.outputMdPaths) {
    const bytes = await fetchGitHubFileBytes(cfg, mdPath);
    const text = decoder.decode(bytes).trim();
    if (text) chunks.push(text);
  }
  const markdown = chunks.join('\n\n') + '\n';

  let bibtex = '';
  if (project.refPath) {
    const refBytes = await fetchGitHubFileBytes(cfg, project.refPath);
    bibtex = decoder.decode(refBytes);
  }

  const prefix = `workspace/${project.slug}/`;
  const images: Array<{ file: File; path: string }> = [];
  for (const assetPath of project.assetPaths) {
    try {
      const bytes = await fetchGitHubFileBytes(cfg, assetPath);
      const relPath = assetPath.startsWith(prefix) ? assetPath.slice(prefix.length) : assetPath;
      const fileName = relPath.split('/').pop() || 'image.png';
      const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
      const file = new File([ab], fileName, { type: inferMime(fileName) });
      images.push({ file, path: relPath });
    } catch (err) {
      console.warn(`[GitHubWorkspace] Failed to fetch asset ${assetPath}:`, err);
    }
  }

  return { project, markdown, bibtex, images };
}

export async function uploadFileToGitHub(
  cfg: GitHubRepoConfig,
  repoPath: string,
  content: string | ArrayBuffer,
  commitMessage: string
): Promise<void> {
  if (!cfg.token) {
    throw new Error('برای آپلود فایل در گیت‌هاب، ابتدا Fine-Grained Token را در تب «اتصال به گیت‌هاب» ذخیره کنید.');
  }

  const url = `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(
    cfg.repo
  )}/contents/${encodeRepoPath(repoPath)}`;

  // Check if file already exists to get its SHA for updating
  let existingSha: string | undefined;
  const checkResp = await fetch(`${url}?ref=${encodeURIComponent(cfg.branch)}`, {
    headers: buildHeaders(cfg),
    cache: 'no-store',
  });
  if (checkResp.ok) {
    const existing = (await checkResp.json()) as { sha?: string };
    existingSha = existing.sha;
  }

  const contentBase64 =
    typeof content === 'string' ? utf8ToBase64(content) : bytesToBase64(new Uint8Array(content));

  const body: Record<string, string> = {
    message: commitMessage,
    content: contentBase64,
    branch: cfg.branch,
  };
  if (existingSha) {
    body.sha = existingSha;
  }

  const putResp = await fetch(url, {
    method: 'PUT',
    headers: buildHeaders(cfg, true),
    body: JSON.stringify(body),
  });
  if (!putResp.ok) {
    const errText = await putResp.text().catch(() => '');
    throw new Error(`خطا در ثبت ${repoPath} در گیت‌هاب (HTTP ${putResp.status}): ${errText.slice(0, 160)}`);
  }
}

export async function deleteFileFromGitHub(
  cfg: GitHubRepoConfig,
  repoPath: string,
  commitMessage: string
): Promise<void> {
  if (!cfg.token) {
    throw new Error('برای حذف فایل در گیت‌هاب، ابتدا Fine-Grained Token را در تب «اتصال به گیت‌هاب» ذخیره کنید.');
  }

  const url = `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(
    cfg.repo
  )}/contents/${encodeRepoPath(repoPath)}`;

  const checkResp = await fetch(`${url}?ref=${encodeURIComponent(cfg.branch)}`, {
    headers: buildHeaders(cfg),
    cache: 'no-store',
  });
  if (!checkResp.ok) {
    throw new Error(`فایل ${repoPath} روی گیت‌هاب پیدا نشد (HTTP ${checkResp.status}).`);
  }
  const existing = (await checkResp.json()) as { sha?: string };
  if (!existing.sha) {
    throw new Error(`شناسه SHA برای حذف فایل ${repoPath} یافت نشد.`);
  }

  const delResp = await fetch(url, {
    method: 'DELETE',
    headers: buildHeaders(cfg, true),
    body: JSON.stringify({
      message: commitMessage,
      sha: existing.sha,
      branch: cfg.branch,
    }),
  });
  if (!delResp.ok) {
    const errText = await delResp.text().catch(() => '');
    throw new Error(`خطا در حذف ${repoPath} از گیت‌هاب (HTTP ${delResp.status}): ${errText.slice(0, 160)}`);
  }
}

export async function deleteProjectFromGitHub(
  cfg: GitHubRepoConfig,
  project: GitHubWorkspaceProject,
  onProgress?: (done: number, total: number, path: string) => void
): Promise<number> {
  if (!cfg.token) {
    throw new Error('برای حذف پروژه از گیت‌هاب، ابتدا Fine-Grained Token را در تب «اتصال به گیت‌هاب» ذخیره کنید.');
  }
  const paths =
    project.allPaths.length > 0
      ? project.allPaths
      : listAllProjectFiles(project).map((f) => f.repoPath);

  for (let i = 0; i < paths.length; i++) {
    const p = paths[i];
    onProgress?.(i + 1, paths.length, p);
    await deleteFileFromGitHub(
      cfg,
      p,
      `chore(workspace): delete project ${project.slug} (${i + 1}/${paths.length})`
    );
  }
  return paths.length;
}

function parseSimpleMetaFrontmatter(metaMd: string | null): {
  preset?: string;
  title?: string;
  author?: string;
  translationTone?: BookTranslationToneId;
} {
  if (!metaMd) return {};
  const match = metaMd.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return {};
  const out: {
    preset?: string;
    title?: string;
    author?: string;
    translationTone?: BookTranslationToneId;
  } = {};
  for (const rawLine of match[1].split(/\r?\n/)) {
    const idx = rawLine.indexOf(':');
    if (idx <= 0) continue;
    const key = rawLine.slice(0, idx).trim().toLowerCase();
    const val = rawLine
      .slice(idx + 1)
      .trim()
      .replace(/^["']|["']$/g, '');
    if (key === 'preset') out.preset = val;
    if (key === 'title') out.title = val;
    if (key === 'author') out.author = val;
    if (key === 'translation_tone') {
      const matched = BOOK_TRANSLATION_TONES.find((t) => t.id === val);
      if (matched) out.translationTone = matched.id;
    }
  }
  return out;
}

/**
 * Pure helper that builds an up-to-date TASK.md directly from an existing project's
 * live files (`sources/`, `assets/`) and optional `00-meta.md` content.
 */
export function buildTaskMdFromExistingProject(
  project: GitHubWorkspaceProject,
  metaContent: string | null,
  repoCfg: Pick<GitHubRepoConfig, 'owner' | 'repo' | 'forkOwner' | 'branch'>,
  toneOverride?: BookTranslationToneId
): string {
  const meta = parseSimpleMetaFrontmatter(metaContent);
  const sourcesPrefix = `workspace/${project.slug}/sources/`;
  const assetsPrefix = `workspace/${project.slug}/assets/`;

  const relSources = project.sourcePaths.map((p) =>
    p.startsWith(sourcesPrefix) ? p.slice(sourcesPrefix.length) : p.split('/').pop() || p
  );
  const assetFileNames = project.assetPaths
    .map((p) => (p.startsWith(assetsPrefix) ? p.slice(assetsPrefix.length) : p.split('/').pop() || p))
    .filter((name) => !/^cover\./i.test(name));

  const isResearch =
    meta.preset === 'academic-alborz-thesis' ||
    relSources.some((s) => /^proposal\./i.test(s) || s.startsWith('materials/'));

  if (isResearch) {
    const proposalFileName =
      relSources.find((s) => /^proposal\./i.test(s)) ||
      relSources.find((s) => !s.includes('/'));
    const materialFileNames = relSources
      .filter((s) => s.startsWith('materials/'))
      .map((s) => s.slice('materials/'.length));

    return buildResearchTaskMd({
      slug: project.slug,
      proposalFileName,
      materialFileNames,
      assetFileNames,
      repoCfg,
    });
  }

  const chapters: BookChapterSourceSpec[] = relSources.map((srcName, idx) => {
    const withoutExt = srcName.replace(/\.[^.]+$/, '');
    const targetBase = withoutExt.replace(/[-_]en$/i, '');
    const targetMdFileName = `${targetBase}.md`;
    const label =
      targetBase
        .replace(/^\d+[-_.\s]+/, '')
        .replace(/[-_]+/g, ' ')
        .trim() || `بخش ${idx + 1}`;
    return {
      index: idx + 1,
      label,
      sourceFileName: srcName,
      targetMdFileName,
    };
  });

  return buildBookTaskMd({
    slug: project.slug,
    title: meta.title || project.slug,
    author: meta.author,
    translationTone: toneOverride ?? meta.translationTone ?? DEFAULT_BOOK_TRANSLATION_TONE,
    chapters,
    assetFileNames,
    repoCfg,
  });
}

export async function regenerateProjectTaskMd(
  cfg: GitHubRepoConfig,
  project: GitHubWorkspaceProject,
  toneOverride?: BookTranslationToneId
): Promise<string> {
  if (!cfg.token) {
    throw new Error('برای به‌روزرسانی TASK.md در گیت‌هاب، ابتدا Fine-Grained Token را در تب «اتصال به گیت‌هاب» ذخیره کنید.');
  }

  const metaPath = project.outputMdPaths.find((p) => /\/00-meta\.md$/i.test(p));
  let metaContent: string | null = null;
  if (metaPath) {
    try {
      metaContent = await fetchGitHubFileText(cfg, metaPath);
    } catch {
      metaContent = null;
    }
  }

  const nextTaskMd = buildTaskMdFromExistingProject(project, metaContent, cfg, toneOverride);
  await uploadFileToGitHub(
    cfg,
    `workspace/${project.slug}/TASK.md`,
    nextTaskMd,
    `chore(workspace): update TASK.md for ${project.slug}`
  );
  return nextTaskMd;
}

export function buildBookMetaMd(opts: {
  title: string;
  subtitle?: string;
  author?: string;
  year?: string;
  coverAssetPath?: string;
  translationTone?: BookTranslationToneId;
}): string {
  const lines = [
    '---',
    'preset: book-startuplab-editorial',
    `title: ${opts.title.trim()}`,
  ];
  if (opts.subtitle?.trim()) lines.push(`subtitle: ${opts.subtitle.trim()}`);
  if (opts.author?.trim()) lines.push(`author: ${opts.author.trim()}`);
  lines.push('publisher: پاب‌لب', `year: ${opts.year?.trim() || '۱۴۰۵'}`);
  if (opts.translationTone) {
    lines.push(`translation_tone: ${opts.translationTone}`);
  }
  if (opts.coverAssetPath) {
    lines.push(`cover_image: ${opts.coverAssetPath}`, 'cover_full_image: true');
  }
  lines.push('toc: true', '---', '');
  lines.push(
    ':::colophon',
    'تهیه، ویراست و صفحه‌آرایی: عارف اسدی (aref@startuplab.site)',
    'وب‌سایت: www.startuplab.site | کانال تلگرام: @startuplabinternational',
    ':::',
    ''
  );
  return lines.join('\n');
}

export function buildBookTaskMd(opts: {
  slug: string;
  title: string;
  author?: string;
  translationTone?: BookTranslationToneId;
  chapters: BookChapterSourceSpec[];
  assetFileNames?: string[];
  notes?: string;
  repoCfg?: Pick<GitHubRepoConfig, 'owner' | 'repo' | 'forkOwner' | 'branch'>;
}): string {
  const tone = getBookTranslationTone(opts.translationTone);
  const chapterRows =
    opts.chapters.length > 0
      ? opts.chapters
          .map(
            (ch) =>
              `| ${pad2(ch.index)} | ${ch.label} | \`sources/${ch.sourceFileName}\` | \`chapters/${ch.targetMdFileName}\` |`
          )
          .join('\n')
      : '| 01 | کل کتاب | `sources/01-chapter-en.md` | `chapters/01-chapter.md` |';

  const assetsSection =
    opts.assetFileNames && opts.assetFileNames.length > 0
      ? `\n## تصاویر استخراج‌شده در \`assets/\`\n${opts.assetFileNames
          .map((f) => `- \`assets/${f}\``)
          .join('\n')}\n`
      : '';

  const upstream = opts.repoCfg ? `${opts.repoCfg.owner}/${opts.repoCfg.repo}` : 'aref-asadi/md-book';
  const fork = opts.repoCfg ? `${opts.repoCfg.forkOwner}/${opts.repoCfg.repo}` : 'contrarianist/md-book';

  return [
    `# مأموریت پروژه ترجمه کتاب: ${opts.title}`,
    '',
    `- **مسیر پروژه (محدوده مجاز تغییرات):** فقط \`workspace/${opts.slug}/\``,
    opts.author?.trim() ? `- **نویسنده:** ${opts.author.trim()}` : '',
    `- **پروفایل لحن انتخاب‌شده:** ${tone.label}`,
    '- **هدف:** ترجمه **کامل، انسانی و بدون هیچ‌گونه حذفیات** از تمام فایل‌های منبع Markdown (متن اصلی انگلیسی در `sources/`) به فارسی روان و تولید فایل‌های Markdown آماده صفحه‌آرایی برای موتور `md-book` (قالب پاب‌لب).',
    opts.notes?.trim() ? `- **توضیحات تکمیلی:** ${opts.notes.trim()}` : '',
    '',
    '## اصول ثابت کیفیت ترجمه (بسیار مهم)',
    '- **کامل و بدون حذفیات:** هیچ جمله، مثال، قید، استدلال یا پاورقی را حذف یا خلاصه نکن.',
    '- **قابل‌فهم در اولین خوانش:** جملات طولانی و پیچیده انگلیسی را به جملات فارسی کوتاه‌تر، ساده‌تر و روشن تبدیل کن تا مخاطب بدون نیاز به دوباره‌خوانی منظور را کامل بفهمد.',
    '- **نثر طبیعی انسانی (پرهیز از ترجمه‌زدگی):** از ساختارهای مجهول و خشکِ ترجمه‌زده (مثل «توسط X انجام شد»، «مورد بررسی قرار گرفت»، «دارای اهمیت می‌باشد») پرهیز کن، نیم‌فاصله استاندارد فارسی (مثل «می‌شود»، «نمی‌تواند»، «کتاب‌ها») را رعایت کن و از افعال و ترکیب‌های طبیعی فارسی استفاده کن.',
    '- **واژه‌نامه یکپارچه (`glossary.md`):** معادل فارسیِ اصطلاحات کلیدی کتاب را در `glossary.md` ثبت کن و در تمام فصل‌ها دقیقاً از همان معادل‌ها استفاده کن.',
    '',
    `## راهنمای لحن این کتاب (${tone.shortLabel})`,
    ...tone.guidance.map((line) => `- ${line}`),
    '',
    '## نقشه فایل‌های منبع و خروجی',
    '> **قرارداد نام‌گذاری و ملاک نهایی:** تمام فایل‌های ورودی در `sources/` به فرمت Markdown (`.md`) و با پسوند `-en.md` هستند (مثل `sources/01-single-chapter-en.md`). خروجی ترجمه‌شده هر فایل باید با همان نام و بدون `-en` در پوشه `chapters/` ذخیره شود (مثل `chapters/01-single-chapter.md`). فایل‌های واقعی موجود در `sources/` در لحظه اجرا ملاک نهایی هستند.',
    '',
    '| ردیف | عنوان بخش/فصل | فایل منبع انگلیسی (`.md`) | فایل خروجی فارسی (`.md`) |',
    '|---|---|---|---|',
    chapterRows,
    assetsSection,
    '## قرارداد خروجی برای موتور `md-book` (قالب پاب‌لب)',
    '- **فایل `00-meta.md` کاملاً قفل و نهایی است:** به هیچ وجه `00-meta.md` را ویرایش، بازنویسی یا حذف نکن. تغییرات تو فقط باید در `chapters/*.md` و `glossary.md` باشد.',
    '- داخل فایل‌های `chapters/` هیچ YAML Frontmatter نگذار؛ تمام فایل‌های داخل `chapters/` به‌صورت خودکار و به ترتیب عددی در اپلیکیشن به هم متصل می‌شوند.',
    '- **سلسله‌مراتب تیترها:** اگر کتاب بخش‌بندی (Part) دارد، جداکننده بخش با `:::part بخش اول` (بدون `#` داخل بلوک)، پیشگفتار/پیوست با `#` و عنوان هر فصل با `## فصل اول` (و خط بعد عنوان فصل) باشد. **اگر کتاب بدون بخش‌بندی (Part) یا یک جستار/کتابچه تک‌فصلی است، عنوان اصلی یا عنوان هر فصل را حتماً با `#` (`Heading 1`) بنویس** تا هم در فهرست مطالب و هم در سرصفحه (Header) صفحات نمایش داده شود. زیرعنوان‌های داخل متن همیشه با `###` (راست‌چین و خارج از فهرست مطالب) باشند.',
    '- **بلوک‌ها و المان‌ها:** نقل‌قول آغاز فصل با `:::epigraph`، نقل‌قول داخل متن با `>`، جداکننده صحنه با `---`، جدول با سینتکس استاندارد Markdown (و در صورت داشتن عنوان، یک خط قبلش `جدول: عنوان`)، و پاورقی‌ها با پیشوند شماره فصل (مثل `[^c1-1]`) تا بین فایل‌ها تداخل نکنند.',
    '- **تصاویر:** تصاویر استخراج‌شده در `assets/` قرار دارند؛ مسیرهای تصویر موجود در فایل‌های منبع را به `![توضیح فارسی](assets/file.png)` اصلاح و ترجمه کن (پیشوند «شکل ۱-۱» خودکار ساخته می‌شود).',
    '',
    '## گردش کار گیت و محدوده تغییرات',
    `- **محدوده مجاز:** هیچ فایلی خارج از \`workspace/${opts.slug}/\` را تغییر نده و به \`00-meta.md\` و فایل‌های \`sources/\` دست نزن.`,
    `- خروجی‌ها را تیکه‌تیکه (فصل‌به‌فصل) روی ریپوی فورک (\`${fork}\`) ثبت و مرج کن، و در پایان یک **Pull Request** به مخزن اصلی (\`${upstream}\`) ارسال کن.`,
    '',
  ]
    .filter((line) => line !== undefined)
    .join('\n');
}

export function buildResearchMetaMd(opts: { slug: string }): string {
  return [
    '---',
    'preset: academic-alborz-thesis',
    `title: ${opts.slug}`,
    'bismillah: true',
    'toc: true',
    'lot: auto',
    'lof: auto',
    'loc: auto',
    '---',
    '',
    ':::abstract',
    '(توسط ایجنت بر اساس پروپوزال و یافته‌های نهایی تکمیل شود.)',
    'کلیدواژه‌ها: ...',
    ':::',
    '',
  ].join('\n');
}

export function buildResearchTaskMd(opts: {
  slug: string;
  proposalFileName?: string;
  materialFileNames: string[];
  assetFileNames?: string[];
  notes?: string;
  repoCfg?: Pick<GitHubRepoConfig, 'owner' | 'repo' | 'forkOwner' | 'branch'>;
}): string {
  const proposalLine = opts.proposalFileName
    ? `- \`sources/${opts.proposalFileName}\``
    : '- (فایل Markdown پروپوزال در پوشه `sources/` قرار دارد.)';

  const materialsList =
    opts.materialFileNames.length > 0
      ? opts.materialFileNames.map((f) => `- \`sources/materials/${f}\``).join('\n')
      : '- (در صورت وجود، فایل‌های متنی/داده در `sources/materials/` قرار دارند.)';

  const assetsSection =
    opts.assetFileNames && opts.assetFileNames.length > 0
      ? `\n### ۳. تصاویر و نمودارهای استخراج‌شده (\`assets/\`)\n${opts.assetFileNames
          .map((f) => `- \`assets/${f}\``)
          .join('\n')}\n`
      : '';

  const upstream = opts.repoCfg ? `${opts.repoCfg.owner}/${opts.repoCfg.repo}` : 'aref-asadi/md-book';
  const fork = opts.repoCfg ? `${opts.repoCfg.forkOwner}/${opts.repoCfg.repo}` : 'contrarianist/md-book';

  return [
    `# مأموریت نگارش گزارش پایان‌نامه: ${opts.slug}`,
    '',
    `- **مسیر پروژه (محدوده مجاز تغییرات):** فقط \`workspace/${opts.slug}/\``,
    '- **هدف:** نگارش کامل، علمی و یکپارچه گزارش پایان‌نامه (مطابق استاندارد دانشگاه علوم پزشکی البرز) صرفاً بر اساس **فایل پروپوزال** و **متریال‌ها/خروجی‌های پژوهش** (فایل‌های Markdown در `sources/`)، به همراه Deep Research برای بسط علمی و به‌روزرسانی مستندات.',
    opts.notes?.trim() ? `- **توضیحات تکمیلی:** ${opts.notes.trim()}` : '',
    '',
    '## ورودی‌های پروژه',
    '> **ملاک نهایی:** تمام فایل‌های Markdown/متنی موجود در `sources/` و تصاویر موجود در `assets/` در لحظه اجرا ملاک هستند.',
    '',
    '### ۱. فایل پروپوزال پژوهش',
    proposalLine,
    '',
    '### ۲. متریال‌ها، داده‌ها و خروجی‌های نتایج',
    materialsList,
    assetsSection,
    '## نقشه تولید بخش‌ها (تیکه‌تیکه در پوشه `chapters/`)',
    '- **`00-meta.md`:** تمام اطلاعات شناسنامه‌ای (عنوان فارسی و انگلیسی، نویسنده، دانشگاه، دانشکده، مقطع، استاد راهنما و مشاور، سال) را از روی فایل پروپوزال استخراج و جایگزین کن؛ صفحات مقدماتی (`:::declaration`، `:::copyright`، `:::abstract`، `:::abbreviations`) را تکمیل کن.',
    '- **`chapters/01-introduction.md` (`# فصل اول: کلیات و بیان مسئله`):** تماماً از روی پروپوزال بسط داده شود.',
    '- **`chapters/02-literature-review.md` (`# فصل دوم: مرور متون و پیشینه پژوهش`):** تماماً از روی پروپوزال و با پژوهش عمیق (Deep Research) بسط داده شود.',
    '- **`chapters/03-methodology.md` (`# فصل سوم: مواد و روش‌ها`):** چارچوب اصلی از روی پروپوزال بسط داده شود و جزئیات اجرایی/آنالیزهای واقعی از روی فایل‌های `sources/materials/` تکمیل گردد.',
    '- **`chapters/04-results.md` (`# فصل چهارم: یافته‌ها`):** به‌طور کامل بر اساس متریال‌ها، داده‌ها، جداول و نمودارهای `sources/materials/` و `assets/` نگارش شود.',
    '- **`chapters/05-discussion-conclusion.md` (`# فصل پنجم: بحث و نتیجه‌گیری`):** به‌طور کامل بر اساس مقایسه یافته‌های فصل ۴ با مقالات و پیشینه پژوهش نگارش شود.',
    '- **`chapters/99-english-back.md`:** در صورت وجود مشخصات انگلیسی در پروپوزال، `:::english-declaration` و `:::english-abstract` را اضافه کن.',
    '',
    '## یکپارچگی منابع و قرارداد خروجی `md-book`',
    '- **یکپارچگی منابع (بسیار مهم):** تمام کلیدهای استناد در تمام فصول (`[@authorYear]`) باید به یک منبع واحد و یکپارچه در فایل **`references.json`** (آرایه JSON با فیلدهای `key, type, author, title, journal, year, volume, pages, doi`) متصل باشند تا شماره‌گذاری Vancouver در کل پایان‌نامه بدون تکرار و تعارض تولید شود. در تمام فصول از تکرار یک منبع با دو کلید متفاوت خودداری کن.',
    '- داخل فایل‌های `chapters/` هیچ YAML Frontmatter نگذار و اول زیرتیترها (`##`، `###`، `####`) شماره دستی ننویس.',
    '- جداول: یک خط قبل از جدول `جدول: عنوان جدول {#tbl:id}` (برای جدول انگلیسی/عریض `{#tbl:id ltr compact}`) و ارجاع در متن `[@tbl:id]`.',
    '- شکل‌ها و نمودارها: از فایل‌های موجود در `assets/` با `![عنوان شکل](assets/fig1.png)` یا `![نمودار: عنوان نمودار](assets/chart1.png)` استفاده کن.',
    '- فرمول‌های مستقل: با `$$ ... $$` (LaTeX استاندارد).',
    '',
    '## گردش کار گیت و محدوده تغییرات',
    `- **محدوده مجاز:** هیچ فایلی خارج از \`workspace/${opts.slug}/\` را تغییر نده.`,
    `- خروجی‌ها را تیکه‌تیکه (فصل‌به‌فصل) روی ریپوی فورک (\`${fork}\`) ثبت و مرج کن، و پس از تکمیل کل پروژه یک **Pull Request** به مخزن اصلی (\`${upstream}\`) ارسال کن.`,
    '',
  ]
    .filter((line) => line !== undefined)
    .join('\n');
}

export function buildShortAgentPrompt(cfg: GitHubRepoConfig, slug: string): string {
  const fork = `${cfg.forkOwner}/${cfg.repo}`;
  const upstream = `${cfg.owner}/${cfg.repo}`;
  return `به ریپوی فورک‌شده ${fork} (شاخه ${cfg.branch}) متصل شو و وارد دایرکتوری workspace/${slug}/ شو. فایل workspace/${slug}/TASK.md را بخوان و مأموریت را تیکه‌تیکه اجرا کن. فقط داخل workspace/${slug}/ تغییر بده (در پروژه‌های کتاب به 00-meta.md دست نزن)، کار را در فورک مرج کن و در پایان یک Pull Request به مخزن اصلی ${upstream} ارسال کن.`;
}
