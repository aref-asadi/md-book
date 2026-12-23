import type { BookProject, FontAsset } from '../types/book';
import type { MediaAsset } from '../storage/db';
import { parseBibTeX } from './citations';

export type PreflightSeverity = 'error' | 'warning' | 'info';

export interface PreflightIssue {
  id: string;
  severity: PreflightSeverity;
  category: 'media' | 'citations' | 'footnotes' | 'structure' | 'fonts';
  message: string;
}

export function runPreflightChecks(
  project: BookProject,
  mediaAssets: MediaAsset[],
  uploadedFonts: FontAsset[]
): PreflightIssue[] {
  const issues: PreflightIssue[] = [];
  const mediaPaths = new Set(mediaAssets.map((m) => m.path));
  const md = project.markdown;

  // 1. Check referenced images
  const imageRegex = /!\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
  let imgMatch: RegExpExecArray | null;
  while ((imgMatch = imageRegex.exec(md)) !== null) {
    const path = imgMatch[1];
    if (!path.startsWith('http://') && !path.startsWith('https://') && !mediaPaths.has(path)) {
      issues.push({
        id: `missing-img-${path}`,
        severity: 'error',
        category: 'media',
        message: `تصویر «${path}» در کتابخانه رسانه پیدا نشد و در فایل Word قرار نمی‌گیرد.`,
      });
    }
  }

  if (project.cover.enabled && project.cover.coverImagePath && !mediaPaths.has(project.cover.coverImagePath)) {
    issues.push({
      id: 'missing-cover-img',
      severity: 'error',
      category: 'media',
      message: `تصویر جلد «${project.cover.coverImagePath}» در کتابخانه رسانه پیدا نشد.`,
    });
  }

  // 2. Check BibTeX citations
  const bibKeys = new Set(parseBibTeX(project.bibtex).map((e) => e.key));
  const citeRegex = /\[@([a-zA-Z0-9_:-]+)/g;
  let citeMatch: RegExpExecArray | null;
  const checkedMissingCites = new Set<string>();
  while ((citeMatch = citeRegex.exec(md)) !== null) {
    const key = citeMatch[1];
    if (!bibKeys.has(key) && !checkedMissingCites.has(key)) {
      checkedMissingCites.add(key);
      issues.push({
        id: `missing-cite-${key}`,
        severity: 'warning',
        category: 'citations',
        message: `کلید استناد «@${key}» در بخش منابع (BibTeX) تعریف نشده است.`,
      });
    }
  }

  // 3. Check footnotes
  const definedFootnotes = new Set<string>();
  const defRegex = /^\[\^([^\]]+)\]:/gm;
  let defMatch: RegExpExecArray | null;
  while ((defMatch = defRegex.exec(md)) !== null) {
    definedFootnotes.add(defMatch[1]);
  }

  const refRegex = /\[\^([^\]]+)\](?!:)/g;
  let refMatch: RegExpExecArray | null;
  const reportedFootnotes = new Set<string>();
  while ((refMatch = refRegex.exec(md)) !== null) {
    const id = refMatch[1];
    if (!definedFootnotes.has(id) && !reportedFootnotes.has(id)) {
      reportedFootnotes.add(id);
      issues.push({
        id: `missing-fn-${id}`,
        severity: 'warning',
        category: 'footnotes',
        message: `پانوشت «[^${id}]» در متن ارجاع شده اما تعریف آن یافت نشد.`,
      });
    }
  }

  // 4. Check heading hierarchy jumps (e.g., H1 -> H3 without H2)
  const headingLines = md.match(/^#{1,6}\s+.+$/gm) ?? [];
  let prevLevel = 0;
  for (const line of headingLines) {
    const level = line.match(/^(#+)/)?.[1].length ?? 1;
    if (prevLevel > 0 && level > prevLevel + 1) {
      issues.push({
        id: `heading-jump-${line.slice(0, 20)}`,
        severity: 'info',
        category: 'structure',
        message: `پرش سطح تیتر از H${prevLevel} به H${level} در «${line.replace(/^#+\s+/, '').slice(0, 40)}».`,
      });
      break;
    }
    prevLevel = level;
  }

  // 5. Font notices
  const uploadedFamilies = new Set(uploadedFonts.map((f) => f.family));
  const bodyFont = project.style.fonts.body;
  const woffOnly = uploadedFonts.some((f) => f.family === bodyFont && f.format === 'woff2') &&
    !uploadedFonts.some((f) => f.family === bodyFont && (f.format === 'ttf' || f.format === 'otf'));

  if (woffOnly) {
    issues.push({
      id: 'font-woff2-only',
      severity: 'info',
      category: 'fonts',
      message: `فونت «${bodyFont}» فقط با فرمت WOFF2 آپلود شده است؛ در مرورگر نمایش داده می‌شود اما برای نمایش دقیق در Word باید روی سیستم نصب باشد یا نسخه TTF آن آپلود شود.`,
    });
  } else if (!uploadedFamilies.has(bodyFont) && bodyFont !== 'Vazirmatn' && bodyFont !== 'Times New Roman' && bodyFont !== 'Georgia') {
    issues.push({
      id: 'font-not-uploaded',
      severity: 'info',
      category: 'fonts',
      message: `فونت «${bodyFont}» در خزانه فونت اپ آپلود نشده؛ نام آن در فایل Word ثبت می‌شود اما برای مشاهده در پیش‌نمایش و Word باید نصب یا آپلود شده باشد.`,
    });
  }

  return issues;
}
