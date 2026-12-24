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
 * Injects RTL `<w:bidi/>` TOC1, TOC2, TOC3, and TableofFigures styles into `word/styles.xml`
 * with proper right-aligned dotted tab leaders and Persian fonts so Word's native TOC/LOT/LOF
 * render cleanly right-to-left (Alborz Appendices 8-11).
 */
function injectRtlTocStyles(stylesXml: string, style: BookStyleConfig): string {
  if (style.direction !== 'rtl') return stylesXml;
  const contentWidthTwips = Math.round(
    Math.max(60, style.page.widthMm - style.page.marginsMm.inner - style.page.marginsMm.outer) *
      56.6929133858
  );
  const bodyFont = xmlEscape(style.fonts.body);
  const headingFont = xmlEscape(style.fonts.heading);
  const bodyHalfPt = Math.round(style.body.fontSizePt * 2);

  const tocStyleDefs = [
    { id: 'TOC1', name: 'toc 1', indent: 0, font: headingFont, size: Math.min(28, bodyHalfPt), bold: true },
    { id: 'TOC2', name: 'toc 2', indent: 240, font: bodyFont, size: bodyHalfPt, bold: false },
    { id: 'TOC3', name: 'toc 3', indent: 480, font: bodyFont, size: Math.max(22, bodyHalfPt - 2), bold: false },
    { id: 'TableofFigures', name: 'table of figures', indent: 0, font: bodyFont, size: bodyHalfPt, bold: false },
  ];

  let out = stylesXml;
  const toAppend: string[] = [];

  for (const def of tocStyleDefs) {
    if (out.includes(`w:styleId="${def.id}"`)) continue;
    toAppend.push(
      `<w:style w:type="paragraph" w:styleId="${def.id}">` +
        `<w:name w:val="${def.name}"/>` +
        `<w:basedOn w:val="Normal"/>` +
        `<w:next w:val="Normal"/>` +
        `<w:pPr>` +
        `<w:tabs><w:tab w:val="right" w:leader="dot" w:pos="${contentWidthTwips}"/></w:tabs>` +
        `<w:bidi/>` +
        `<w:spacing w:after="60" w:line="276" w:lineRule="auto"/>` +
        (def.indent > 0 ? `<w:ind w:start="${def.indent}"/>` : '') +
        `<w:jc w:val="start"/>` +
        `</w:pPr>` +
        `<w:rPr>` +
        `<w:rFonts w:ascii="${def.font}" w:hAnsi="${def.font}" w:cs="${def.font}"/>` +
        (def.bold ? '<w:b/><w:bCs/>' : '') +
        `<w:sz w:val="${def.size}"/><w:szCs w:val="${def.size}"/>` +
        `<w:rtl/>` +
        `</w:rPr>` +
        `</w:style>`
    );
  }

  if (toAppend.length > 0 && out.includes('</w:styles>')) {
    out = out.replace('</w:styles>', `${toAppend.join('')}</w:styles>`);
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

  // 2. Fix Persian text inside OMML math runs (`<m:r>`)
  const docFile = zip.file('word/document.xml');
  if (docFile) {
    const docXml = await docFile.async('string');
    if (docXml.includes('<m:r>')) {
      zip.file('word/document.xml', fixPersianOmmlRuns(docXml));
    }
  }

  // 3. Inject RTL TOC & TableofFigures styles into word/styles.xml
  const stylesFile = zip.file('word/styles.xml');
  if (stylesFile && !referenceTemplate?.buffer) {
    const stylesXml = await stylesFile.async('string');
    zip.file('word/styles.xml', injectRtlTocStyles(stylesXml, style));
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
