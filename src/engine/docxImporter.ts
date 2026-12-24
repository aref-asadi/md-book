import JSZip from 'jszip';

export interface ExtractedDocxImage {
  path: string;
  fileName: string;
  mimeType: string;
  buffer: ArrayBuffer;
}

export interface DocxImportStats {
  headings: number;
  paragraphs: number;
  tables: number;
  footnotes: number;
  images: number;
  equations: number;
}

export interface DocxImportResult {
  markdown: string;
  images: ExtractedDocxImage[];
  stats: DocxImportStats;
}

function getAttr(el: Element | null | undefined, name: string): string | null {
  if (!el) return null;
  return (
    el.getAttribute(`w:${name}`) ??
    el.getAttribute(`r:${name}`) ??
    el.getAttribute(name)
  );
}

function directChildrenByLocalName(parent: Element, localName: string): Element[] {
  const out: Element[] = [];
  for (let i = 0; i < parent.childNodes.length; i++) {
    const node = parent.childNodes[i];
    if (node.nodeType === 1) {
      const el = node as Element;
      const ln = el.localName || el.nodeName.split(':').pop();
      if (ln === localName) out.push(el);
    }
  }
  return out;
}

function firstChildByLocalName(parent: Element, localName: string): Element | null {
  for (let i = 0; i < parent.childNodes.length; i++) {
    const node = parent.childNodes[i];
    if (node.nodeType === 1) {
      const el = node as Element;
      const ln = el.localName || el.nodeName.split(':').pop();
      if (ln === localName) return el;
    }
  }
  return null;
}

function findAllByLocalName(root: Document | Element, localName: string): Element[] {
  const byNs = root.getElementsByTagNameNS('*', localName);
  if (byNs.length > 0) return Array.from(byNs);
  const byPrefixed = root.getElementsByTagName(`w:${localName}`);
  if (byPrefixed.length > 0) return Array.from(byPrefixed);
  return Array.from(root.getElementsByTagName(localName));
}

function mimeFromExt(fileName: string): string {
  const ext = fileName.toLowerCase().split('.').pop();
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'gif') return 'image/gif';
  if (ext === 'bmp') return 'image/bmp';
  return 'image/jpeg';
}

function ommlNodeToLatex(el: Element): string {
  const ln = el.localName || el.nodeName.split(':').pop();

  if (ln === 't') {
    return (el.textContent || '').replace(/[\r\n]+/g, ' ');
  }

  if (ln === 'f') {
    const numEl = firstChildByLocalName(el, 'num');
    const denEl = firstChildByLocalName(el, 'den');
    const num = numEl ? ommlChildrenToLatex(numEl).trim() : '';
    const den = denEl ? ommlChildrenToLatex(denEl).trim() : '';
    return `\\frac{${num}}{${den}}`;
  }

  if (ln === 'sSup') {
    const eEl = firstChildByLocalName(el, 'e');
    const supEl = firstChildByLocalName(el, 'sup');
    return `{${eEl ? ommlChildrenToLatex(eEl).trim() : ''}}^{${supEl ? ommlChildrenToLatex(supEl).trim() : ''}}`;
  }

  if (ln === 'sSub') {
    const eEl = firstChildByLocalName(el, 'e');
    const subEl = firstChildByLocalName(el, 'sub');
    return `{${eEl ? ommlChildrenToLatex(eEl).trim() : ''}}_{${subEl ? ommlChildrenToLatex(subEl).trim() : ''}}`;
  }

  if (ln === 'sSubSup') {
    const eEl = firstChildByLocalName(el, 'e');
    const subEl = firstChildByLocalName(el, 'sub');
    const supEl = firstChildByLocalName(el, 'sup');
    return `{${eEl ? ommlChildrenToLatex(eEl).trim() : ''}}_{${subEl ? ommlChildrenToLatex(subEl).trim() : ''}}^{${supEl ? ommlChildrenToLatex(supEl).trim() : ''}}`;
  }

  if (ln === 'rad') {
    const eEl = firstChildByLocalName(el, 'e');
    const degEl = firstChildByLocalName(el, 'deg');
    const deg = degEl ? ommlChildrenToLatex(degEl).trim() : '';
    const inner = eEl ? ommlChildrenToLatex(eEl).trim() : '';
    return deg ? `\\sqrt[${deg}]{${inner}}` : `\\sqrt{${inner}}`;
  }

  if (ln === 'd') {
    const dPr = firstChildByLocalName(el, 'dPr');
    const begChr = dPr ? getAttr(firstChildByLocalName(dPr, 'begChr'), 'val') ?? '(' : '(';
    const endChr = dPr ? getAttr(firstChildByLocalName(dPr, 'endChr'), 'val') ?? ')' : ')';
    const eEls = directChildrenByLocalName(el, 'e');
    return `${begChr}${eEls.map((e) => ommlChildrenToLatex(e).trim()).join(', ')}${endChr}`;
  }

  return ommlChildrenToLatex(el);
}

function ommlChildrenToLatex(parent: Element): string {
  const parts: string[] = [];
  for (let i = 0; i < parent.childNodes.length; i++) {
    const node = parent.childNodes[i];
    if (node.nodeType === 1) {
      parts.push(ommlNodeToLatex(node as Element));
    }
  }
  return parts.join('');
}

function buildHeadingStyleMap(stylesXml: string | undefined, parser: DOMParser): Map<string, number> {
  const map = new Map<string, number>();
  if (!stylesXml) return map;

  const doc = parser.parseFromString(stylesXml, 'application/xml');
  const styles = findAllByLocalName(doc, 'style');

  for (const st of styles) {
    const styleId = (getAttr(st, 'styleId') || '').trim();
    if (!styleId) continue;

    const nameEl = firstChildByLocalName(st, 'name');
    const aliasEl = firstChildByLocalName(st, 'aliases');
    const nameVal = (getAttr(nameEl, 'val') || '').toLowerCase();
    const aliasVal = (getAttr(aliasEl, 'val') || '').toLowerCase();
    const idLower = styleId.toLowerCase();

    const m =
      idLower.match(/^heading([1-6])$/) ??
      nameVal.match(/^heading\s*([1-6])$/) ??
      aliasVal.match(/(?:تیتر|heading)\s*([1-4])/);
    if (m) {
      map.set(idLower, Math.min(4, Number(m[1])));
      continue;
    }

    const pPr = firstChildByLocalName(st, 'pPr');
    const outlineLvl = pPr ? firstChildByLocalName(pPr, 'outlineLvl') : null;
    const lvlRaw = getAttr(outlineLvl, 'val');
    if (lvlRaw !== null) {
      const lvlNum = Number(lvlRaw);
      if (Number.isFinite(lvlNum) && lvlNum >= 0 && lvlNum <= 3) {
        map.set(idLower, lvlNum + 1);
      }
    }
  }

  return map;
}

function parseDocumentRels(
  relsXml: string | undefined,
  parser: DOMParser
): Map<string, string> {
  const map = new Map<string, string>();
  if (!relsXml) return map;
  const doc = parser.parseFromString(relsXml, 'application/xml');
  const rels = findAllByLocalName(doc, 'Relationship');
  for (const rel of rels) {
    const id = rel.getAttribute('Id');
    const target = rel.getAttribute('Target');
    const type = rel.getAttribute('Type') || '';
    if (id && target && type.includes('/image')) {
      map.set(id, target.replace(/^\/+/, ''));
    }
  }
  return map;
}

interface RawInlineSegment {
  kind: 'text' | 'math';
  text: string;
  bold: boolean;
  italic: boolean;
}

function extractInlineTextFromParagraph(
  p: Element,
  footnoteMap: Map<string, string>,
  usedFootnoteIds: Set<string>,
  imageRelToAssetPath: Map<string, string>,
  stats: DocxImportStats
): { text: string; imagePaths: string[]; hasExplicitPageBreak: boolean; isStandaloneMath: boolean } {
  const rawSegments: RawInlineSegment[] = [];
  const imagePaths: string[] = [];
  let hasExplicitPageBreak = false;
  let mathCountInPara = 0;
  let nonMathTextLen = 0;

  const pushTextSegment = (text: string, bold: boolean, italic: boolean) => {
    if (!text) return;
    const prev = rawSegments[rawSegments.length - 1];
    // Merge adjacent runs with identical bold/italic flags (also absorbs whitespace between identical runs)
    if (prev && prev.kind === 'text' && prev.bold === bold && prev.italic === italic) {
      prev.text += text;
      return;
    }
    rawSegments.push({ kind: 'text', text, bold, italic });
  };

  const walkNode = (container: Element) => {
    for (let i = 0; i < container.childNodes.length; i++) {
      const node = container.childNodes[i];
      if (node.nodeType !== 1) continue;
      const el = node as Element;
      const ln = el.localName || el.nodeName.split(':').pop();

      if (ln === 'hyperlink' || ln === 'smartTag' || ln === 'sdt' || ln === 'sdtContent') {
        walkNode(el);
        continue;
      }

      if (ln === 'oMathPara' || ln === 'oMath') {
        const latex = ommlChildrenToLatex(el).replace(/\s+/g, ' ').trim();
        if (latex) {
          mathCountInPara += 1;
          stats.equations += 1;
          rawSegments.push({ kind: 'math', text: `$${latex}$`, bold: false, italic: false });
        }
        continue;
      }

      if (ln !== 'r') continue;

      const rPr = firstChildByLocalName(el, 'rPr');
      const bEl = rPr ? firstChildByLocalName(rPr, 'b') ?? firstChildByLocalName(rPr, 'bCs') : null;
      const iEl = rPr ? firstChildByLocalName(rPr, 'i') ?? firstChildByLocalName(rPr, 'iCs') : null;
      const isBold = Boolean(bEl && getAttr(bEl, 'val') !== '0' && getAttr(bEl, 'val') !== 'false');
      const isItalic = Boolean(iEl && getAttr(iEl, 'val') !== '0' && getAttr(iEl, 'val') !== 'false');

      let runText = '';
      for (let j = 0; j < el.childNodes.length; j++) {
        const child = el.childNodes[j];
        if (child.nodeType !== 1) continue;
        const cEl = child as Element;
        const cln = cEl.localName || cEl.nodeName.split(':').pop();

        if (cln === 't') {
          runText += cEl.textContent || '';
        } else if (cln === 'tab') {
          runText += ' ';
        } else if (cln === 'br') {
          if (getAttr(cEl, 'type') === 'page') {
            hasExplicitPageBreak = true;
          } else {
            runText += '  \n';
          }
        } else if (cln === 'footnoteReference') {
          const fnId = getAttr(cEl, 'id');
          if (fnId && footnoteMap.has(fnId)) {
            usedFootnoteIds.add(fnId);
            runText += `[^fn${fnId}]`;
          }
        } else if (cln === 'drawing' || cln === 'pict') {
          const blips = findAllByLocalName(cEl, 'blip');
          for (const blip of blips) {
            const embedId = getAttr(blip, 'embed');
            if (embedId && imageRelToAssetPath.has(embedId)) {
              imagePaths.push(imageRelToAssetPath.get(embedId)!);
            }
          }
        }
      }

      if (!runText) continue;
      nonMathTextLen += runText.trim().length;
      pushTextSegment(runText, isBold, isItalic);
    }
  };

  walkNode(p);

  // Merge whitespace-only segments sitting between two segments with the same bold/italic style
  const merged: RawInlineSegment[] = [];
  for (let idx = 0; idx < rawSegments.length; idx++) {
    const seg = rawSegments[idx];
    const prev = merged[merged.length - 1];
    const next = rawSegments[idx + 1];
    if (
      seg.kind === 'text' &&
      /^\s+$/.test(seg.text) &&
      prev &&
      prev.kind === 'text' &&
      next &&
      next.kind === 'text' &&
      prev.bold === next.bold &&
      prev.italic === next.italic
    ) {
      prev.text += seg.text + next.text;
      idx += 1;
      continue;
    }
    if (
      prev &&
      prev.kind === 'text' &&
      seg.kind === 'text' &&
      prev.bold === seg.bold &&
      prev.italic === seg.italic
    ) {
      prev.text += seg.text;
      continue;
    }
    merged.push({ ...seg });
  }

  const parts = merged.map((seg) => {
    if (seg.kind === 'math') return seg.text;
    const leading = seg.text.match(/^\s*/)?.[0] ?? '';
    const trailing = seg.text.match(/\s*$/)?.[0] ?? '';
    const core = seg.text.slice(leading.length, seg.text.length - trailing.length);
    if (!core) return seg.text;
    let formatted = core;
    if (seg.bold && seg.italic) formatted = `***${formatted}***`;
    else if (seg.bold) formatted = `**${formatted}**`;
    else if (seg.italic) formatted = `*${formatted}*`;
    return `${leading}${formatted}${trailing}`;
  });

  const joined = parts
    .join('')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();

  const isStandaloneMath =
    mathCountInPara === 1 &&
    nonMathTextLen === 0 &&
    joined.startsWith('$') &&
    joined.endsWith('$');

  return { text: joined, imagePaths, hasExplicitPageBreak, isStandaloneMath };
}

function parseFootnotesXml(footnotesXml: string | undefined, parser: DOMParser): Map<string, string> {
  const map = new Map<string, string>();
  if (!footnotesXml) return map;

  const doc = parser.parseFromString(footnotesXml, 'application/xml');
  const fnEls = findAllByLocalName(doc, 'footnote');

  for (const fn of fnEls) {
    const id = getAttr(fn, 'id');
    const type = getAttr(fn, 'type');
    if (!id || type === 'separator' || type === 'continuationSeparator') continue;
    const numId = Number(id);
    if (Number.isFinite(numId) && numId <= 0) continue;

    const paras = directChildrenByLocalName(fn, 'p')
      .map((p) => {
        const texts = findAllByLocalName(p, 't').map((t) => t.textContent || '');
        return texts.join('').trim();
      })
      .filter(Boolean);

    if (paras.length > 0) {
      map.set(id, paras.join('\n\n    '));
    }
  }

  return map;
}

function convertTableToMarkdown(
  tbl: Element,
  footnoteMap: Map<string, string>,
  usedFootnoteIds: Set<string>,
  imageRelToAssetPath: Map<string, string>,
  stats: DocxImportStats
): { markdown: string; matrix: string[][] } {
  const rows = directChildrenByLocalName(tbl, 'tr');
  if (rows.length === 0) return { markdown: '', matrix: [] };

  const matrix: string[][] = [];
  for (const tr of rows) {
    const cells = directChildrenByLocalName(tr, 'tc');
    const rowValues = cells.map((tc) => {
      const paras = directChildrenByLocalName(tc, 'p')
        .map(
          (p) =>
            extractInlineTextFromParagraph(
              p,
              footnoteMap,
              usedFootnoteIds,
              imageRelToAssetPath,
              stats
            ).text
        )
        .filter(Boolean);
      return paras.join(' ').replace(/\|/g, '\\|').replace(/\n/g, ' ').trim();
    });
    if (rowValues.length > 0) matrix.push(rowValues);
  }

  if (matrix.length === 0) return { markdown: '', matrix: [] };
  const colCount = Math.max(...matrix.map((r) => r.length));
  const normalizeRow = (r: string[]) => {
    const padded = [...r];
    while (padded.length < colCount) padded.push('');
    return `| ${padded.join(' | ')} |`;
  };

  const lines: string[] = [
    normalizeRow(matrix[0]),
    `| ${Array(colCount).fill('---').join(' | ')} |`,
    ...matrix.slice(1).map(normalizeRow),
  ];

  return { markdown: lines.join('\n'), matrix };
}

function stripMdFormatting(text: string): string {
  return text.replace(/[*_`]/g, '').trim();
}

function stripLeadingHeadingNumber(text: string): string {
  return text.replace(/^[۰-۹0-9]+(?:[.\-–/٫,][۰-۹0-9]+)*\s*[.\-–:：]?\s+/, '').trim();
}

interface RawDocItem {
  kind: 'heading' | 'paragraph' | 'list' | 'quote' | 'table' | 'image' | 'math' | 'pagebreak';
  text: string;
  level?: number;
  imagePath?: string;
  tableMatrix?: string[][];
}

/**
 * Post-processes imported Word items into clean Markdown-First structure when a Persian
 * academic thesis is detected:
 * - Extracts cover metadata, Bismillah image, and student signature into YAML Frontmatter
 * - Converts Declaration, Copyright, Dedication, Acknowledgements, Abstract, Abbreviations,
 *   English Declaration, English Abstract, and English Title Page into `:::` / frontmatter
 * - Removes stale Word-generated TOC / LOT / LOF pages (since md-book builds live fields)
 * - Converts `جدول X-Y ...` before tables to `جدول: ...` and `شکل X-Y ...` after images into alt text
 */
function structureImportedThesis(items: RawDocItem[]): string | null {
  const plainTexts = items.map((it) => stripMdFormatting(it.text));
  const chapter1Idx = items.findIndex(
    (it, idx) =>
      (it.kind === 'heading' || it.kind === 'paragraph') &&
      /^(?:[۰-۹0-9]+[.\s-]*)?فصل\s+اول\b/.test(plainTexts[idx]) &&
      idx > 5
  );

  // Only engage Thesis structuring if we clearly detect a Persian thesis with Chapter 1
  const hasThesisMarkers =
    chapter1Idx !== -1 &&
    plainTexts
      .slice(0, chapter1Idx)
      .some((t) => /دانشگاه\s+علوم\s+پزشکی|اظهارنامه\s+دانشجو|حق\s+چاپ|چکیده/.test(t));

  if (!hasThesisMarkers) return null;

  const frontMeta: Record<string, string> = {};
  const blocks: string[] = [];

  // 1. Parse Front-Matter (items[0 .. chapter1Idx - 1])
  type FmSection =
    | 'cover'
    | 'declaration'
    | 'copyright'
    | 'dedication'
    | 'acknowledgements'
    | 'abstract'
    | 'abbreviations'
    | 'skip_toc';

  let fmSection: FmSection = 'cover';
  const coverLines: string[] = [];
  const sectionBuffers: Record<string, string[]> = {
    declaration: [],
    copyright: [],
    dedication: [],
    acknowledgements: [],
    abstract: [],
    abbreviations: [],
  };

  for (let i = 0; i < chapter1Idx; i++) {
    const it = items[i];
    const plain = plainTexts[i];

    if (it.kind === 'pagebreak') continue;

    // Detect Bismillah image (first image in cover area)
    if (it.kind === 'image' && it.imagePath) {
      if (fmSection === 'cover' && !frontMeta.bismillah) {
        frontMeta.bismillah = it.imagePath;
      } else if (
        (fmSection === 'declaration' || fmSection === 'copyright') &&
        !frontMeta.signature
      ) {
        frontMeta.signature = it.imagePath;
      }
      continue;
    }

    // Section transitions in front matter
    if (/^اظهار\s*نامه\s+دانشجو/.test(plain)) {
      fmSection = 'declaration';
      continue;
    }
    if (/^حق\s*چاپ/.test(plain)) {
      fmSection = 'copyright';
      continue;
    }
    if (/^تقدیم\s*به/.test(plain)) {
      fmSection = 'dedication';
      continue;
    }
    if (/^(?:سپاسگزاری|سپاس\s+بیکران|تقدیر\s+و\s+تشکر)/.test(plain)) {
      fmSection = 'acknowledgements';
      continue;
    }
    if (/^چکیده(?:\s+فارسی)?\s*[:：]?$/.test(plain)) {
      fmSection = 'abstract';
      continue;
    }
    if (/^(?:فهرست\s+علائم\s+و\s+)?اختصارات\s*[:：]?$/.test(plain)) {
      fmSection = 'abbreviations';
      continue;
    }
    if (/^فهرست\s+(?:مطالب|جداول|جدول|شکل|اشکال|نمودار)/.test(plain)) {
      fmSection = 'skip_toc';
      continue;
    }

    if (fmSection === 'skip_toc') continue;

    if (fmSection === 'cover') {
      if (plain && !/^بسم\s+الله/.test(plain)) {
        coverLines.push(plain);
      }
      continue;
    }

    if (fmSection === 'abbreviations' && it.kind === 'table' && it.tableMatrix) {
      for (const row of it.tableMatrix) {
        if (row.length >= 2) {
          const a = stripMdFormatting(row[0]);
          const b = stripMdFormatting(row[1]);
          if (a && b) {
            // Put shorter acronym on left
            const [sym, meaning] = a.length <= b.length ? [a, b] : [b, a];
            sectionBuffers.abbreviations.push(`${sym} | ${meaning}`);
          }
        }
      }
      continue;
    }

    if (
      (fmSection === 'declaration' || fmSection === 'copyright') &&
      /^(?:امضای\s+دان|نام\s+و\s+نام\s+خانوادگی\s+دانشجو|امضاء\s+و\s+تاریخ|تاریخ$)/.test(plain)
    ) {
      continue;
    }

    if (plain) {
      sectionBuffers[fmSection]?.push(it.text);
    }
  }

  // Extract structured cover fields from coverLines
  for (let c = 0; c < coverLines.length; c++) {
    const ln = coverLines[c];
    const next = coverLines[c + 1] ?? '';
    if (/^دانشگاه\s+/.test(ln) && !frontMeta.university) {
      frontMeta.university = ln;
    } else if (/^دانشکده\s+/.test(ln) && !frontMeta.faculty) {
      frontMeta.faculty = ln;
    } else if (/^پایان‌?نامه\s+/.test(ln) && !frontMeta.degree) {
      frontMeta.degree = ln;
    } else if (/^عنوان\s*[:：]?$/.test(ln) && next) {
      frontMeta.title = next;
      c += 1;
    } else if (/^استاد(?:ان)?\s+راهنما\s*[:：]?$/.test(ln) && next) {
      frontMeta.supervisor = next;
      c += 1;
    } else if (/^استاد(?:ان)?\s+مشاور\s*[:：]?$/.test(ln) && next) {
      frontMeta.advisor = next;
      c += 1;
    } else if (/^نگارنده\s*[:：]?$/.test(ln) && next) {
      frontMeta.author = next;
      c += 1;
    } else if (/^شماره\s+پایان‌?نامه\s*[:：]?\s*(.+)$/.test(ln)) {
      const m = ln.match(/^شماره\s+پایان‌?نامه\s*[:：]?\s*(.+)$/);
      if (m) frontMeta.register_number = m[1].trim();
    } else if (
      /(?:فروردین|اردیبهشت|خرداد|تیر|مرداد|شهریور|مهر|آبان|آذر|دی|بهمن|اسفند|بهار|تابستان|پاییز|زمستان)\s+[۰-۹0-9]{4}/.test(
        ln
      ) &&
      !frontMeta.year
    ) {
      frontMeta.year = ln;
    }
  }

  if (!frontMeta.bismillah) frontMeta.bismillah = 'true';

  // 2. Scan Back-Matter (English Abstract, Declaration, English Title Page) from the tail
  let bodyEndIdx = items.length;
  const enAbstractLines: string[] = [];
  const enDeclLines: string[] = [];
  const enTitleLines: string[] = [];

  const enStartIdx = items.findIndex(
    (it, idx) =>
      idx > chapter1Idx &&
      (it.kind === 'heading' || it.kind === 'paragraph') &&
      /^(?:Abstract\s*[:：]?|Declaration\s*[:：]?)$/i.test(plainTexts[idx])
  );

  if (enStartIdx !== -1) {
    bodyEndIdx = enStartIdx;
    let enMode: 'abstract' | 'declaration' | 'title' | 'skip' = 'abstract';
    for (let j = enStartIdx; j < items.length; j++) {
      const it = items[j];
      const plain = plainTexts[j];
      if (it.kind === 'pagebreak') continue;
      if (it.kind === 'image' && it.imagePath) {
        if (enMode === 'declaration' && !frontMeta.signature) {
          frontMeta.signature = it.imagePath;
        }
        continue;
      }

      if (/^Abstract\s*[:：]?$/i.test(plain)) {
        enMode = 'abstract';
        continue;
      }
      if (/^Declaration\s*[:：]?$/i.test(plain)) {
        enMode = 'declaration';
        continue;
      }
      if (/^ترجمان\s*دانش/.test(plain)) {
        enMode = 'skip';
        continue;
      }
      if (/^Alborz\s+university/i.test(plain)) {
        enMode = 'title';
        enTitleLines.push(plain);
        continue;
      }
      if (enMode === 'skip') continue;

      if (enMode === 'abstract' && plain) {
        enAbstractLines.push(plain);
      } else if (enMode === 'declaration' && plain) {
        if (/^(?:Student'?s\s+Name|Date\s+and\s+Signature)/i.test(plain)) continue;
        enDeclLines.push(plain);
      } else if (enMode === 'title' && plain) {
        enTitleLines.push(plain);
      }
    }

    for (let t = 0; t < enTitleLines.length; t++) {
      const ln = enTitleLines[t];
      const next = enTitleLines[t + 1] ?? '';
      if (/^Alborz\s+university/i.test(ln)) frontMeta.en_university = ln;
      else if (/^(?:Faculty|School)\s+of/i.test(ln)) frontMeta.en_faculty = ln;
      else if (/^A\s+thesis/i.test(ln)) frontMeta.en_degree = ln;
      else if (/^Title\s*:?$/i.test(ln) && next) {
        frontMeta.en_title = next;
        t += 1;
      } else if (/^Supervisor(?:\(s\))?\s*:?$/i.test(ln) && next) {
        frontMeta.en_supervisor = next;
        t += 1;
      } else if (/^(?:Advisor|Consultant)(?:\(s\))?\s*:?$/i.test(ln) && next) {
        frontMeta.en_consultant = next;
        t += 1;
      } else if (/^By\s*:?$/i.test(ln) && next) {
        frontMeta.en_author = next;
        t += 1;
      } else if (/^Year\s*:?$/i.test(ln) && next) {
        frontMeta.en_year = next;
        t += 1;
      } else if (/^Year\s*:\s*(.+)$/i.test(ln)) {
        frontMeta.en_year = ln.replace(/^Year\s*:\s*/i, '').trim();
      }
    }
  }

  // 3. Emit YAML Frontmatter
  const yamlLines = ['---', 'preset: academic-alborz-thesis'];
  const orderedKeys = [
    'title',
    'author',
    'year',
    'university',
    'faculty',
    'degree',
    'supervisor',
    'advisor',
    'register_number',
    'bismillah',
    'signature',
    'en_title',
    'en_university',
    'en_faculty',
    'en_degree',
    'en_supervisor',
    'en_consultant',
    'en_author',
    'en_year',
  ];
  for (const k of orderedKeys) {
    if (frontMeta[k]) {
      yamlLines.push(`${k}: ${frontMeta[k]}`);
    }
  }
  yamlLines.push('toc: true', 'lot: auto', 'lof: auto', 'loc: auto', '---');
  blocks.push(yamlLines.join('\n'));

  // 4. Emit Front-Matter Structural Blocks
  if (sectionBuffers.declaration.length > 0) {
    blocks.push(`:::declaration\n${sectionBuffers.declaration.join('\n\n')}\n:::`);
  }
  if (sectionBuffers.copyright.length > 0) {
    blocks.push(`:::copyright\n${sectionBuffers.copyright.join('\n')}\n:::`);
  }
  if (sectionBuffers.dedication.length > 0) {
    blocks.push(`:::dedication\n${sectionBuffers.dedication.join('\n\n')}\n:::`);
  }
  if (sectionBuffers.acknowledgements.length > 0) {
    blocks.push(`:::acknowledgements\n${sectionBuffers.acknowledgements.join('\n\n')}\n:::`);
  }
  if (sectionBuffers.abstract.length > 0) {
    blocks.push(`:::abstract\n${sectionBuffers.abstract.join('\n\n')}\n:::`);
  }
  if (sectionBuffers.abbreviations.length > 0) {
    blocks.push(`:::abbreviations\n${sectionBuffers.abbreviations.join('\n')}\n:::`);
  }

  // 5. Emit Clean Main Body (items[chapter1Idx .. bodyEndIdx - 1])
  for (let i = chapter1Idx; i < bodyEndIdx; i++) {
    const it = items[i];
    const plain = plainTexts[i];

    if (it.kind === 'pagebreak') {
      continue;
    }

    // Merge `جدول X-Y <title>` directly before a table into `جدول: <title>` (eliminates duplicate captions)
    if (
      it.kind === 'paragraph' &&
      /^جدول\s+[۰-۹0-9]+[-–.][۰-۹0-9]+/.test(plain) &&
      items[i + 1]?.kind === 'table'
    ) {
      const cleanCap = plain.replace(/^جدول\s+[۰-۹0-9]+[-–.][۰-۹0-9]+\s*[:：.\-]?\s*/, '').trim();
      blocks.push(`جدول: ${cleanCap || plain}`);
      continue;
    }

    // Attach `شکل X-Y <title>` or `نمودار X-Y <title>` directly after an image into its alt text
    if (it.kind === 'image' && it.imagePath) {
      const nextPlain = plainTexts[i + 1] ?? '';
      const figMatch = nextPlain.match(/^شکل\s+[۰-۹0-9]+[-–.][۰-۹0-9]+\s*[:：.\-]?\s*(.+)$/);
      const chartMatch = nextPlain.match(/^نمودار\s+[۰-۹0-9]+[-–.][۰-۹0-9]+\s*[:：.\-]?\s*(.+)$/);
      if (chartMatch) {
        blocks.push(`![نمودار: ${chartMatch[1].trim()}](${it.imagePath})`);
        i += 1;
      } else if (figMatch) {
        blocks.push(`![${figMatch[1].trim()}](${it.imagePath})`);
        i += 1;
      } else {
        blocks.push(`![${it.text}](${it.imagePath})`);
      }
      continue;
    }

    if (it.kind === 'heading') {
      const lvl = it.level ?? 2;
      const cleanTitle =
        lvl === 1
          ? stripMdFormatting(it.text).replace(/^[۰-۹0-9]+[.\s-]+(?=فصل)/, '')
          : stripLeadingHeadingNumber(stripMdFormatting(it.text));
      // Combine `فصل اول` + immediate short subtitle paragraph into `# فصل اول: کلیات و بیان مسئله`
      if (
        lvl === 1 &&
        /^فصل\s+(?:اول|دوم|سوم|چهارم|پنجم|ششم|هفتم|هشتم|نهم|دهم|\d+|[۰-۹]+)$/.test(cleanTitle) &&
        items[i + 1]?.kind === 'paragraph' &&
        plainTexts[i + 1].length <= 75 &&
        !/[.؟!]$/.test(plainTexts[i + 1])
      ) {
        blocks.push(`# ${cleanTitle}: ${plainTexts[i + 1]}`);
        i += 1;
      } else {
        blocks.push(`${'#'.repeat(lvl)} ${cleanTitle}`);
      }
      continue;
    }

    if (it.kind === 'list') {
      blocks.push(`- ${it.text}`);
    } else if (it.kind === 'quote') {
      blocks.push(`> ${it.text}`);
    } else if (it.kind === 'math') {
      blocks.push(`$$${it.text}$$`);
    } else if (it.kind === 'table') {
      blocks.push(it.text);
    } else if (it.text) {
      blocks.push(it.text);
    }
  }

  // 6. Emit English Back-Matter Structural Blocks
  if (enDeclLines.length > 0) {
    blocks.push(`:::english-declaration\n${enDeclLines.join('\n\n')}\n:::`);
  }
  if (enAbstractLines.length > 0) {
    blocks.push(`:::english-abstract\n${enAbstractLines.join('\n\n')}\n:::`);
  }

  return blocks.join('\n\n') + '\n';
}

export async function importDocxToMarkdown(file: File): Promise<DocxImportResult> {
  const buffer = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(buffer);
  const parser = new DOMParser();

  const documentXml = await zip.file('word/document.xml')?.async('string');
  if (!documentXml) {
    throw new Error('فایل Word معتبر نیست: word/document.xml پیدا نشد.');
  }

  const stylesXml = await zip.file('word/styles.xml')?.async('string');
  const footnotesXml = await zip.file('word/footnotes.xml')?.async('string');
  const relsXml = await zip.file('word/_rels/document.xml.rels')?.async('string');

  const headingStyleMap = buildHeadingStyleMap(stylesXml, parser);
  const footnoteMap = parseFootnotesXml(footnotesXml, parser);
  const relToMediaTarget = parseDocumentRels(relsXml, parser);
  const usedFootnoteIds = new Set<string>();

  const extractedImages: ExtractedDocxImage[] = [];
  const imageRelToAssetPath = new Map<string, string>();
  const targetToAssetPath = new Map<string, string>();
  const prefixSlug =
    file.name.replace(/\.docx$/i, '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 12) || 'doc';

  for (const [relId, target] of relToMediaTarget.entries()) {
    const zipPath = target.startsWith('word/') ? target : `word/${target}`;
    if (targetToAssetPath.has(zipPath)) {
      imageRelToAssetPath.set(relId, targetToAssetPath.get(zipPath)!);
      continue;
    }
    const imgFile = zip.file(zipPath);
    if (!imgFile) continue;
    const rawName = zipPath.split('/').pop() || `image-${extractedImages.length + 1}.png`;
    const fileName = `${prefixSlug}-${rawName}`;
    const assetPath = `assets/${fileName}`;
    const imgBuf = await imgFile.async('arraybuffer');
    extractedImages.push({
      path: assetPath,
      fileName,
      mimeType: mimeFromExt(fileName),
      buffer: imgBuf,
    });
    targetToAssetPath.set(zipPath, assetPath);
    imageRelToAssetPath.set(relId, assetPath);
  }

  const docDom = parser.parseFromString(documentXml, 'application/xml');
  const bodyEl = findAllByLocalName(docDom, 'body')[0];
  if (!bodyEl) {
    throw new Error('ساختار بدنه فایل Word قابل خواندن نیست.');
  }

  const items: RawDocItem[] = [];
  const stats: DocxImportStats = {
    headings: 0,
    paragraphs: 0,
    tables: 0,
    footnotes: 0,
    images: 0,
    equations: 0,
  };

  for (let i = 0; i < bodyEl.childNodes.length; i++) {
    const node = bodyEl.childNodes[i];
    if (node.nodeType !== 1) continue;
    const el = node as Element;
    const ln = el.localName || el.nodeName.split(':').pop();

    if (ln === 'tbl') {
      const { markdown: mdTable, matrix } = convertTableToMarkdown(
        el,
        footnoteMap,
        usedFootnoteIds,
        imageRelToAssetPath,
        stats
      );
      if (mdTable) {
        items.push({ kind: 'table', text: mdTable, tableMatrix: matrix });
        stats.tables += 1;
      }
      continue;
    }

    if (ln !== 'p') continue;

    const pPr = firstChildByLocalName(el, 'pPr');
    const pStyleEl = pPr ? firstChildByLocalName(pPr, 'pStyle') : null;
    const styleId = (getAttr(pStyleEl, 'val') || '').toLowerCase();
    const hasPageBreakBefore = Boolean(pPr && firstChildByLocalName(pPr, 'pageBreakBefore'));

    const { text, imagePaths, hasExplicitPageBreak, isStandaloneMath } =
      extractInlineTextFromParagraph(
        el,
        footnoteMap,
        usedFootnoteIds,
        imageRelToAssetPath,
        stats
      );

    if (hasPageBreakBefore) {
      items.push({ kind: 'pagebreak', text: '' });
    }

    for (const imgPath of imagePaths) {
      const alt = text ? stripMdFormatting(text).slice(0, 120) : '';
      items.push({ kind: 'image', text: alt, imagePath: imgPath });
      stats.images += 1;
    }

    if (!text) {
      if (hasExplicitPageBreak) items.push({ kind: 'pagebreak', text: '' });
      continue;
    }

    if (imagePaths.length > 0 && text.length <= 120) {
      if (hasExplicitPageBreak) items.push({ kind: 'pagebreak', text: '' });
      continue;
    }

    if (isStandaloneMath) {
      items.push({ kind: 'math', text: text.slice(1, -1).trim() });
      stats.paragraphs += 1;
      if (hasExplicitPageBreak) items.push({ kind: 'pagebreak', text: '' });
      continue;
    }

    const numPr = pPr ? firstChildByLocalName(pPr, 'numPr') : null;
    const ilvlRaw = numPr ? getAttr(firstChildByLocalName(numPr, 'ilvl'), 'val') : null;
    const ilvlNum = ilvlRaw !== null ? Number(ilvlRaw) : null;

    let headingLevel: number | undefined = headingStyleMap.get(styleId);
    if (!headingLevel) {
      const directMatch = styleId.match(/^heading([1-6])$/);
      if (directMatch) {
        headingLevel = Math.min(4, Number(directMatch[1]));
      } else if (styleId === 'title') {
        headingLevel = 1;
      } else if (pPr) {
        const outlineEl = firstChildByLocalName(pPr, 'outlineLvl');
        const lvlRaw = getAttr(outlineEl, 'val');
        if (lvlRaw !== null) {
          const n = Number(lvlRaw);
          if (Number.isFinite(n) && n >= 0 && n <= 3) headingLevel = n + 1;
        }
      }
    }

    // Refine heading level using Word multilevel list depth (`ilvl=2` -> H3) or explicit 3-part numbering (`3.5.1`)
    const plain = stripMdFormatting(text);
    if (headingLevel && headingLevel === 2 && ilvlNum === 2) {
      headingLevel = 3;
    } else if (
      !headingLevel &&
      /^[۰-۹0-9]+[.\-–٫][۰-۹0-9]+[.\-–٫][۰-۹0-9]+\s+/.test(plain) &&
      plain.length <= 100
    ) {
      headingLevel = 3;
    }

    if (headingLevel) {
      items.push({ kind: 'heading', level: headingLevel, text });
      stats.headings += 1;
    } else if (numPr) {
      items.push({ kind: 'list', text });
      stats.paragraphs += 1;
    } else if (/quote/.test(styleId)) {
      items.push({ kind: 'quote', text });
      stats.paragraphs += 1;
    } else {
      items.push({ kind: 'paragraph', text });
      stats.paragraphs += 1;
    }

    if (hasExplicitPageBreak) {
      items.push({ kind: 'pagebreak', text: '' });
    }
  }

  // Try smart thesis structuring first; fall back to clean flat Markdown for general Word documents
  const structuredThesis = structureImportedThesis(items);
  let finalMarkdown: string;

  if (structuredThesis) {
    finalMarkdown = structuredThesis;
  } else {
    const blocks: string[] = [];
    for (const it of items) {
      if (it.kind === 'pagebreak') {
        if (blocks.length > 0 && blocks[blocks.length - 1] !== '<!-- pagebreak -->') {
          blocks.push('<!-- pagebreak -->');
        }
      } else if (it.kind === 'image' && it.imagePath) {
        blocks.push(`![${it.text}](${it.imagePath})`);
      } else if (it.kind === 'math') {
        blocks.push(`$$${it.text}$$`);
      } else if (it.kind === 'heading') {
        const cleanH = it.text.replace(/^\*\*(.+)\*\*$/, '$1').trim();
        blocks.push(`${'#'.repeat(it.level ?? 2)} ${cleanH}`);
      } else if (it.kind === 'list') {
        blocks.push(`- ${it.text}`);
      } else if (it.kind === 'quote') {
        blocks.push(`> ${it.text}`);
      } else {
        blocks.push(it.text);
      }
    }
    finalMarkdown = blocks.join('\n\n') + '\n';
  }

  if (usedFootnoteIds.size > 0) {
    const fnDefs: string[] = [];
    for (const fnId of usedFootnoteIds) {
      const body = footnoteMap.get(fnId);
      if (body) {
        fnDefs.push(`[^fn${fnId}]: ${body}`);
        stats.footnotes += 1;
      }
    }
    if (fnDefs.length > 0) {
      finalMarkdown += `\n${fnDefs.join('\n\n')}\n`;
    }
  }

  return {
    markdown: finalMarkdown,
    images: extractedImages,
    stats,
  };
}
