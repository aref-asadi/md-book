import JSZip from 'jszip';
import type { BookStyleConfig } from '../types/book';

const twipsToMm = (twips: number): number => Math.round((twips / 56.6929133858) * 10) / 10;
const twipsToPt = (twips: number): number => Math.round((twips / 20) * 10) / 10;
const halfPointsToPt = (hp: number): number => Math.round((hp / 2) * 10) / 10;

function getAttr(el: Element | null | undefined, name: string): string | null {
  if (!el) return null;
  return el.getAttribute(`w:${name}`) ?? el.getAttribute(name);
}

function getNumericAttr(el: Element | null | undefined, name: string): number | null {
  const raw = getAttr(el, name);
  if (!raw) return null;
  const num = Number(raw);
  return Number.isFinite(num) ? num : null;
}

function findFirstByLocalName(root: Document | Element, localName: string): Element | null {
  const byNs = root.getElementsByTagNameNS('*', localName);
  if (byNs.length > 0) return byNs[0];
  const byPrefixed = root.getElementsByTagName(`w:${localName}`);
  if (byPrefixed.length > 0) return byPrefixed[0];
  const byPlain = root.getElementsByTagName(localName);
  return byPlain.length > 0 ? byPlain[0] : null;
}

function findAllByLocalName(root: Document | Element, localName: string): Element[] {
  const byNs = root.getElementsByTagNameNS('*', localName);
  if (byNs.length > 0) return Array.from(byNs);
  const byPrefixed = root.getElementsByTagName(`w:${localName}`);
  if (byPrefixed.length > 0) return Array.from(byPrefixed);
  return Array.from(root.getElementsByTagName(localName));
}

export interface ParsedReferenceDocxResult {
  mergedStyle: BookStyleConfig;
  extractedSummary: string[];
}

/**
 * Inspects an uploaded Reference `.docx` archive (`document.xml`, `styles.xml`, `settings.xml`)
 * and extracts its real page size, margins, mirror margins, fonts, heading sizes,
 * line spacing, and paragraph indentation into `BookStyleConfig`.
 */
export async function applyReferenceDocxToStyle(
  buffer: ArrayBuffer,
  baseStyle: BookStyleConfig
): Promise<ParsedReferenceDocxResult> {
  const zip = await JSZip.loadAsync(buffer);
  const parser = new DOMParser();
  const next: BookStyleConfig = structuredClone(baseStyle);
  const summary: string[] = [];

  // 1. Parse word/settings.xml (mirrorMargins)
  const settingsXml = await zip.file('word/settings.xml')?.async('string');
  if (settingsXml) {
    const settingsDoc = parser.parseFromString(settingsXml, 'application/xml');
    const mirrorEl = findFirstByLocalName(settingsDoc, 'mirrorMargins');
    if (mirrorEl) {
      const val = getAttr(mirrorEl, 'val');
      next.page.mirrorMargins = val !== '0' && val !== 'false';
      if (next.page.mirrorMargins) {
        summary.push('حاشیه آینه‌ای فعال');
      }
    }
  }

  // 2. Parse word/document.xml (last sectPr -> page size & margins)
  const documentXml = await zip.file('word/document.xml')?.async('string');
  if (documentXml) {
    const docDom = parser.parseFromString(documentXml, 'application/xml');
    const sectPrs = findAllByLocalName(docDom, 'sectPr');
    const sectPr = sectPrs[sectPrs.length - 1];
    if (sectPr) {
      const pgSz = findFirstByLocalName(sectPr, 'pgSz');
      const w = getNumericAttr(pgSz, 'w');
      const h = getNumericAttr(pgSz, 'h');
      if (w && h && w > 1000 && h > 1000) {
        next.page.widthMm = Math.round(twipsToMm(w));
        next.page.heightMm = Math.round(twipsToMm(h));
        next.page.presetName = 'Custom';
        summary.push(`قطع صفحه ${next.page.widthMm}×${next.page.heightMm}mm`);
      }

      const pgMar = findFirstByLocalName(sectPr, 'pgMar');
      if (pgMar) {
        const top = getNumericAttr(pgMar, 'top');
        const bottom = getNumericAttr(pgMar, 'bottom');
        const left = getNumericAttr(pgMar, 'left');
        const right = getNumericAttr(pgMar, 'right');
        const header = getNumericAttr(pgMar, 'header');
        const footer = getNumericAttr(pgMar, 'footer');

        if (top !== null) next.page.marginsMm.top = twipsToMm(top);
        if (bottom !== null) next.page.marginsMm.bottom = twipsToMm(bottom);
        if (left !== null && right !== null) {
          if (next.direction === 'rtl') {
            next.page.marginsMm.inner = twipsToMm(right);
            next.page.marginsMm.outer = twipsToMm(left);
          } else {
            next.page.marginsMm.inner = twipsToMm(left);
            next.page.marginsMm.outer = twipsToMm(right);
          }
        }
        if (header !== null) next.page.marginsMm.headerDistance = twipsToMm(header);
        if (footer !== null) next.page.marginsMm.footerDistance = twipsToMm(footer);
        summary.push(
          `حاشیه‌ها (${next.page.marginsMm.top}/${next.page.marginsMm.bottom}/${next.page.marginsMm.inner}/${next.page.marginsMm.outer}mm)`
        );
      }
    }
  }

  // 3. Parse word/styles.xml (Normal, Heading1..4, FootnoteText)
  const stylesXml = await zip.file('word/styles.xml')?.async('string');
  if (stylesXml) {
    const stylesDom = parser.parseFromString(stylesXml, 'application/xml');
    const styleEls = findAllByLocalName(stylesDom, 'style');

    const extractRunInfo = (styleEl: Element) => {
      const rPr = findFirstByLocalName(styleEl, 'rPr');
      const rFonts = rPr ? findFirstByLocalName(rPr, 'rFonts') : null;
      const csFont = getAttr(rFonts, 'cs');
      const asciiFont = getAttr(rFonts, 'ascii') ?? getAttr(rFonts, 'hAnsi');
      const szCs = getNumericAttr(rPr ? findFirstByLocalName(rPr, 'szCs') : null, 'val');
      const sz = getNumericAttr(rPr ? findFirstByLocalName(rPr, 'sz') : null, 'val');
      return {
        primaryFont: next.direction === 'rtl' ? csFont ?? asciiFont : asciiFont ?? csFont,
        latinFont: asciiFont,
        sizePt:
          next.direction === 'rtl'
            ? szCs !== null
              ? halfPointsToPt(szCs)
              : sz !== null
                ? halfPointsToPt(sz)
                : null
            : sz !== null
              ? halfPointsToPt(sz)
              : szCs !== null
                ? halfPointsToPt(szCs)
                : null,
      };
    };

    // Check docDefaults first
    const docDefaults = findFirstByLocalName(stylesDom, 'docDefaults');
    if (docDefaults) {
      const defInfo = extractRunInfo(docDefaults);
      if (defInfo.primaryFont) next.fonts.body = defInfo.primaryFont;
      if (defInfo.latinFont && defInfo.latinFont !== defInfo.primaryFont) {
        next.fonts.latinFallback = defInfo.latinFont;
      }
      if (defInfo.sizePt) next.body.fontSizePt = defInfo.sizePt;
    }

    for (const st of styleEls) {
      const id = (getAttr(st, 'styleId') || '').toLowerCase();
      const nameEl = findFirstByLocalName(st, 'name');
      const nameVal = (getAttr(nameEl, 'val') || '').toLowerCase();

      if (id === 'normal' || nameVal === 'normal') {
        const info = extractRunInfo(st);
        if (info.primaryFont) {
          next.fonts.body = info.primaryFont;
          next.fonts.caption = info.primaryFont;
          summary.push(`فونت متن: ${info.primaryFont}`);
        }
        if (info.latinFont && info.latinFont !== info.primaryFont) {
          next.fonts.latinFallback = info.latinFont;
        }
        if (info.sizePt) {
          next.body.fontSizePt = info.sizePt;
          summary.push(`اندازه متن: ${info.sizePt}pt`);
        }

        const pPr = findFirstByLocalName(st, 'pPr');
        if (pPr) {
          const spacing = findFirstByLocalName(pPr, 'spacing');
          const line = getNumericAttr(spacing, 'line');
          const lineRule = getAttr(spacing, 'lineRule');
          if (line && (!lineRule || lineRule === 'auto')) {
            next.body.lineSpacing = Math.round((line / 240) * 100) / 100;
          }
          const after = getNumericAttr(spacing, 'after');
          if (after !== null) next.body.spaceAfterPt = twipsToPt(after);

          const ind = findFirstByLocalName(pPr, 'ind');
          const firstLine = getNumericAttr(ind, 'firstLine');
          if (firstLine !== null) next.body.firstLineIndentMm = twipsToMm(firstLine);
        }
      }

      const headingMatch =
        id.match(/^heading([1-4])$/) ?? nameVal.match(/^heading\s*([1-4])$/);
      if (headingMatch) {
        const lvl = `h${headingMatch[1]}` as 'h1' | 'h2' | 'h3' | 'h4';
        const info = extractRunInfo(st);
        if (lvl === 'h1' && info.primaryFont) {
          next.fonts.heading = info.primaryFont;
          summary.push(`فونت تیتر: ${info.primaryFont}`);
        }
        if (info.sizePt) {
          next.headings[lvl].fontSizePt = info.sizePt;
        }
      }

      if (id.includes('footnote') || nameVal.includes('footnote text')) {
        const info = extractRunInfo(st);
        if (info.primaryFont) next.fonts.footnote = info.primaryFont;
        if (info.sizePt) next.citations.footnoteFontSizePt = info.sizePt;
      }
    }
  }

  return {
    mergedStyle: next,
    extractedSummary: summary,
  };
}
