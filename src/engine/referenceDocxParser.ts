import JSZip from 'jszip';
import type { Alignment, BookStyleConfig } from '../types/book';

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

function topKey<T>(freq: Map<T, number>): T | null {
  let best: T | null = null;
  let maxCount = 0;
  for (const [k, count] of freq.entries()) {
    if (count > maxCount) {
      maxCount = count;
      best = k;
    }
  }
  return best;
}

function bump<T>(freq: Map<T, number>, key: T, weight = 1) {
  freq.set(key, (freq.get(key) ?? 0) + weight);
}

function normalizeHexColor(raw: string | null): string | undefined {
  if (!raw) return undefined;
  const clean = raw.replace(/^#/, '').trim().toUpperCase();
  if (/^[0-9A-F]{6}$/.test(clean) && clean !== '000000' && clean !== 'AUTO') {
    return clean;
  }
  return undefined;
}

function mapWordAlignment(jc: string | null): Alignment | null {
  if (!jc) return null;
  const val = jc.toLowerCase();
  if (val === 'center') return 'center';
  if (val === 'both' || val === 'distribute') return 'both';
  if (val === 'left' || val === 'start') return 'left';
  if (val === 'right' || val === 'end') return 'right';
  return null;
}

export interface DocxStyleInspectionReport {
  widthMm: number;
  heightMm: number;
  margins: {
    top: number;
    bottom: number;
    inner: number;
    outer: number;
  };
  mirrorMargins: boolean;
  evenAndOddHeaders: boolean;
  bodyFont: string;
  bodySizePt: number;
  latinFallback?: string;
  headingFont: string;
  headingSizesPt: { h1: number; h2: number; h3: number; h4: number };
  headingColorHex?: string;
  lineSpacing: number;
  firstLineIndentMm: number;
  spaceAfterPt: number;
  footnoteFont: string;
  footnoteSizePt: number;
  declaredFonts: string[];
  themeColors: Record<string, string>;
}

export interface ParsedReferenceDocxResult {
  mergedStyle: BookStyleConfig;
  extractedSummary: string[];
  report: DocxStyleInspectionReport;
}

/**
 * Deeply inspects an uploaded Reference `.docx` archive (`settings.xml`, `theme1.xml`,
 * `fontTable.xml`, `styles.xml`, and actual paragraphs/runs in `document.xml`) so even
 * Word files with direct formatting yield accurate page size, margins, fonts, sizes,
 * colors, line spacing, and indentation.
 */
export async function applyReferenceDocxToStyle(
  buffer: ArrayBuffer,
  baseStyle: BookStyleConfig
): Promise<ParsedReferenceDocxResult> {
  const zip = await JSZip.loadAsync(buffer);
  const parser = new DOMParser();
  const next: BookStyleConfig = structuredClone(baseStyle);
  const summary: string[] = [];
  const themeColors: Record<string, string> = {};
  const declaredFontsSet = new Set<string>();

  // 1. Parse word/theme/theme1.xml (theme color palette & major/minor fonts)
  const themeXml = await zip.file('word/theme/theme1.xml')?.async('string');
  if (themeXml) {
    const themeDom = parser.parseFromString(themeXml, 'application/xml');
    const colorKeys = ['dk1', 'dk2', 'accent1', 'accent2', 'accent3'];
    for (const key of colorKeys) {
      const el = findFirstByLocalName(themeDom, key);
      if (!el) continue;
      const srgb = findFirstByLocalName(el, 'srgbClr');
      const sys = findFirstByLocalName(el, 'sysClr');
      const val = srgb?.getAttribute('val') ?? sys?.getAttribute('lastClr');
      const hex = normalizeHexColor(val ?? null);
      if (hex) themeColors[key] = hex;
    }
  }

  // 2. Parse word/fontTable.xml (all font families declared in the document)
  const fontTableXml = await zip.file('word/fontTable.xml')?.async('string');
  if (fontTableXml) {
    const fontDom = parser.parseFromString(fontTableXml, 'application/xml');
    const fontEls = findAllByLocalName(fontDom, 'font');
    for (const f of fontEls) {
      const name = getAttr(f, 'name')?.trim();
      if (name) declaredFontsSet.add(name);
    }
  }

  // 3. Parse word/settings.xml (mirrorMargins, evenAndOddHeaders)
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
    const evenOddEl = findFirstByLocalName(settingsDoc, 'evenAndOddHeaders');
    if (evenOddEl) {
      const val = getAttr(evenOddEl, 'val');
      next.editorial.evenAndOddHeaders = val !== '0' && val !== 'false';
    }
  }

  // 4. Parse word/styles.xml (docDefaults, Normal, Heading1..4, FootnoteText, Caption)
  const stylesXml = await zip.file('word/styles.xml')?.async('string');
  let styleBodyFontFound = false;
  let styleBodySizeFound = false;
  let styleHeadingFontFound = false;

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
      const colorEl = rPr ? findFirstByLocalName(rPr, 'color') : null;
      const themeColorKey = getAttr(colorEl, 'themeColor');
      const colorHex =
        normalizeHexColor(getAttr(colorEl, 'val')) ??
        (themeColorKey ? themeColors[themeColorKey] : undefined);
      const boldEl = rPr ? findFirstByLocalName(rPr, 'b') : null;
      const boldCsEl = rPr ? findFirstByLocalName(rPr, 'bCs') : null;
      const italicEl = rPr ? findFirstByLocalName(rPr, 'i') : null;

      return {
        primaryFont: next.direction === 'rtl' ? csFont ?? asciiFont : asciiFont ?? csFont,
        latinFont: asciiFont,
        colorHex,
        bold: boldEl || boldCsEl ? getAttr(boldEl ?? boldCsEl, 'val') !== '0' : undefined,
        italic: italicEl ? getAttr(italicEl, 'val') !== '0' : undefined,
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
          styleBodyFontFound = true;
        }
        if (info.latinFont && info.latinFont !== info.primaryFont) {
          next.fonts.latinFallback = info.latinFont;
        }
        if (info.sizePt) {
          next.body.fontSizePt = info.sizePt;
          styleBodySizeFound = true;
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

          const jc = mapWordAlignment(getAttr(findFirstByLocalName(pPr, 'jc'), 'val'));
          if (jc) next.body.alignment = jc;
        }
      }

      const headingMatch =
        id.match(/^heading([1-4])$/) ?? nameVal.match(/^heading\s*([1-4])$/);
      if (headingMatch) {
        const lvl = `h${headingMatch[1]}` as 'h1' | 'h2' | 'h3' | 'h4';
        const info = extractRunInfo(st);
        if (lvl === 'h1' && info.primaryFont) {
          next.fonts.heading = info.primaryFont;
          styleHeadingFontFound = true;
        }
        if (info.sizePt) next.headings[lvl].fontSizePt = info.sizePt;
        if (info.colorHex) next.headings[lvl].colorHex = info.colorHex;
        if (info.bold !== undefined) next.headings[lvl].bold = info.bold;
        if (info.italic !== undefined) next.headings[lvl].italic = info.italic;

        const pPr = findFirstByLocalName(st, 'pPr');
        if (pPr) {
          const jc = mapWordAlignment(getAttr(findFirstByLocalName(pPr, 'jc'), 'val'));
          if (jc) next.headings[lvl].alignment = jc;
          const spacing = findFirstByLocalName(pPr, 'spacing');
          const before = getNumericAttr(spacing, 'before');
          const after = getNumericAttr(spacing, 'after');
          if (before !== null) next.headings[lvl].spaceBeforePt = twipsToPt(before);
          if (after !== null) next.headings[lvl].spaceAfterPt = twipsToPt(after);
        }
      }

      if (id.includes('footnote') || nameVal.includes('footnote text')) {
        const info = extractRunInfo(st);
        if (info.primaryFont) next.fonts.footnote = info.primaryFont;
        if (info.sizePt) next.citations.footnoteFontSizePt = info.sizePt;
      }

      if (id === 'caption' || nameVal === 'caption') {
        const info = extractRunInfo(st);
        if (info.primaryFont) next.fonts.caption = info.primaryFont;
        if (info.sizePt) next.captionFontSizePt = info.sizePt;
      }
    }
  }

  // 5. Deep scan word/document.xml for geometry (sectPr) AND actual run/paragraph formatting
  const documentXml = await zip.file('word/document.xml')?.async('string');
  if (documentXml) {
    const docDom = parser.parseFromString(documentXml, 'application/xml');

    // 5a. Page size & margins from the main body's sectPr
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
        summary.push(`قطع ${next.page.widthMm}×${next.page.heightMm}mm`);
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

      const titlePg = findFirstByLocalName(sectPr, 'titlePg');
      if (titlePg) {
        const val = getAttr(titlePg, 'val');
        next.editorial.differentFirstPage = val !== '0' && val !== 'false';
      }
    }

    // 5b. Direct paragraph & run frequency scan (first 350 paragraphs)
    const bodyFontFreq = new Map<string, number>();
    const latinFontFreq = new Map<string, number>();
    const bodySizeFreq = new Map<number, number>();
    const headingFontFreq = new Map<string, number>();
    const h1SizeFreq = new Map<number, number>();
    const headingColorFreq = new Map<string, number>();
    const lineSpacingFreq = new Map<number, number>();
    const firstLineIndentFreq = new Map<number, number>();
    const spaceAfterFreq = new Map<number, number>();

    const paragraphs = findAllByLocalName(docDom, 'p').slice(0, 350);
    for (const p of paragraphs) {
      const pPr = findFirstByLocalName(p, 'pPr');
      const pStyleEl = pPr ? findFirstByLocalName(pPr, 'pStyle') : null;
      const pStyleVal = (getAttr(pStyleEl, 'val') || '').toLowerCase();
      const isHeading = /heading|title|ti[tr]/.test(pStyleVal);

      if (pPr && !isHeading) {
        const spacing = findFirstByLocalName(pPr, 'spacing');
        const line = getNumericAttr(spacing, 'line');
        const lineRule = getAttr(spacing, 'lineRule');
        if (line && (!lineRule || lineRule === 'auto') && line >= 220 && line <= 600) {
          bump(lineSpacingFreq, Math.round((line / 240) * 100) / 100);
        }
        const after = getNumericAttr(spacing, 'after');
        if (after !== null && after >= 0 && after <= 400) {
          bump(spaceAfterFreq, twipsToPt(after));
        }
        const ind = findFirstByLocalName(pPr, 'ind');
        const firstLine = getNumericAttr(ind, 'firstLine');
        if (firstLine !== null && firstLine >= 0 && firstLine <= 1500) {
          bump(firstLineIndentFreq, Math.round(twipsToMm(firstLine)));
        }
      }

      const runs = findAllByLocalName(p, 'r');
      for (const r of runs) {
        const textLen = (r.textContent || '').trim().length;
        if (textLen === 0) continue;
        const rPr = findFirstByLocalName(r, 'rPr');
        if (!rPr) continue;

        const rFonts = findFirstByLocalName(rPr, 'rFonts');
        const csFont = getAttr(rFonts, 'cs');
        const asciiFont = getAttr(rFonts, 'ascii') ?? getAttr(rFonts, 'hAnsi');
        const szCs = getNumericAttr(findFirstByLocalName(rPr, 'szCs'), 'val');
        const sz = getNumericAttr(findFirstByLocalName(rPr, 'sz'), 'val');
        const colorEl = findFirstByLocalName(rPr, 'color');
        const colorHex = normalizeHexColor(getAttr(colorEl, 'val'));

        if (csFont) declaredFontsSet.add(csFont);
        if (asciiFont) declaredFontsSet.add(asciiFont);

        const primaryFont = next.direction === 'rtl' ? csFont ?? asciiFont : asciiFont ?? csFont;
        const sizePt =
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
                : null;

        if (isHeading) {
          if (primaryFont) bump(headingFontFreq, primaryFont, textLen);
          if (sizePt && sizePt >= 12 && sizePt <= 32) bump(h1SizeFreq, sizePt, textLen);
          if (colorHex) bump(headingColorFreq, colorHex, textLen);
        } else {
          if (primaryFont) bump(bodyFontFreq, primaryFont, textLen);
          if (asciiFont && asciiFont !== primaryFont) bump(latinFontFreq, asciiFont, textLen);
          if (sizePt && sizePt >= 8 && sizePt <= 18) bump(bodySizeFreq, sizePt, textLen);
        }
      }
    }

    const dominantBodyFont = topKey(bodyFontFreq);
    const dominantBodySize = topKey(bodySizeFreq);
    const dominantLatinFont = topKey(latinFontFreq);
    const dominantHeadingFont = topKey(headingFontFreq);
    const dominantH1Size = topKey(h1SizeFreq);
    const dominantHeadingColor = topKey(headingColorFreq);
    const dominantLineSpacing = topKey(lineSpacingFreq);
    const dominantIndent = topKey(firstLineIndentFreq);
    const dominantSpaceAfter = topKey(spaceAfterFreq);

    if (dominantBodyFont && (!styleBodyFontFound || dominantBodyFont !== 'Calibri')) {
      next.fonts.body = dominantBodyFont;
      next.fonts.caption = dominantBodyFont;
      next.fonts.footnote = dominantBodyFont;
    }
    if (dominantLatinFont && dominantLatinFont !== next.fonts.body) {
      next.fonts.latinFallback = dominantLatinFont;
    }
    if (dominantBodySize && (!styleBodySizeFound || dominantBodySize !== next.body.fontSizePt)) {
      next.body.fontSizePt = dominantBodySize;
    }
    if (dominantHeadingFont && !styleHeadingFontFound) {
      next.fonts.heading = dominantHeadingFont;
    }
    if (dominantH1Size) {
      next.headings.h1.fontSizePt = dominantH1Size;
    }
    if (dominantHeadingColor && !next.headings.h1.colorHex) {
      next.headings.h1.colorHex = dominantHeadingColor;
      next.headings.h2.colorHex = dominantHeadingColor;
    }
    if (dominantLineSpacing) {
      next.body.lineSpacing = dominantLineSpacing;
    }
    if (dominantIndent !== null) {
      next.body.firstLineIndentMm = dominantIndent;
    }
    if (dominantSpaceAfter !== null) {
      next.body.spaceAfterPt = dominantSpaceAfter;
    }
  }

  summary.push(`فونت متن: ${next.fonts.body} (${next.body.fontSizePt}pt)`);
  summary.push(`فونت تیتر: ${next.fonts.heading}`);
  summary.push(`فاصله خطوط: ${next.body.lineSpacing}`);

  const report: DocxStyleInspectionReport = {
    widthMm: next.page.widthMm,
    heightMm: next.page.heightMm,
    margins: {
      top: next.page.marginsMm.top,
      bottom: next.page.marginsMm.bottom,
      inner: next.page.marginsMm.inner,
      outer: next.page.marginsMm.outer,
    },
    mirrorMargins: next.page.mirrorMargins,
    evenAndOddHeaders: next.editorial.evenAndOddHeaders,
    bodyFont: next.fonts.body,
    bodySizePt: next.body.fontSizePt,
    latinFallback: next.fonts.latinFallback,
    headingFont: next.fonts.heading,
    headingSizesPt: {
      h1: next.headings.h1.fontSizePt,
      h2: next.headings.h2.fontSizePt,
      h3: next.headings.h3.fontSizePt,
      h4: next.headings.h4.fontSizePt,
    },
    headingColorHex: next.headings.h1.colorHex,
    lineSpacing: next.body.lineSpacing,
    firstLineIndentMm: next.body.firstLineIndentMm,
    spaceAfterPt: next.body.spaceAfterPt,
    footnoteFont: next.fonts.footnote,
    footnoteSizePt: next.citations.footnoteFontSizePt,
    declaredFonts: Array.from(declaredFontsSet).sort(),
    themeColors,
  };

  return {
    mergedStyle: next,
    extractedSummary: summary,
    report,
  };
}
