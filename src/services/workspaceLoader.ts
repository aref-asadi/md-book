/// <reference types="vite/client" />

export interface WorkspaceDocEntry {
  /** Stable slug ID (e.g. "sample-publab" or "more-money-than-god") */
  id: string;
  /** Display label in the workspace selector */
  label: string;
  /** Ordered list of glob paths to markdown files belonging to this project */
  mdPaths: string[];
  /** Parent directory path ending with "/" (e.g. "/workspace/sample-publab/") */
  dirPath: string;
  /** Optional path to a sibling references.json or references.bib */
  refPath?: string;
  /** Number of markdown files (chapters/parts) in this project */
  fileCount: number;
  /** Number of image assets bundled under this document's directory */
  imageCount: number;
}

export interface LoadedWorkspaceDocument {
  entry: WorkspaceDocEntry;
  markdown: string;
  bibtex: string;
  images: Array<{ file: File; path: string }>;
}

const workspaceMarkdownModules = import.meta.glob('/workspace/**/*.md', {
  query: '?raw',
  import: 'default',
  eager: false,
}) as Record<string, () => Promise<string>>;

const workspaceRefModules = import.meta.glob('/workspace/**/*.{json,bib}', {
  query: '?raw',
  import: 'default',
  eager: false,
}) as Record<string, () => Promise<string>>;

const workspaceImageModules = import.meta.glob(
  '/workspace/**/*.{png,jpg,jpeg,webp,gif,bmp}',
  {
    query: '?url',
    import: 'default',
    eager: false,
  }
) as Record<string, () => Promise<string>>;

function isGuideOrPromptFile(mdPath: string): boolean {
  const base = mdPath.split('/').pop() ?? '';
  const upper = base.toUpperCase();
  return upper === 'README.MD' || upper.startsWith('PROMPT') || upper === 'NOTES.MD';
}

function inferMimeType(path: string): string {
  const ext = path.toLowerCase().split('.').pop();
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'gif') return 'image/gif';
  if (ext === 'bmp') return 'image/bmp';
  return 'image/jpeg';
}

function compareChapterPaths(a: string, b: string): number {
  const aBase = (a.split('/').pop() ?? '').toLowerCase();
  const bBase = (b.split('/').pop() ?? '').toLowerCase();
  // Always keep 00-*, meta.md, frontmatter.md, index.md first
  const priority = (name: string) => {
    if (name === 'index.md' || name === 'main.md') return 0;
    if (/^(?:00|meta|frontmatter)/.test(name)) return 1;
    return 2;
  };
  const pa = priority(aBase);
  const pb = priority(bBase);
  if (pa !== pb) return pa - pb;
  return a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' });
}

/**
 * Discovers projects under `/workspace/`:
 * - Each subfolder `workspace/<slug>/` is treated as ONE project; if it contains multiple
 *   chunked `.md` files (e.g. `00-meta.md`, `01-ch1.md`, `02-ch2.md`), they are sorted
 *   numerically and merged automatically into a single book/thesis document.
 * - Top-level standalone `.md` files (`workspace/my-doc.md`) are also supported.
 */
export function listWorkspaceDocuments(): WorkspaceDocEntry[] {
  const mdKeys = Object.keys(workspaceMarkdownModules).filter((p) => !isGuideOrPromptFile(p));
  const refKeys = Object.keys(workspaceRefModules);
  const imgKeys = Object.keys(workspaceImageModules);

  const groupedByProject = new Map<string, { dirPath: string; mdPaths: string[]; isNested: boolean }>();

  for (const mdPath of mdKeys) {
    const rel = mdPath.replace(/^\/workspace\//, '');
    const parts = rel.split('/');

    if (parts.length > 1) {
      const slug = parts[0];
      const dirPath = `/workspace/${slug}/`;
      const existing = groupedByProject.get(slug);
      if (existing) {
        existing.mdPaths.push(mdPath);
      } else {
        groupedByProject.set(slug, { dirPath, mdPaths: [mdPath], isNested: true });
      }
    } else {
      const fileBase = parts[0].replace(/\.md$/i, '');
      groupedByProject.set(fileBase, {
        dirPath: '/workspace/',
        mdPaths: [mdPath],
        isNested: false,
      });
    }
  }

  const entries: WorkspaceDocEntry[] = [];
  for (const [slug, group] of groupedByProject.entries()) {
    const sortedMdPaths = [...group.mdPaths].sort(compareChapterPaths);
    const refPath = group.isNested
      ? refKeys.find((r) => r.startsWith(group.dirPath))
      : refKeys.find((r) => r === `/workspace/${slug}.json` || r === `/workspace/${slug}.bib`);

    const matchingImages = group.isNested
      ? imgKeys.filter((img) => img.startsWith(group.dirPath))
      : imgKeys.filter((img) => img.startsWith('/workspace/assets/'));

    entries.push({
      id: slug,
      label: slug,
      mdPaths: sortedMdPaths,
      dirPath: group.dirPath,
      refPath,
      fileCount: sortedMdPaths.length,
      imageCount: matchingImages.length,
    });
  }

  return entries.sort((a, b) => a.label.localeCompare(b.label, 'fa'));
}

export async function loadWorkspaceDocument(
  entry: WorkspaceDocEntry
): Promise<LoadedWorkspaceDocument> {
  if (entry.mdPaths.length === 0) {
    throw new Error(`هیچ فایل Markdown در پروژه «${entry.label}» پیدا نشد.`);
  }

  const chunks: string[] = [];
  for (const mdPath of entry.mdPaths) {
    const loader = workspaceMarkdownModules[mdPath];
    if (!loader) continue;
    const raw = (await loader()).trim();
    if (raw) chunks.push(raw);
  }
  const markdown = chunks.join('\n\n') + '\n';

  let bibtex = '';
  if (entry.refPath && workspaceRefModules[entry.refPath]) {
    bibtex = await workspaceRefModules[entry.refPath]();
  }

  const isNested = entry.dirPath !== '/workspace/';
  const imgKeys = Object.keys(workspaceImageModules).filter((img) =>
    isNested ? img.startsWith(entry.dirPath) : img.startsWith('/workspace/assets/')
  );

  const images: Array<{ file: File; path: string }> = [];
  for (const imgKey of imgKeys) {
    try {
      const url = await workspaceImageModules[imgKey]();
      const resp = await fetch(url);
      if (!resp.ok) continue;
      const blob = await resp.blob();
      const relAssetPath = imgKey.slice(entry.dirPath.length);
      const fileName = relAssetPath.split('/').pop() || 'image.png';
      const file = new File([blob], fileName, {
        type: blob.type || inferMimeType(fileName),
      });
      images.push({ file, path: relAssetPath });
    } catch (err) {
      console.warn(`[WorkspaceLoader] Failed to load image ${imgKey}:`, err);
    }
  }

  return { entry, markdown, bibtex, images };
}
