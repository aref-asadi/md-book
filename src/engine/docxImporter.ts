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

/**
 * Recursively converts an OpenXML OMML math node (`<m:oMath>` or child) into LaTeX.
 */
function ommlNodeToLatex(el: Element): string {
  const ln = el.localName || el.nodeName.split(':').pop();

  if (ln === 't') {
    return el.textContent || '';
  }

  if (ln === 'f') {
    const numEl = firstChildByLocalName(el, 'num');
    const denEl = firstChildByLocalName(el, 'den');
    const num = numEl ? ommlChildrenToLatex(numEl) : '';
    const den = denEl ? ommlChildrenToLatex(denEl) : '';
    return `\\frac{${num}}{${den}}`;
  }

  if (ln === 'sSup') {
    const eEl = firstChildByLocalName(el, 'e');
    const supEl = firstChildByLocalName(el, 'sup');
    return `{${eEl ? ommlChildrenToLatex(eEl) : ''}}^{${supEl ? ommlChildrenToLatex(supEl) : ''}}`;
  }

  if (ln === 'sSub') {
    const eEl = firstChildByLocalName(el, 'e');
    const subEl = firstChildByLocalName(el, 'sub');
    return `{${eEl ? ommlChildrenToLatex(eEl) : ''}}_{${subEl ? ommlChildrenToLatex(subEl) : ''}}`;
  }

  if (ln === 'sSubSup') {
    const eEl = firstChildByLocalName(el, 'e');
    const subEl = firstChildByLocalName(el, 'sub');
    const supEl = firstChildByLocalName(el, 'sup');
    return `{${eEl ? ommlChildrenToLatex(eEl) : ''}}_{${subEl ? ommlChildrenToLatex(subEl) : ''}}^{${supEl ? ommlChildrenToLatex(supEl) : ''}}`;
  }

  if (ln === 'rad') {
    const eEl = firstChildByLocalName(el, 'e');
    const degEl = firstChildByLocalName(el, 'deg');
    const deg = degEl ? ommlChildrenToLatex(degEl).trim() : '';
    const inner = eEl ? ommlChildrenToLatex(eEl) : '';
    return deg ? `\\sqrt[${deg}]{${inner}}` : `\\sqrt{${inner}}`;
  }

  if (ln === 'd') {
    const dPr = firstChildByLocalName(el, 'dPr');
    const begChr = dPr ? getAttr(firstChildByLocalName(dPr, 'begChr'), 'val') ?? '(' : '(';
    const endChr = dPr ? getAttr(firstChildByLocalName(dPr, 'endChr'), 'val') ?? ')' : ')';
    const eEls = directChildrenByLocalName(el, 'e');
    return `${begChr}${eEls.map(ommlChildrenToLatex).join(', ')}${endChr}`;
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

function extractInlineTextFromParagraph(
  p: Element,
  footnoteMap: Map<string, string>,
  usedFootnoteIds: Set<string>,
  imageRelToAssetPath: Map<string, string>,
  stats: DocxImportStats
): { text: string; imagePaths: string[]; hasExplicitPageBreak: boolean; isStandaloneMath: boolean } {
  const parts: string[] = [];
  const imagePaths: string[] = [];
  let hasExplicitPageBreak = false;
  let mathCountInPara = 0;
  let nonMathTextLen = 0;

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

      // Word OMML Math (`<m:oMathPara>` or `<m:oMath>`)
      if (ln === 'oMathPara' || ln === 'oMath') {
        const latex = ommlChildrenToLatex(el).trim();
        if (latex) {
          mathCountInPara += 1;
          stats.equations += 1;
          parts.push(`$${latex}$`);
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

      // Preserve leading and trailing spaces intact so adjacent Word runs never glue together
      const leadingMatch = runText.match(/^\s*/);
      const trailingMatch = runText.match(/\s*$/);
      const leading = leadingMatch ? leadingMatch[0] : '';
      const trailing = trailingMatch ? trailingMatch[0] : '';
      const core = runText.slice(leading.length, runText.length - trailing.length);

      if (!core) {
        parts.push(runText);
      } else {
        let formatted = core;
        if (isBold && isItalic) formatted = `***${formatted}***`;
        else if (isBold) formatted = `**${formatted}**`;
        else if (isItalic) formatted = `*${formatted}*`;
        parts.push(`${leading}${formatted}${trailing}`);
      }
    }
  };

  walkNode(p);

  // Merge adjacent identical emphasis markers (e.g. `**foo****bar**` -> `**foobar**`) without eating spaces
  const joined = parts
    .join('')
    .replace(/\*\*\*\*/g, '')
    .replace(/(?<!\*)\*\*(?!\*)/g, (m) => m)
    .replace(/[ \t]{2,}/g, ' ')
    .trim();

  const isStandaloneMath = mathCountInPara === 1 && nonMathTextLen === 0 && joined.startsWith('$') && joined.endsWith('$');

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
): string {
  const rows = directChildrenByLocalName(tbl, 'tr');
  if (rows.length === 0) return '';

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

  if (matrix.length === 0) return '';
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

  return lines.join('\n');
}

/**
 * Client-side `.docx` to Markdown importer (zero external dependencies).
 * Converts headings, bold/italic runs (preserving inter-run spaces), lists, blockquotes,
 * GFM tables, embedded images (`word/media/*`), OMML math (`<m:oMath>`), explicit page breaks,
 * and multi-paragraph footnotes into clean Markdown.
 */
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

  // Extract all referenced embedded images from `word/media/*`
  const extractedImages: ExtractedDocxImage[] = [];
  const imageRelToAssetPath = new Map<string, string>();
  const targetToAssetPath = new Map<string, string>();
  const prefixSlug = file.name.replace(/\.docx$/i, '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 12) || 'doc';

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

  const blocks: string[] = [];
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
      const mdTable = convertTableToMarkdown(
        el,
        footnoteMap,
        usedFootnoteIds,
        imageRelToAssetPath,
        stats
      );
      if (mdTable) {
        blocks.push(mdTable);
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

    if (hasPageBreakBefore && blocks.length > 0 && blocks[blocks.length - 1] !== '<!-- pagebreak -->') {
      blocks.push('<!-- pagebreak -->');
    }

    // Emit extracted images first if paragraph contains drawings
    for (const imgPath of imagePaths) {
      const alt = text ? text.replace(/[*_`]/g, '').slice(0, 80) : imgPath.split('/').pop() || 'تصویر';
      blocks.push(`![${alt}](${imgPath})`);
      stats.images += 1;
    }

    if (!text) {
      if (hasExplicitPageBreak && blocks.length > 0 && blocks[blocks.length - 1] !== '<!-- pagebreak -->') {
        blocks.push('<!-- pagebreak -->');
      }
      continue;
    }

    // If paragraph was solely an image + caption already used as alt, still keep text if long
    if (imagePaths.length > 0 && text.length <= 80) {
      if (hasExplicitPageBreak) blocks.push('<!-- pagebreak -->');
      continue;
    }

    // Standalone display math block
    if (isStandaloneMath) {
      blocks.push(`$$\n${text.slice(1, -1).trim()}\n$$`);
      stats.paragraphs += 1;
      if (hasExplicitPageBreak) blocks.push('<!-- pagebreak -->');
      continue;
    }

    // Determine heading level (styles map, direct HeadingN, Title, or outlineLvl)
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

    if (headingLevel) {
      const cleanHeading = text.replace(/^\*\*(.+)\*\*$/, '$1').trim();
      blocks.push(`${'#'.repeat(headingLevel)} ${cleanHeading}`);
      stats.headings += 1;
    } else if (pPr && firstChildByLocalName(pPr, 'numPr')) {
      blocks.push(`- ${text}`);
      stats.paragraphs += 1;
    } else if (/quote/.test(styleId)) {
      blocks.push(`> ${text}`);
      stats.paragraphs += 1;
    } else {
      blocks.push(text);
      stats.paragraphs += 1;
    }

    if (hasExplicitPageBreak && blocks[blocks.length - 1] !== '<!-- pagebreak -->') {
      blocks.push('<!-- pagebreak -->');
    }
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
      blocks.push(fnDefs.join('\n\n'));
    }
  }

  return {
    markdown: blocks.join('\n\n') + '\n',
    images: extractedImages,
    stats,
  };
}
