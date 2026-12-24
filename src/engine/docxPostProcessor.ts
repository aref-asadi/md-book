import JSZip from 'jszip';
import type { BookStyleConfig, FontAsset } from '../types/book';
import type { ReferenceTemplateAsset } from '../storage/db';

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

/**
 * Styles the inner `<w:r>` inside `<w:fldSimple w:instr="SEQ ...">` so the SEQ number
 * matches the exact caption font, size, bold weight, color, and RTL direction
 * of the surrounding caption prefix (`جدول ۴-۱` or `شکل ۱`).
 */
function styleSeqFieldRuns(documentXml: string, style: BookStyleConfig): string {
  const capFont = xmlEscape(style.fonts.caption);
  const capHalfPt = Math.round(style.captionFontSizePt * 2);
  const isRtl = style.direction === 'rtl';
  const labelColor =
    !style.editorial.chapterPrefixedCaptions && style.headings.h4.colorHex
      ? style.headings.h4.colorHex.replace(/^#/, '')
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
    /(<w:fldSimple\b(?:(?!\/?>)[^>])*w:instr="SEQ [^"]*"(?:(?!\/?>)[^>])*>)([\s\S]*?)(<\/w:fldSimple>)/g,
    (_full, openTag: string, inner: string, closeTag: string) => {
      const styledInner = inner.replace(/<w:r>([\s\S]*?)<\/w:r>/g, (rFull, rInner: string) => {
        if (rInner.includes('<w:rPr>')) return rFull;
        return `<w:r>${rPrXml}${rInner}</w:r>`;
      });
      return `${openTag}${styledInner}${closeTag}`;
    }
  );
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
  const isBookEditorial = !style.editorial.chapterPrefixedCaptions && Boolean(style.headings.h4.colorHex);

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
      `(<w:style\\b[^>]*w:styleId="${hId}"[^>]*>[\\s\\S]*?<\\/w:style>)`,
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
  const zip = await JSZip.loadAsync(await docxBlob.arrayBuffer());

  // 1. Update word/settings.xml for mirrorMargins & embedTrueTypeFonts
  const settingsFile = zip.file('word/settings.xml');
  if (settingsFile) {
    let settingsXml = await settingsFile.async('string');

    if (style.page.mirrorMargins && !settingsXml.includes('<w:mirrorMargins')) {
      settingsXml = settingsXml.replace('</w:settings>', '<w:mirrorMargins/></w:settings>');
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

  // 2. Post-process word/document.xml (Persian OMML, standalone math LTR/alignment, complex TOC \c, SEQ run styling)
  const docFile = zip.file('word/document.xml');
  if (docFile) {
    let docXml = await docFile.async('string');
    if (docXml.includes('<m:r>')) {
      docXml = fixPersianOmmlRuns(docXml);
    }
    if (docXml.includes('<m:oMath')) {
      docXml = fixStandaloneMathParagraphs(docXml, style);
    }
    if (docXml.includes('w:instr="TOC ')) {
      docXml = upgradeSimpleTocFieldsToComplex(docXml, style);
    }
    if (docXml.includes('w:instr="SEQ ')) {
      docXml = styleSeqFieldRuns(docXml, style);
    }
    zip.file('word/document.xml', docXml);
  }

  // 3. Inject/update RTL TOC, TableofFigures, Caption, Normal, and black Heading styles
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
