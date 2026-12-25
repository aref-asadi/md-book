/// <reference types="vite/client" />

export interface WorkspaceDocEntry {
  /** Stable slug ID (e.g. "sample-publab" or "my-thesis") */
  id: string;
  /** Display label in the workspace selector */
  label: string;
  /** Glob path to the markdown file (e.g. "/workspace/sample-publab/index.md") */
  mdPath: string;
  /** Parent directory path ending with "/" (e.g. "/workspace/sample-publab/") */
  dirPath: string;
  /** Optional path to a sibling references.json or references.bib */
  refPath?: string;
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
  return upper === 'README.MD' || upper.startsWith('PROMPT');
}

function inferMimeType(path: string): string {
  const ext = path.toLowerCase().split('.').pop();
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'gif') return 'image/gif';
  if (ext === 'bmp') return 'image/bmp';
  return 'image/jpeg';
}

export function listWorkspaceDocuments(): WorkspaceDocEntry[] {
  const mdKeys = Object.keys(workspaceMarkdownModules).filter((p) => !isGuideOrPromptFile(p));
  const refKeys = Object.keys(workspaceRefModules);
  const imgKeys = Object.keys(workspaceImageModules);

  const entries: WorkspaceDocEntry[] = mdKeys.map((mdPath) => {
    const relFromWorkspace = mdPath.replace(/^\/workspace\//, '');
    const parts = relFromWorkspace.split('/');
    const dirPath =
      parts.length > 1
        ? `/workspace/${parts.slice(0, -1).join('/')}/`
        : '/workspace/';
    const fileBase = parts[parts.length - 1].replace(/\.md$/i, '');

    const isNested = parts.length > 1;
    const id = isNested
      ? fileBase.toLowerCase() === 'index' || fileBase.toLowerCase() === 'main'
        ? parts.slice(0, -1).join('/')
        : `${parts.slice(0, -1).join('/')}/${fileBase}`
      : fileBase;

    const refPath = isNested
      ? refKeys.find((r) => r.startsWith(dirPath))
      : refKeys.find((r) => r === `/workspace/${fileBase}.json` || r === `/workspace/${fileBase}.bib`);

    const matchingImages = isNested
      ? imgKeys.filter((img) => img.startsWith(dirPath))
      : imgKeys.filter((img) => img.startsWith('/workspace/assets/'));

    return {
      id,
      label: id,
      mdPath,
      dirPath,
      refPath,
      imageCount: matchingImages.length,
    };
  });

  return entries.sort((a, b) => a.label.localeCompare(b.label, 'fa'));
}

export async function loadWorkspaceDocument(
  entry: WorkspaceDocEntry
): Promise<LoadedWorkspaceDocument> {
  const mdLoader = workspaceMarkdownModules[entry.mdPath];
  if (!mdLoader) {
    throw new Error(`فایل ${entry.mdPath} در دایرکتوری workspace پیدا نشد.`);
  }

  const markdown = await mdLoader();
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
