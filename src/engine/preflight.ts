import type { BookProject, FontAsset } from '../types/book';
import type { MediaAsset } from '../storage/db';
import { processCitationsInMarkdown } from './citations';
import { resolveTableCaptionsAndCrossRefs } from './crossRefs';
import { getRequiredPresetFonts } from '../services/fontVault';

export interface PreflightIssue {
  id: string;
  severity: 'error' | 'warning' | 'info';
  message: string;
}

export function runPreflightChecks(
  project: BookProject,
  mediaAssets: MediaAsset[],
  uploadedFonts: FontAsset[]
): PreflightIssue[] {
  const issues: PreflightIssue[] = [];
  const { style, markdown, bibtex } = project;
  const mediaPaths = new Set(mediaAssets.map((m) => m.path));

  // 1. Check missing images referenced in Markdown
  const imgRegex = /!\[[^\]]*\]\(([^)]+)\)/g;
  let imgMatch: RegExpExecArray | null;
  while ((imgMatch = imgRegex.exec(markdown)) !== null) {
    const src = imgMatch[1].trim();
    if (!src.startsWith('http://') && !src.startsWith('https://') && !mediaPaths.has(src)) {
      issues.push({
        id: `missing-img-${src}`,
        severity: 'error',
        message: `تصویر «${src}» در کتابخانه تصاویر یافت نشد.`,
      });
    }
  }

  // 2. Check missing BibTeX citation keys (after resolving [@tbl:...] and [@fig:...])
  const { markdown: resolvedMd } = resolveTableCaptionsAndCrossRefs(markdown, style);
  const { missingKeys } = processCitationsInMarkdown(
    resolvedMd,
    bibtex,
    style.citations.style,
    style.numerals
  );
  for (const key of missingKeys) {
    issues.push({
      id: `missing-bib-${key}`,
      severity: 'error',
      message: `کلید استناد «@${key}» در بخش منابع (BibTeX) تعریف نشده است.`,
    });
  }

  // 3. Check missing required preset fonts
  const reqFonts = getRequiredPresetFonts(style, uploadedFonts);
  for (const rf of reqFonts) {
    if (!rf.isUploaded && !rf.isSystemOrWebDefault) {
      issues.push({
        id: `missing-font-${rf.family}`,
        severity: 'warning',
        message: `فونت «${rf.family}» (${rf.roles.join('، ')}) بارگذاری نشده است؛ برای چاپ دقیق در Word از تب «فونت» بارگذاری کنید.`,
      });
    } else if (rf.isUploaded && !rf.hasTrueType) {
      issues.push({
        id: `woff-only-${rf.family}`,
        severity: 'warning',
        message: `فونت «${rf.family}» فقط با فرمت WOFF2 موجود است و در فایل Word جاسازی نمی‌شود (نسخه TTF/OTF آپلود کنید).`,
      });
    }
  }

  // 4. Check cover title
  if (project.cover.enabled && !project.cover.fullImageOnly && !project.cover.title.trim()) {
    issues.push({
      id: 'empty-cover-title',
      severity: 'info',
      message: 'عنوان صفحه جلد خالی است.',
    });
  }

  return issues;
}
