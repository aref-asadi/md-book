export interface GitHubRepoConfig {
  owner: string;
  repo: string;
  branch: string;
  token: string;
}

export type WorkspaceProjectKind = 'book' | 'research';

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
  /** Whether TASK.md exists in this project */
  hasTaskFile: boolean;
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

const CONFIG_STORAGE_KEY = 'mdbook_github_config_v1';

export const DEFAULT_GITHUB_CONFIG: GitHubRepoConfig = {
  owner: 'aref-asadi',
  repo: 'md-book',
  branch: 'main',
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

function isExcludedMdFile(fileName: string): boolean {
  const upper = fileName.toUpperCase();
  return (
    upper === 'README.MD' ||
    upper === 'TASK.MD' ||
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
      };
      map.set(slug, proj);
    }

    if (subParts.length === 1 && fileName.toUpperCase() === 'TASK.MD') {
      proj.hasTaskFile = true;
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
    content?: string;
    encoding?: string;
    download_url?: string;
  };
  if (data.content && data.encoding === 'base64') {
    return base64ToBytes(data.content);
  }
  if (data.download_url) {
    const rawResp = await fetch(data.download_url, { cache: 'no-store' });
    if (rawResp.ok) {
      return new Uint8Array(await rawResp.arrayBuffer());
    }
  }
  return new Uint8Array();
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

export function buildBookMetaMd(opts: {
  title: string;
  subtitle?: string;
  author?: string;
  year?: string;
  coverAssetPath?: string;
}): string {
  const lines = [
    '---',
    'preset: book-startuplab-editorial',
    `title: ${opts.title.trim()}`,
  ];
  if (opts.subtitle?.trim()) lines.push(`subtitle: ${opts.subtitle.trim()}`);
  if (opts.author?.trim()) lines.push(`author: ${opts.author.trim()}`);
  lines.push('publisher: پاب‌لب', `year: ${opts.year?.trim() || '۱۴۰۵'}`);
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
  chapters: BookChapterSourceSpec[];
  notes?: string;
}): string {
  const chapterRows =
    opts.chapters.length > 0
      ? opts.chapters
          .map(
            (ch) =>
              `| ${pad2(ch.index)} | ${ch.label} | \`sources/${ch.sourceFileName}\` | \`chapters/${ch.targetMdFileName}\` |`
          )
          .join('\n')
      : '| 01 | کل کتاب | `sources/` | `chapters/01-ch01.md` و فصل‌های بعدی |';

  return [
    `# مأموریت پروژه ترجمه کتاب: ${opts.title}`,
    '',
    `- **مسیر پروژه:** \`workspace/${opts.slug}/\``,
    opts.author?.trim() ? `- **نویسنده:** ${opts.author.trim()}` : '',
    '- **هدف:** ترجمه کامل، روان و وفادارِ تمام فایل‌های منبع داخل `sources/` به فارسی (بدون هیچ‌گونه حذف یا خلاصه‌سازی) و تولید فایل‌های Markdown آماده صفحه‌آرایی برای موتور `md-book` (قالب پاب‌لب).',
    opts.notes?.trim() ? `- **توضیحات تکمیلی کاربر:** ${opts.notes.trim()}` : '',
    '',
    '## نقشه فایل‌های منبع و خروجی',
    '',
    '| ردیف | عنوان بخش/فصل | فایل منبع | فایل خروجی پیشنهادی |',
    '|---|---|---|---|',
    chapterRows,
    '',
    '## قرارداد خروجی برای موتور `md-book` (قالب پاب‌لب)',
    '- `00-meta.md` از قبل آماده شده است؛ در صورت نیاز تقدیم‌نامه (`:::dedication`) یا زیرعنوان را در آن تکمیل کن. داخل فایل‌های `chapters/` هیچ YAML Frontmatter نگذار.',
    '- تمام فایل‌های داخل `chapters/` به‌صورت خودکار و به ترتیب عددی در اپلیکیشن به هم متصل می‌شوند.',
    '- **سلسله‌مراتب تیترها:** جداکننده بخش با `:::part بخش اول` (بدون `#` داخل بلوک)؛ پیشگفتار/پیوست با `#`؛ عنوان فصل با `## فصل اول` و خط بعد عنوان فصل؛ زیرعنوان‌های داخل متن با `###` (راست‌چین و خارج از فهرست مطالب).',
    '- **بلوک‌ها و المان‌ها:** نقل‌قول آغاز فصل با `:::epigraph`، نقل‌قول داخل متن با `>`، جداکننده صحنه با `---`، جدول با سینتکس استاندارد Markdown (و در صورت داشتن عنوان، یک خط قبلش `جدول: عنوان`)، و پاورقی‌ها با پیشوند شماره فصل (مثل `[^c1-1]`) تا بین فایل‌ها تداخل نکنند.',
    '- **تصاویر:** در صورت وجود نمودار یا عکس داخل فایل‌های منبع، آن‌ها را در `assets/` استخراج کن و با `![توضیح فارسی](assets/file.png)` ارجاع بده (پیشوند «شکل ۱» خودکار ساخته می‌شود).',
    '- روش اجرا، ابزارهای استخراج و ترتیب انجام فصل‌ها به تشخیص خودت است؛ کیفیت ترجمه، کامل بودن متن و رعایت دقیق قرارداد خروجی اولویت اصلی است.',
    '',
  ]
    .filter((line) => line !== undefined)
    .join('\n');
}

export function buildResearchMetaMd(opts: {
  title: string;
  author?: string;
  university?: string;
  faculty?: string;
  degree?: string;
  supervisor?: string;
  year?: string;
}): string {
  const lines = [
    '---',
    'preset: academic-alborz-thesis',
    `title: ${opts.title.trim()}`,
  ];
  if (opts.author?.trim()) lines.push(`author: ${opts.author.trim()}`);
  lines.push(`year: ${opts.year?.trim() || '۱۴۰۵'}`);
  if (opts.university?.trim()) lines.push(`university: ${opts.university.trim()}`);
  if (opts.faculty?.trim()) lines.push(`faculty: ${opts.faculty.trim()}`);
  if (opts.degree?.trim()) lines.push(`degree: ${opts.degree.trim()}`);
  if (opts.supervisor?.trim()) lines.push(`supervisor: ${opts.supervisor.trim()}`);
  lines.push('bismillah: true', 'toc: true', 'lot: auto', 'lof: auto', 'loc: auto', '---', '');
  lines.push(
    ':::abstract',
    '(چکیده فارسی پژوهش پس از تکمیل فصل‌ها در اینجا قرار می‌گیرد.)',
    'کلیدواژه‌ها: ...',
    ':::',
    ''
  );
  return lines.join('\n');
}

export function buildResearchTaskMd(opts: {
  slug: string;
  title: string;
  researchBrief?: string;
  sourceFileNames: string[];
}): string {
  const sourcesList =
    opts.sourceFileNames.length > 0
      ? opts.sourceFileNames.map((f) => `- \`sources/${f}\``).join('\n')
      : '- (در صورت آپلود متریال، فایل‌ها داخل پوشه `sources/` قرار دارند.)';

  return [
    `# مأموریت پروژه پژوهشی: ${opts.title}`,
    '',
    `- **مسیر پروژه:** \`workspace/${opts.slug}/\``,
    '- **هدف:** انجام پژوهش عمیق (Deep Research) با تکیه بر متریال موجود در `sources/` و منابع معتبر علمی، و نگارش گزارش کامل در ساختار استاندارد پایان‌نامه برای موتور `md-book`.',
    opts.researchBrief?.trim() ? `\n## شرح پژوهش و سؤالات تحقیق\n${opts.researchBrief.trim()}\n` : '',
    '## متریال موجود در پروژه',
    sourcesList,
    '',
    '## ساختار فصول خروجی (در پوشه `chapters/`)',
    '- `chapters/01-introduction.md` — `# فصل اول: کلیات و بیان مسئله`',
    '- `chapters/02-literature-review.md` — `# فصل دوم: مرور متون و پیشینه پژوهش`',
    '- `chapters/03-methodology.md` — `# فصل سوم: مواد و روش‌ها`',
    '- `chapters/04-results.md` — `# فصل چهارم: یافته‌ها`',
    '- `chapters/05-discussion-conclusion.md` — `# فصل پنجم: بحث و نتیجه‌گیری`',
    '- `chapters/99-english-back.md` — (در صورت نیاز) `:::english-abstract`',
    '',
    '## قرارداد خروجی برای موتور `md-book` (قالب پایان‌نامه البرز)',
    '- `00-meta.md` شامل Frontmatter و چکیده است؛ پس از تکمیل فصل‌ها چکیده (`:::abstract`) و در صورت نیاز `:::abbreviations` را در آن به‌روزرسانی کن. داخل فایل‌های `chapters/` هیچ Frontmatter نگذار.',
    '- زیرتیترها (`##`، `###`، `####`) را **بدون شماره دستی** بنویس (شماره‌گذاری خودکار توسط موتور انجام می‌شود).',
    '- جداول: یک خط قبل از جدول `جدول: عنوان جدول {#tbl:id}` (برای جدول انگلیسی/عریض: `{#tbl:id ltr compact}`) و ارجاع داخل متن `[@tbl:id]`.',
    '- فرمول‌های مستقل: با `$$ ... $$` (LaTeX استاندارد). تصاویر/نمودارها در `assets/` با `![توضیح](assets/fig.png)`.',
    '- **منابع علمی (Vancouver خودکار):** در متن از کلیدهای استناد `[@key]` استفاده کن و لیست منابع را داخل بلوک ` ```references ` (فرمت JSON آرایه‌ای با فیلدهای `key, type, author, title, journal, year, volume, pages, doi`) در انتهای فایل یا در `references.json` قرار بده.',
    '- روش پژوهش، عمق تحلیل و ساختار داخلی هر فصل به تشخیص خودت است؛ دقت علمی، استنادهای واقعی و رعایت قرارداد خروجی اولویت اصلی است.',
    '',
  ]
    .filter((line) => line !== undefined)
    .join('\n');
}

export function buildShortAgentPrompt(cfg: GitHubRepoConfig, slug: string): string {
  return `به ریپوی ${cfg.owner}/${cfg.repo} (شاخه ${cfg.branch}) متصل شو و پروژه داخل مسیر workspace/${slug}/ را طبق فایل workspace/${slug}/TASK.md انجام بده. خروجی هر بخش را در مسیرهای مشخص‌شده در همان پوشه commit کن.`;
}
