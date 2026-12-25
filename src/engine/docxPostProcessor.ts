import JSZip from 'jszip';
import type { BookStyleConfig, FontAsset } from '../types/book';
import type { ReferenceTemplateAsset } from '../storage/db';
import { toLatinDigits } from './orthography';

function generateFontGuid(): { guidBraced: string; guidHexNoDashes: string; keyBytes: Uint8Array } {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
    .join('');

  const guidBraced = `{${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}}`;

  const keyBytes = new Uint8Array(16);
  for (let i = 0; i < 16; i++) {
    keyBytes[i] = bytes[15 - i];
  }

  return { guidBraced, guidHexNoDashes: hex, keyBytes };
}

function obfuscateFontToOdttf(rawBuffer: ArrayBuffer, keyBytes: Uint8Array): Uint8Array {
  const out = new Uint8Array(rawBuffer.slice(0));
  const limit = Math.min(32, out.length);
  for (let i = 0; i < limit; i++) {
    out[i] = out[i] ^ keyBytes[i % 16];
  }
  return out;
}

function xmlEscape(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function xmlUnescape(str: string): string {
  return str
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&gt;/g, '>')
    .replace(/&lt;/g, '<')
    .replace(/&amp;/g, '&');
}

function pickEmbedSlot(
  font: FontAsset
): 'w:embedRegular' | 'w:embedBold' | 'w:embedItalic' | 'w:embedBoldItalic' {
  const isBold = font.weight >= 600;
  const isItalic = font.style === 'italic';
  if (isBold && isItalic) return 'w:embedBoldItalic';
  if (isBold) return 'w:embedBold';
  if (isItalic) return 'w:embedItalic';
  return 'w:embedRegular';
}

export interface PostProcessOptions {
  style: BookStyleConfig;
  uploadedFonts: FontAsset[];
  referenceTemplate?: ReferenceTemplateAsset | null;
}

/**
 * Ensures any OMML math run (`<m:r>`) containing Persian/Arabic characters gets
 * `<m:rPr><m:nor/></m:rPr><w:rPr><w:rtl/></w:rPr>` so Microsoft Word renders
 * multi-word Persian text inside fractions/equations in proper RTL non-italic order.
 */
function fixPersianOmmlRuns(documentXml: string): string {
  return documentXml.replace(/<m:r>([\s\S]*?)<\/m:r>/g, (full, inner: string) => {
    if (!/[\u0600-\u06FF]/.test(inner)) return full;
    if (inner.includes('<m:rPr>')) return full;
    return `<m:r><m:rPr><m:nor/></m:rPr><w:rPr><w:rtl/></w:rPr>${inner}</m:r>`;
  });
}

/**
 * Because docx.js omits `<w:bidi/>` when `bidirectional: false`, standalone equation
 * paragraphs inherit `<w:bidi/>` from `docDefaults` in RTL documents. Explicitly inject
 * `<w:bidi w:val="0"/>`, consistent alignment, and zero indentation on standalone `<m:oMath>`
 * paragraphs so consecutive equations align identically.
 */
function fixStandaloneMathParagraphs(documentXml: string, style: BookStyleConfig): string {
  const targetJc = style.editorial.mathAlignment === 'left' ? 'left' : 'center';
  return documentXml.replace(/<w:p\b[^>]*>[\s\S]*?<\/w:p>/g, (paraXml) => {
    if (!paraXml.includes('<m:oMath')) return paraXml;
    const withoutMath = paraXml.replace(/<m:oMath[\s\S]*?<\/m:oMath>/g, '');
    if (/<w:t\b/.test(withoutMath)) return paraXml;

    if (paraXml.includes('<w:pPr>')) {
      return paraXml.replace(/<w:pPr>([\s\S]*?)<\/w:pPr>/, (_m, pPrInner: string) => {
        let cleaned = pPrInner
          .replace(/<w:bidi\b[^>]*\/>/g, '')
          .replace(/<w:jc\b[^>]*\/>/g, '')
          .replace(/<w:ind\b[^>]*\/>/g, '');
        cleaned += `<w:bidi w:val="0"/><w:ind w:left="0" w:right="0" w:firstLine="0"/><w:jc w:val="${targetJc}"/>`;
        return `<w:pPr>${cleaned}</w:pPr>`;
      });
    }
    return paraXml.replace(
      /(<w:p\b[^>]*>)/,
      `$1<w:pPr><w:bidi w:val="0"/><w:ind w:left="0" w:right="0" w:firstLine="0"/><w:jc w:val="${targetJc}"/></w:pPr>`
    );
  });
}

/**
 * Prevents full-bleed cover image sections (`margin = 0`) from inheriting Normal's
 * first-line indent or 1.45x line spacing and overflowing onto a blank page 2.
 */
function fixFullBleedCoverSection(documentXml: string, style: BookStyleConfig): string {
  const zeroMarginRe = /<w:pgMar\b[^>]*w:top="0"[^>]*w:bottom="0"[^>]*\/?>/;
  const match = zeroMarginRe.exec(documentXml);
  if (!match) return documentXml;

  const pageHeightEmu = Math.round(style.page.heightMm * 36000);
  const maxSafeCy = Math.max(360000, pageHeightEmu - 54000); // ~1.5mm safety margin

  // Only inspect up to the end of the first (cover) section's </w:sectPr>
  const sectEndIdx = documentXml.indexOf('</w:sectPr>', match.index);
  if (sectEndIdx === -1) return documentXml;

  let coverSlice = documentXml.slice(0, sectEndIdx + '</w:sectPr>'.length);
  const rest = documentXml.slice(sectEndIdx + '</w:sectPr>'.length);

  if (!coverSlice.includes('<w:drawing>')) return documentXml;

  // 1. Force header/footer distance to 0 on the full-bleed cover section
  coverSlice = coverSlice.replace(zeroMarginRe, (tag) => {
    let updated = tag;
    if (/w:header="[^"]*"/.test(updated)) {
      updated = updated.replace(/w:header="[^"]*"/, 'w:header="0"');
    } else {
      updated = updated.replace(/\/>$/, ' w:header="0"/>');
    }
    if (/w:footer="[^"]*"/.test(updated)) {
      updated = updated.replace(/w:footer="[^"]*"/, 'w:footer="0"');
    } else {
      updated = updated.replace(/\/>$/, ' w:footer="0"/>');
    }
    return updated;
  });

  // 2. Zero indent & single line spacing on the cover image paragraph
  coverSlice = coverSlice.replace(/<w:p\b[^>]*>[\s\S]*?<\/w:p>/, (paraXml) => {
    if (!paraXml.includes('<w:drawing>')) return paraXml;
    const cleanPPr = (inner: string) => {
      const stripped = inner
        .replace(/<w:ind\b[^>]*\/>/g, '')
        .replace(/<w:spacing\b[^>]*\/>/g, '');
      return `<w:ind w:left="0" w:right="0" w:firstLine="0"/><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/>${stripped}`;
    };
    let updatedPara = paraXml.includes('<w:pPr>')
      ? paraXml.replace(/<w:pPr>([\s\S]*?)<\/w:pPr>/, (_m, inner: string) => `<w:pPr>${cleanPPr(inner)}</w:pPr>`)
      : paraXml.replace(/(<w:p\b[^>]*>)/, `$1<w:pPr>${cleanPPr('')}</w:pPr>`);

    // 3. Slightly cap cy height so Word never spills a blank page 2
    updatedPara = updatedPara.replace(/\bcy="(\d+)"/g, (_m, cyStr: string) => {
      const cy = Number(cyStr);
      return cy > maxSafeCy ? `cy="${maxSafeCy}"` : `cy="${cyStr}"`;
    });
    return updatedPara;
  });

  return coverSlice + rest;
}

/**
 * Converts `<w:fldSimple w:instr="TOC ..."/>` (self-closing or paired, used for List of
 * Tables / Figures / Charts) into a proper Word complex field (`w:fldChar` begin /
 * `w:instrText` / separate / end) so Microsoft Word populates multi-paragraph RTL
 * `TableofFigures` entries cleanly without eating following XML nodes.
 */
function upgradeSimpleTocFieldsToComplex(documentXml: string, style: BookStyleConfig): string {
  const isRtl = style.direction === 'rtl';
  return documentXml.replace(
    /<w:fldSimple\b(?:(?!\/?>)[^>])*w:instr="(TOC [^"]*)"(?:(?!\/?>)[^>])*(?:\/>|>[\s\S]*?<\/w:fldSimple>)/g,
    (_full, instr: string) => {
      const rPr = isRtl ? '<w:rPr><w:rtl/></w:rPr>' : '';
      return (
        `<w:r>${rPr}<w:fldChar w:fldCharType="begin" w:dirty="true"/></w:r>` +
        `<w:r>${rPr}<w:instrText xml:space="preserve"> ${instr} </w:instrText></w:r>` +
        `<w:r>${rPr}<w:fldChar w:fldCharType="separate"/></w:r>` +
        `<w:r>${rPr}<w:fldChar w:fldCharType="end"/></w:r>`
      );
    }
  );
}

interface ParsedXmlRun {
  raw: string;
  isSimpleText: boolean;
  isLtrLatin: boolean;
  isRtl: boolean;
  rPr: string;
  text: string;
}

const SIMPLE_TEXT_RUN_RE = /^<w:r>(?:<w:rPr>([\s\S]*?)<\/w:rPr>)?<w:t(?:\s+[^>]*)?>([\s\S]*?)<\/w:t><\/w:r>$/;

function serializeTextRun(rPr: string, text: string): string {
  const escaped = xmlEscape(text);
  const spaceAttr = /^\s|\s$/.test(text) ? ' xml:space="preserve"' : '';
  return `<w:r>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ''}<w:t${spaceAttr}>${escaped}</w:t></w:r>`;
}

/**
 * Repairs fragmented bidirectional Latin runs inside RTL Persian paragraphs & footnotes:
 * 1. Rejoins broken accented Latin words (e.g. `ancien r` + RTL `é` + `gime` -> `ancien régime`).
 * 2. Merges fragmented English citation/reference spans (e.g. `Gertrude Himmelfarb` + `, ` +
 *    `Lord Acton` + ` (` + `Chicago: University of Chicago Press` + `, ۱۹۶۲), ` + `pp. 204-05.`)
 *    into a single unbroken LTR run with Latin digits (`1962`).
 * 3. Moves matching outer parentheses `(` and `)` directly into the LTR run (e.g.
 *    `نظم کهن (` + `Old Order` + `) مشخصی` -> `نظم کهن ` + `(Old Order)` + ` مشخصی`)
 *    so Word never flips or detaches parentheses around English terms or emails.
 */
function fixBidiLatinRunsAndParentheses(xml: string, style: BookStyleConfig): string {
  if (style.direction !== 'rtl' || !style.fonts.latinFallback) return xml;
  const latinFontEsc = xmlEscape(style.fonts.latinFallback);
  const latinMarker = `w:ascii="${latinFontEsc}"`;

  const hasPersianRe = /[\u0600-\u06FF]/;
  const bridgeSafeRe = /^[\s,.;:!?'"“”‘’«»()[\]–—\-/0-9۰-۹\u00C0-\u024F\u1E00-\u1EFF]+$/;
  const accentedLatinRe = /[\u00C0-\u024F\u1E00-\u1EFF]/;

  const parseRun = (raw: string): ParsedXmlRun => {
    const m = raw.match(SIMPLE_TEXT_RUN_RE);
    if (!m) {
      return { raw, isSimpleText: false, isLtrLatin: false, isRtl: false, rPr: '', text: '' };
    }
    const rPr = m[1] ?? '';
    const text = xmlUnescape(m[2] ?? '');
    const isRtl = rPr.includes('<w:rtl/>') || rPr.includes('<w:rtl w:val="1"');
    const isLtrLatin = !isRtl && rPr.includes(latinMarker);
    return { raw, isSimpleText: true, isLtrLatin, isRtl, rPr, text };
  };

  return xml.replace(/<w:p\b[^>]*>[\s\S]*?<\/w:p>/g, (paraXml) => {
    if (!paraXml.includes(latinMarker)) return paraXml;

    // Split paragraph into alternating non-run chunks and <w:r>...</w:r> tokens
    const parts = paraXml.split(/(<w:r(?:\s[^>]*)?>[\s\S]*?<\/w:r>)/g);
    const items: Array<{ kind: 'other'; raw: string } | { kind: 'run'; run: ParsedXmlRun }> = [];

    for (const part of parts) {
      if (!part) continue;
      if (part.startsWith('<w:r>') || part.startsWith('<w:r ')) {
        items.push({ kind: 'run', run: parseRun(part) });
      } else {
        items.push({ kind: 'other', raw: part });
      }
    }

    // Pass 1: Merge LTR + non-Persian bridge/accented RTL + LTR into a single unbroken LTR run
    let changed = true;
    while (changed) {
      changed = false;
      for (let i = 0; i < items.length; i++) {
        const cur = items[i];
        if (cur.kind !== 'run' || !cur.run.isSimpleText || !cur.run.isLtrLatin) continue;

        const next1 = items[i + 1];
        const next2 = items[i + 2];

        // Case 1a: LTR + RTL(bridge/accented, no Persian) + LTR -> merge all 3
        if (
          next1?.kind === 'run' &&
          next1.run.isSimpleText &&
          next2?.kind === 'run' &&
          next2.run.isSimpleText &&
          next2.run.isLtrLatin &&
          !hasPersianRe.test(next1.run.text) &&
          bridgeSafeRe.test(next1.run.text)
        ) {
          // Do not merge across standalone `)` + Persian-free separator + `(` like `(A) - (B)` if both parens are closed
          const sepText = next1.run.text;
          const isTwoSeparateParenTerms = /^\)\s*[-–—،؛/]\s*\($/.test(sepText.trim());
          if (!isTwoSeparateParenTerms) {
            cur.run.text += toLatinDigits(sepText) + next2.run.text;
            items.splice(i + 1, 2);
            changed = true;
            break;
          }
        }

        // Case 1b: LTR + RTL(starts with accented Latin like `é` at end of word, no Persian)
        if (
          next1?.kind === 'run' &&
          next1.run.isSimpleText &&
          !next1.run.isLtrLatin &&
          accentedLatinRe.test(next1.run.text) &&
          !hasPersianRe.test(next1.run.text) &&
          bridgeSafeRe.test(next1.run.text)
        ) {
          cur.run.text += toLatinDigits(next1.run.text);
          items.splice(i + 1, 1);
          changed = true;
          break;
        }

        // Case 1c: LTR with unclosed `(` followed by RTL `, ۱۹۶۰)` or `, ۱۹۶۲).` (no Persian)
        const openParens = (cur.run.text.match(/\(/g) ?? []).length;
        const closeParens = (cur.run.text.match(/\)/g) ?? []).length;
        if (
          openParens > closeParens &&
          next1?.kind === 'run' &&
          next1.run.isSimpleText &&
          !next1.run.isLtrLatin &&
          !hasPersianRe.test(next1.run.text) &&
          /^[\s,:;0-9۰-۹\-–]+\)[.,;:]?\s*$/.test(next1.run.text)
        ) {
          cur.run.text += toLatinDigits(next1.run.text.trimEnd());
          const trailingSpace = next1.run.text.match(/\s+$/)?.[0] ?? '';
          if (trailingSpace) {
            next1.run.text = trailingSpace;
          } else {
            items.splice(i + 1, 1);
          }
          changed = true;
          break;
        }
      }
    }

    // Pass 2: Move matching outer `(` and `)` directly into the LTR run so Word never flips them
    for (let i = 1; i < items.length - 1; i++) {
      const prev = items[i - 1];
      const cur = items[i];
      const next = items[i + 1];

      if (
        prev.kind === 'run' &&
        prev.run.isSimpleText &&
        prev.run.isRtl &&
        cur.kind === 'run' &&
        cur.run.isSimpleText &&
        cur.run.isLtrLatin &&
        next.kind === 'run' &&
        next.run.isSimpleText &&
        next.run.isRtl
      ) {
        const prevEndsOpenParen = /\(\s*$/.test(prev.run.text);
        const nextStartsCloseParen = /^\s*\)/.test(next.run.text);
        if (prevEndsOpenParen && nextStartsCloseParen) {
          prev.run.text = prev.run.text.replace(/\(\s*$/, '');
          next.run.text = next.run.text.replace(/^\s*\)/, '');
          cur.run.text = `(${cur.run.text.trim()})`;
        }
      }
    }

    return items
      .map((item) => {
        if (item.kind === 'other') return item.raw;
        if (!item.run.isSimpleText) return item.run.raw;
        if (item.run.text.length === 0) return '';
        return serializeTextRun(item.run.rPr, item.run.text);
      })
      .join('');
  });
}

/**
 * Scales embedded Latin runs (`style.fonts.latinFallback`) down by 1.5pt inside RTL
 * Persian documents whose body size is < 13.5pt (e.g. PubLab B Mitra 11pt -> Aptos 9.5pt,
 * footnote 10pt -> Aptos 8.5pt) to match Persian/Latin visual x-height standards.
 * (Documents with body >= 13.5pt such as Alborz 14pt already scale Latin to -2pt = 12pt.)
 */
function scaleEmbeddedLatinRuns(
  xml: string,
  style: BookStyleConfig,
  basePt: number
): string {
  if (style.direction !== 'rtl' || !style.fonts.latinFallback || style.body.fontSizePt >= 13.5) {
    return xml;
  }
  const latinFontEsc = xmlEscape(style.fonts.latinFallback);
  const fromHalfPt = Math.round(basePt * 2);
  const toHalfPt = Math.round(Math.max(8, basePt - 1.5) * 2);
  if (toHalfPt >= fromHalfPt) return xml;

  const fontMarker = `w:ascii="${latinFontEsc}"`;
  const szFrom = `w:val="${fromHalfPt}"`;

  return xml.replace(/<w:rPr>([\s\S]*?)<\/w:rPr>/g, (full, inner: string) => {
    if (!inner.includes(fontMarker)) return full;
    if (inner.includes('<w:rtl/>') || inner.includes('<w:rtl w:val="1"')) return full;
    if (!inner.includes(szFrom)) return full;
    const updated = inner
      .replace(new RegExp(`<w:sz w:val="${fromHalfPt}"\\s*/>`, 'g'), `<w:sz w:val="${toHalfPt}"/>`)
      .replace(
        new RegExp(`<w:szCs w:val="${fromHalfPt}"\\s*/>`, 'g'),
        `<w:szCs w:val="${toHalfPt}"/>`
      );
    return `<w:rPr>${updated}</w:rPr>`;
  });
}

/**
 * Styles the inner `<w:r>` inside `<w:fldSimple w:instr="SEQ ...">` so the SEQ number
 * matches the exact caption font, size, bold weight, color, and RTL direction
 * of the surrounding caption prefix (`جدول ۴-۱` or `شکل ۱-۱`).
 */
function styleSeqFieldRuns(documentXml: string, style: BookStyleConfig): string {
  const capFont = xmlEscape(style.fonts.caption);
  const capHalfPt = Math.round(style.captionFontSizePt * 2);
  const isRtl = style.direction === 'rtl';
  const isBookEditorial = !style.editorial.autoNumberHeadings && Boolean(style.headings.h4.colorHex);
  const labelColor = isBookEditorial
    ? style.headings.h4.colorHex!.replace(/^#/, '')
    : '000000';
  const rPrXml =
    `<w:rPr>` +
    `<w:rFonts w:ascii="${capFont}" w:hAnsi="${capFont}" w:eastAsia="${capFont}" w:cs="${capFont}"/>` +
    `<w:b/><w:bCs/>` +
    `<w:color w:val="${labelColor}"/>` +
    `<w:sz w:val="${capHalfPt}"/><w:szCs w:val="${capHalfPt}"/>` +
    (isRtl ? '<w:rtl/>' : '') +
    `</w:rPr>`;

  return documentXml.replace(
    /(<w:fldSimple\b(?:(?!\/?>)[^>])*w:instr="SEQ [^"]*"(?:(?!\/?>)[^>])*>)(.*?)(<\/w:fldSimple>)/gs,
    (_full, openTag: string, inner: string, closeTag: string) => {
      const styledInner = inner.replace(/<w:r>([\s\S]*?)<\/w:r>/g, (rFull, rInner: string) => {
        if (rInner.includes('<w:rPr>')) return rFull;
        return `<w:r>${rPrXml}${rInner}</w:r>`;
      });
      return `${openTag}${styledInner}${closeTag}`;
    }
  );
}

/**
 * Ensures mirrored outer-edge alignment on odd (`default`) vs. even (`even`) headers and
 * footers, resolves `STYLEREF` smartly (Heading 1 -> Heading 2 -> empty fallback so Word
 * NEVER shows `Error! No text of specified style in document.`), styles `STYLEREF` in the
 * document's Persian font, and clones front-matter default footers onto `even` pages.
 */
async function fixMirroredHeadersAndFooters(
  zip: JSZip,
  docXml: string,
  style: BookStyleConfig
): Promise<string> {
  const relsFile = zip.file('word/_rels/document.xml.rels');
  if (!relsFile) return docXml;

  let relsXml = await relsFile.async('string');
  const relMap = new Map<string, string>();
  const relRegex = /<Relationship\b[^>]*Id="([^"]+)"[^>]*Target="([^"]+)"[^>]*\/?>/g;
  let m: RegExpExecArray | null;
  while ((m = relRegex.exec(relsXml)) !== null) {
    relMap.set(m[1], m[2]);
  }

  const hasHeading1 = docXml.includes('<w:pStyle w:val="Heading1"/>');
  const hasHeading2 = docXml.includes('<w:pStyle w:val="Heading2"/>');
  const resolvedStyleRefTarget = hasHeading1
    ? 'STYLEREF &quot;Heading 1&quot;'
    : hasHeading2
      ? 'STYLEREF &quot;Heading 2&quot;'
      : null;

  const isRtl = style.direction === 'rtl';
  const bodyFont = xmlEscape(style.fonts.body);
  const headerHalfPt = Math.round(Math.max(8.5, style.body.fontSizePt - 2) * 2);
  const isFooterOuter = style.headerFooter.pageNumberPosition === 'footerOuter';
  const stylerefRPr =
    `<w:rPr>` +
    `<w:rFonts w:ascii="${bodyFont}" w:hAnsi="${bodyFont}" w:eastAsia="${bodyFont}" w:cs="${bodyFont}"/>` +
    `<w:color w:val="64748B"/>` +
    `<w:sz w:val="${headerHalfPt}"/><w:szCs w:val="${headerHalfPt}"/>` +
    (isRtl ? '<w:rtl/>' : '') +
    `</w:rPr>`;

  const updateParagraphJcAndStyle = (
    partXml: string,
    targetJc: 'start' | 'end' | 'center' | null,
    styleStyleref: boolean
  ): string => {
    let out = partXml;
    if (targetJc) {
      out = out.replace(/<w:pPr>([\s\S]*?)<\/w:pPr>/g, (_full, inner: string) => {
        let cleaned = inner;
        if (/<w:jc\b[^>]*\/>/.test(cleaned)) {
          cleaned = cleaned.replace(/<w:jc\b[^>]*\/>/g, `<w:jc w:val="${targetJc}"/>`);
        } else {
          cleaned += `<w:jc w:val="${targetJc}"/>`;
        }
        if (!cleaned.includes('<w:ind')) {
          cleaned = `<w:ind w:left="0" w:right="0" w:firstLine="0"/>${cleaned}`;
        }
        return `<w:pPr>${cleaned}</w:pPr>`;
      });
    }

    if (styleStyleref && out.includes('STYLEREF')) {
      out = out.replace(
        /<w:fldSimple\b(?:(?!\/?>)[^>])*w:instr="(STYLEREF [^"]*)"(?:(?!\/?>)[^>])*(?:\/>|>[\s\S]*?<\/w:fldSimple>)/g,
        () => {
          if (!resolvedStyleRefTarget) {
            return '';
          }
          return (
            `<w:r>${stylerefRPr}<w:fldChar w:fldCharType="begin" w:dirty="true"/></w:r>` +
            `<w:r>${stylerefRPr}<w:instrText xml:space="preserve"> ${resolvedStyleRefTarget} </w:instrText></w:r>` +
            `<w:r>${stylerefRPr}<w:fldChar w:fldCharType="separate"/></w:r>` +
            `<w:r>${stylerefRPr}<w:fldChar w:fldCharType="end"/></w:r>`
          );
        }
      );
    }

    return out;
  };

  let updatedDocXml = docXml;
  let relsModified = false;
  let contentTypesModified = false;
  const ctFile = zip.file('[Content_Types].xml');
  let ctXml = ctFile ? await ctFile.async('string') : '';
  let clonedFooterCounter = 1;

  const sectMatches = Array.from(updatedDocXml.matchAll(/<w:sectPr\b[^>]*>[\s\S]*?<\/w:sectPr>/g));
  for (const match of sectMatches) {
    const sectXml = match[0];
    let nextSectXml = sectXml;

    // 1. Headers: align default (odd) -> outer (`end`), even -> outer (`start`), and style STYLEREF
    const headerRefs = Array.from(
      sectXml.matchAll(/<w:headerReference\b[^>]*w:type="([^"]+)"[^>]*r:id="([^"]+)"[^>]*\/?>/g)
    );
    for (const hr of headerRefs) {
      const refType = hr[1];
      const rId = hr[2];
      const target = relMap.get(rId);
      if (!target) continue;
      const zipPath = target.startsWith('word/') ? target : `word/${target}`;
      const f = zip.file(zipPath);
      if (!f) continue;
      const hXml = await f.async('string');
      const targetJc =
        refType === 'even' ? 'start' : refType === 'default' ? 'end' : null;
      zip.file(zipPath, updateParagraphJcAndStyle(hXml, targetJc, true));
    }

    // 2. Footers: mirror outer alignment & clone missing `even` footer (e.g., Front Matter)
    const footerRefs = Array.from(
      sectXml.matchAll(/<w:footerReference\b[^>]*w:type="([^"]+)"[^>]*r:id="([^"]+)"[^>]*\/?>/g)
    );
    let defaultFooterId: string | undefined;
    let hasEvenFooter = false;

    for (const fr of footerRefs) {
      const refType = fr[1];
      const rId = fr[2];
      if (refType === 'default') defaultFooterId = rId;
      if (refType === 'even') hasEvenFooter = true;

      const target = relMap.get(rId);
      if (!target) continue;
      const zipPath = target.startsWith('word/') ? target : `word/${target}`;
      const f = zip.file(zipPath);
      if (!f) continue;
      const fXml = await f.async('string');
      if (isFooterOuter && (refType === 'default' || refType === 'even')) {
        const targetJc = refType === 'even' ? 'start' : 'end';
        zip.file(zipPath, updateParagraphJcAndStyle(fXml, targetJc, false));
      }
    }

    if (style.editorial.evenAndOddHeaders && defaultFooterId && !hasEvenFooter) {
      const defaultTarget = relMap.get(defaultFooterId);
      if (defaultTarget) {
        const srcZipPath = defaultTarget.startsWith('word/')
          ? defaultTarget
          : `word/${defaultTarget}`;
        const srcFile = zip.file(srcZipPath);
        if (srcFile) {
          const srcXml = await srcFile.async('string');
          const evenFileName = `footer_even_auto_${clonedFooterCounter++}.xml`;
          const evenRelId = `rIdEvenFooterAuto${clonedFooterCounter}`;
          const evenJc = isFooterOuter ? 'start' : null;
          zip.file(`word/${evenFileName}`, updateParagraphJcAndStyle(srcXml, evenJc, false));

          relsXml = relsXml.replace(
            '</Relationships>',
            `<Relationship Id="${evenRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="${evenFileName}"/></Relationships>`
          );
          relsModified = true;

          if (ctXml && !ctXml.includes(`/word/${evenFileName}`)) {
            ctXml = ctXml.replace(
              '</Types>',
              `<Override PartName="/word/${evenFileName}" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/></Types>`
            );
            contentTypesModified = true;
          }

          nextSectXml = nextSectXml.replace(
            /(<w:footerReference\b[^>]*w:type="default"[^>]*\/>)/,
            `$1<w:footerReference w:type="even" r:id="${evenRelId}"/>`
          );
        }
      }
    }

    if (nextSectXml !== sectXml) {
      updatedDocXml = updatedDocXml.replace(sectXml, nextSectXml);
    }
  }

  if (relsModified) {
    zip.file('word/_rels/document.xml.rels', relsXml);
  }
  if (contentTypesModified && ctFile) {
    zip.file('[Content_Types].xml', ctXml);
  }

  return updatedDocXml;
}

function upsertStyleDef(stylesXml: string, styleId: string, styleXml: string): string {
  const existingRegex = new RegExp(
    `<w:style\\b[^>]*w:styleId="${styleId}"[^>]*>[\\s\\S]*?<\\/w:style>`,
    'g'
  );
  if (existingRegex.test(stylesXml)) {
    return stylesXml.replace(existingRegex, styleXml);
  }
  if (stylesXml.includes('</w:styles>')) {
    return stylesXml.replace('</w:styles>', `${styleXml}</w:styles>`);
  }
  return stylesXml;
}

function enhanceStylesXml(stylesXml: string, style: BookStyleConfig): string {
  let out = stylesXml;
  const isRtl = style.direction === 'rtl';
  const contentWidthTwips = Math.round(
    Math.max(60, style.page.widthMm - style.page.marginsMm.inner - style.page.marginsMm.outer) *
      56.6929133858
  );
  const bodyFont = xmlEscape(style.fonts.body);
  const headingFont = xmlEscape(style.fonts.heading);
  const capFont = xmlEscape(style.fonts.caption);
  const bodyHalfPt = Math.round(style.body.fontSizePt * 2);
  const capHalfPt = Math.round(style.captionFontSizePt * 2);
  const isBookEditorial =
    !style.editorial.autoNumberHeadings && Boolean(style.headings.h4.colorHex);

  // 1. Ensure Normal style has <w:bidi/> in RTL documents
  if (isRtl) {
    out = out.replace(
      /(<w:style\b[^>]*w:styleId="Normal"[^>]*>)([\s\S]*?)(<\/w:style>)/,
      (full, open: string, inner: string, close: string) => {
        if (inner.includes('<w:bidi')) return full;
        if (inner.includes('<w:pPr>')) {
          return `${open}${inner.replace('<w:pPr>', '<w:pPr><w:bidi/>')}${close}`;
        }
        return `${open}${inner}<w:pPr><w:bidi/></w:pPr>${close}`;
      }
    );
  }

  // 2. Force Heading1..Heading4 default colors (black unless preset specifies colorHex) and zero first-line indent
  (['h1', 'h2', 'h3', 'h4'] as const).forEach((key, idx) => {
    const hId = `Heading${idx + 1}`;
    const targetColor = (style.headings[key].colorHex || '000000').replace(/^#/, '');
    const hRegex = new RegExp(
      `<w:style\\b[^>]*w:styleId="${hId}"[^>]*>[\\s\\S]*?<\\/w:style>`,
      'g'
    );
    out = out.replace(hRegex, (block) => {
      let updated = block;
      if (/<w:color\b[^>]*\/>/.test(updated)) {
        updated = updated.replace(/<w:color\b[^>]*\/>/g, `<w:color w:val="${targetColor}"/>`);
      } else {
        updated = updated.replace('</w:rPr>', `<w:color w:val="${targetColor}"/></w:rPr>`);
      }
      if (updated.includes('<w:pPr>') && !updated.includes('<w:ind')) {
        updated = updated.replace('<w:pPr>', '<w:pPr><w:ind w:left="0" w:right="0" w:firstLine="0"/>');
      }
      return updated;
    });
  });

  // 3. Upsert Caption style (zero first-line indent; editorial book vs strict academic thesis)
  const captionStyleXml =
    `<w:style w:type="paragraph" w:styleId="Caption">` +
    `<w:name w:val="caption"/>` +
    `<w:basedOn w:val="Normal"/>` +
    `<w:next w:val="Normal"/>` +
    `<w:pPr>` +
    (isRtl ? '<w:bidi/>' : '') +
    `<w:ind w:firstLine="0"/>` +
    `<w:jc w:val="center"/>` +
    `</w:pPr>` +
    `<w:rPr>` +
    `<w:rFonts w:ascii="${capFont}" w:hAnsi="${capFont}" w:eastAsia="${capFont}" w:cs="${capFont}"/>` +
    (isBookEditorial ? '' : '<w:b/><w:bCs/>') +
    `<w:color w:val="${isBookEditorial ? '334155' : '000000'}"/>` +
    `<w:sz w:val="${capHalfPt}"/><w:szCs w:val="${capHalfPt}"/>` +
    (isRtl ? '<w:rtl/><w:lang w:val="en-US" w:bidi="fa-IR"/>' : '') +
    `</w:rPr>` +
    `</w:style>`;
  out = upsertStyleDef(out, 'Caption', captionStyleXml);

  // 4. Upsert strict RTL TOC1/TOC2/TOC3 and TableofFigures styles using <w:bidi/> + <w:jc w:val="right"/>
  if (isRtl) {
    const tocStyleDefs = [
      { id: 'TOC1', name: 'toc 1', indent: 0, font: headingFont, size: Math.min(28, bodyHalfPt), bold: true },
      { id: 'TOC2', name: 'toc 2', indent: 240, font: bodyFont, size: bodyHalfPt, bold: false },
      { id: 'TOC3', name: 'toc 3', indent: 480, font: bodyFont, size: Math.max(22, bodyHalfPt - 2), bold: false },
      { id: 'TableofFigures', name: 'table of figures', indent: 0, font: bodyFont, size: bodyHalfPt, bold: false },
    ];

    for (const def of tocStyleDefs) {
      const xml =
        `<w:style w:type="paragraph" w:styleId="${def.id}">` +
        `<w:name w:val="${def.name}"/>` +
        `<w:basedOn w:val="Normal"/>` +
        `<w:next w:val="Normal"/>` +
        `<w:pPr>` +
        `<w:tabs><w:tab w:val="right" w:leader="dot" w:pos="${contentWidthTwips}"/></w:tabs>` +
        `<w:bidi/>` +
        `<w:spacing w:after="60" w:line="276" w:lineRule="auto"/>` +
        (def.indent > 0 ? `<w:ind w:right="${def.indent}"/>` : '') +
        `<w:jc w:val="right"/>` +
        `</w:pPr>` +
        `<w:rPr>` +
        `<w:rFonts w:ascii="${def.font}" w:hAnsi="${def.font}" w:eastAsia="${def.font}" w:cs="${def.font}"/>` +
        (def.bold ? '<w:b/><w:bCs/>' : '') +
        `<w:color w:val="000000"/>` +
        `<w:sz w:val="${def.size}"/><w:szCs w:val="${def.size}"/>` +
        `<w:rtl/><w:lang w:val="en-US" w:bidi="fa-IR"/>` +
        `</w:rPr>` +
        `</w:style>`;
      out = upsertStyleDef(out, def.id, xml);
    }
  }

  return out;
}

export async function postProcessDocxBlob(
  docxBlob: Blob,
  options: PostProcessOptions
): Promise<Blob> {
  const { style, uploadedFonts, referenceTemplate } = options;
  const zip = await JSZip.loadAsync(docxBlob);

  // 1. Update word/settings.xml for mirrorMargins, evenAndOddHeaders, updateFields & embedTrueTypeFonts
  const settingsFile = zip.file('word/settings.xml');
  if (settingsFile) {
    let settingsXml = await settingsFile.async('string');

    if (!settingsXml.includes('<w:updateFields')) {
      settingsXml = settingsXml.replace(
        '</w:settings>',
        '<w:updateFields w:val="true"/></w:settings>'
      );
    }

    if (style.page.mirrorMargins && !settingsXml.includes('<w:mirrorMargins')) {
      settingsXml = settingsXml.replace('</w:settings>', '<w:mirrorMargins/></w:settings>');
    }

    if (style.editorial.evenAndOddHeaders && !settingsXml.includes('<w:evenAndOddHeaders')) {
      settingsXml = settingsXml.replace('</w:settings>', '<w:evenAndOddHeaders/></w:settings>');
    }

    const embeddableFonts = style.fonts.embedUploadedTrueType
      ? uploadedFonts.filter(
          (f) =>
            Boolean(f.buffer) &&
            (f.format === 'ttf' || f.format === 'otf') &&
            [
              style.fonts.body,
              style.fonts.heading,
              style.fonts.footnote,
              style.fonts.caption,
              style.fonts.monospace,
            ].includes(f.family)
        )
      : [];

    if (embeddableFonts.length > 0) {
      if (!settingsXml.includes('<w:embedTrueTypeFonts')) {
        settingsXml = settingsXml.replace(
          '</w:settings>',
          '<w:embedTrueTypeFonts/><w:saveSubsetFonts w:val="0"/></w:settings>'
        );
      }

      await embedFontsIntoZip(zip, embeddableFonts);
    }

    zip.file('word/settings.xml', settingsXml);
  }

  // 2. Post-process word/document.xml
  const docFile = zip.file('word/document.xml');
  if (docFile) {
    let docXml = await docFile.async('string');
    if (docXml.includes('<m:r>')) {
      docXml = fixPersianOmmlRuns(docXml);
    }
    if (docXml.includes('<m:oMath')) {
      docXml = fixStandaloneMathParagraphs(docXml, style);
    }
    docXml = fixFullBleedCoverSection(docXml, style);
    if (docXml.includes('w:instr="TOC ')) {
      docXml = upgradeSimpleTocFieldsToComplex(docXml, style);
    }
    if (docXml.includes('w:instr="SEQ ')) {
      docXml = styleSeqFieldRuns(docXml, style);
    }
    docXml = fixBidiLatinRunsAndParentheses(docXml, style);
    docXml = scaleEmbeddedLatinRuns(docXml, style, style.body.fontSizePt);
    docXml = await fixMirroredHeadersAndFooters(zip, docXml, style);
    zip.file('word/document.xml', docXml);
  }

  // 2b. Repair BiDi English references & scale Latin runs inside word/footnotes.xml
  const footnotesFile = zip.file('word/footnotes.xml');
  if (footnotesFile) {
    let fnXml = await footnotesFile.async('string');
    fnXml = fixBidiLatinRunsAndParentheses(fnXml, style);
    fnXml = scaleEmbeddedLatinRuns(fnXml, style, style.citations.footnoteFontSizePt);
    zip.file('word/footnotes.xml', fnXml);
  }

  // 3. Inject/update RTL TOC, TableofFigures, Caption, Normal, and Heading styles
  const stylesFile = zip.file('word/styles.xml');
  if (stylesFile && !referenceTemplate?.buffer) {
    const stylesXml = await stylesFile.async('string');
    zip.file('word/styles.xml', enhanceStylesXml(stylesXml, style));
  }

  // 4. Apply Reference .docx theme & styles if user uploaded a reference template
  if (referenceTemplate?.buffer) {
    try {
      const refZip = await JSZip.loadAsync(referenceTemplate.buffer);
      const refTheme = refZip.file('word/theme/theme1.xml');
      if (refTheme) {
        zip.file('word/theme/theme1.xml', await refTheme.async('uint8array'));
      }
      const refStyles = refZip.file('word/styles.xml');
      if (refStyles) {
        zip.file('word/styles.xml', await refStyles.async('uint8array'));
      }
    } catch (err) {
      console.warn('[DocxPostProcessor] Failed to apply reference .docx template:', err);
    }
  }

  return zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
}

async function embedFontsIntoZip(zip: JSZip, fonts: FontAsset[]): Promise<void> {
  const byFamily = new Map<string, FontAsset[]>();
  for (const font of fonts) {
    const list = byFamily.get(font.family) ?? [];
    list.push(font);
    byFamily.set(font.family, list);
  }

  const fontTableRelEntries: string[] = [];
  const fontTableEntries: string[] = [];
  let relCounter = 1;

  for (const [family, variants] of byFamily.entries()) {
    const usedSlots = new Set<string>();
    const embedTags: string[] = [];

    for (const variant of variants) {
      if (!variant.buffer) continue;
      const slot = pickEmbedSlot(variant);
      if (usedSlots.has(slot)) continue;
      usedSlots.add(slot);

      const { guidBraced, guidHexNoDashes, keyBytes } = generateFontGuid();
      const odttfData = obfuscateFontToOdttf(variant.buffer, keyBytes);
      const relId = `rIdFont${relCounter++}`;
      const fontTarget = `fonts/${guidHexNoDashes}.odttf`;

      zip.file(`word/${fontTarget}`, odttfData);
      fontTableRelEntries.push(
        `<Relationship Id="${relId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/font" Target="${fontTarget}"/>`
      );
      embedTags.push(`<${slot} r:id="${relId}" w:fontKey="${guidBraced}"/>`);
    }

    if (embedTags.length > 0) {
      fontTableEntries.push(
        `<w:font w:name="${xmlEscape(family)}"><w:charset w:val="00"/><w:family w:val="auto"/><w:pitch w:val="variable"/>${embedTags.join('')}</w:font>`
      );
    }
  }

  if (fontTableEntries.length === 0) return;

  const existingFontTable = zip.file('word/fontTable.xml');
  if (existingFontTable) {
    let xml = await existingFontTable.async('string');
    if (!xml.includes('xmlns:r=')) {
      xml = xml.replace(
        '<w:fonts',
        '<w:fonts xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"'
      );
    }
    xml = xml.replace('</w:fonts>', `${fontTableEntries.join('')}</w:fonts>`);
    zip.file('word/fontTable.xml', xml);
  } else {
    const newFontTable =
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<w:fonts xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
      fontTableEntries.join('') +
      `</w:fonts>`;
    zip.file('word/fontTable.xml', newFontTable);

    const docRelsFile = zip.file('word/_rels/document.xml.rels');
    if (docRelsFile) {
      let docRels = await docRelsFile.async('string');
      if (!docRels.includes('fontTable.xml')) {
        docRels = docRels.replace(
          '</Relationships>',
          `<Relationship Id="rIdFontTable" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/fontTable" Target="fontTable.xml"/></Relationships>`
        );
        zip.file('word/_rels/document.xml.rels', docRels);
      }
    }
  }

  const existingFontRels = zip.file('word/_rels/fontTable.xml.rels');
  if (existingFontRels) {
    let relsXml = await existingFontRels.async('string');
    relsXml = relsXml.replace('</Relationships>', `${fontTableRelEntries.join('')}</Relationships>`);
    zip.file('word/_rels/fontTable.xml.rels', relsXml);
  } else {
    const newRels =
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      fontTableRelEntries.join('') +
      `</Relationships>`;
    zip.file('word/_rels/fontTable.xml.rels', newRels);
  }

  const contentTypesFile = zip.file('[Content_Types].xml');
  if (contentTypesFile) {
    let ctXml = await contentTypesFile.async('string');
    if (!ctXml.includes('Extension="odttf"')) {
      ctXml = ctXml.replace(
        '</Types>',
        `<Default Extension="odttf" ContentType="application/vnd.openxmlformats-officedocument.obfuscatedFont"/></Types>`
      );
    }
    if (!ctXml.includes('/word/fontTable.xml')) {
      ctXml = ctXml.replace(
        '</Types>',
        `<Override PartName="/word/fontTable.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.fontTable+xml"/></Types>`
      );
    }
    zip.file('[Content_Types].xml', ctXml);
  }
}
