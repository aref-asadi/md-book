import MarkdownIt from 'markdown-it';
import footnotePlugin from 'markdown-it-footnote';
import {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  Footer,
  FootnoteReferenceRun,
  Header,
  HeadingLevel,
  ImageRun,
  NumberFormat,
  Packer,
  PageBreak,
  PageNumber,
  Paragraph,
  SectionType,
  ShadingType,
  SimpleField,
  Table,
  TableCell,
  TableOfContents,
  TableRow,
  TextRun,
  UnderlineType,
  WidthType,
  type ISectionOptions,
  type ParagraphChild,
} from 'docx';
import type {
  Alignment,
  BookProject,
  BookStyleConfig,
  FontAsset,
  HeadingLevelSpec,
  PageNumberFormat,
} from '../types/book';
import type { MediaAsset, ReferenceTemplateAsset } from '../storage/db';
import { formatNumber, normalizeTextSegment } from './orthography';
import { formatBibliographyEntry, isLatinBibEntry, processCitationsInMarkdown } from './citations';
import { postProcessDocxBlob } from './docxPostProcessor';
import { latexToDocxMath } from './mathToOmml';
import { extractEditorialBlocks, parseAbbreviations } from './editorialBlocks';
import {
  extractMultiParagraphFootnotes,
  resolveTableCaptionsAndCrossRefs,
  type ParsedFootnote,
} from './crossRefs';
import { parseMarkdownDocument } from './markdownDocumentParser';

type MdToken = ReturnType<MarkdownIt['parse']>[number];

const mmToTwips = (mm: number): number => Math.round(mm * 56.6929133858);
const ptToTwips = (pt: number): number => Math.round(pt * 20);
const ptToHalfPoints = (pt: number): number => Math.round(pt * 2);
const mmToPixels96Dpi = (mm: number): number => Math.round((mm / 25.4) * 96);

function mapAlignment(alignment: Alignment, isRtl: boolean) {
  switch (alignment) {
    case 'left':
      return isRtl ? AlignmentType.END : AlignmentType.START;
    case 'right':
      return isRtl ? AlignmentType.START : AlignmentType.END;
    case 'center':
      return AlignmentType.CENTER;
    case 'both':
    default:
      return AlignmentType.BOTH;
  }
}

function mapPageNumberFormat(fmt: PageNumberFormat) {
  switch (fmt) {
    case 'lowerRoman':
      return NumberFormat.LOWER_ROMAN;
    case 'upperRoman':
      return NumberFormat.UPPER_ROMAN;
    case 'persianAlpha':
      return NumberFormat.ARABIC_ABJAD;
    case 'decimal':
    default:
      return NumberFormat.DECIMAL;
  }
}

function makeFontSpec(family: string) {
  return {
    name: family,
    ascii: family,
    hAnsi: family,
    eastAsia: family,
    cs: family,
  };
}

function detectImageType(mimeType: string): 'png' | 'jpg' | 'gif' | 'bmp' {
  if (mimeType.includes('png')) return 'png';
  if (mimeType.includes('gif')) return 'gif';
  if (mimeType.includes('bmp')) return 'bmp';
  return 'jpg';
}

function createTextRun(
  text: string,
  style: BookStyleConfig,
  opts?: {
    fontFamily?: string;
    sizePt?: number;
    bold?: boolean;
    italics?: boolean;
    color?: string;
    underline?: boolean;
    isCode?: boolean;
    forceLtr?: boolean;
  }
): TextRun {
  const isRtl = style.direction === 'rtl';
  const forceLtr = Boolean(opts?.isCode || opts?.forceLtr);
  const fontFamily = opts?.fontFamily ?? (opts?.isCode ? style.fonts.monospace : style.fonts.body);
  const processed = forceLtr ? text : normalizeTextSegment(text, style);

  return new TextRun({
    text: processed,
    font: makeFontSpec(fontFamily),
    size: ptToHalfPoints(opts?.sizePt ?? style.body.fontSizePt),
    bold: opts?.bold,
    italics: opts?.italics,
    color: opts?.color,
    underline: opts?.underline ? { type: UnderlineType.SINGLE } : undefined,
    rightToLeft: forceLtr ? false : isRtl,
  });
}

/**
 * Splits mixed RTL Persian & LTR Latin text cleanly into separate OpenXML runs
 * without injecting destructive `\u200F` markers that break parenthesized English
 * terms like `(A4)` or `(GDP per capita)`.
 */
function createBidiTextRuns(
  text: string,
  style: BookStyleConfig,
  opts?: {
    fontFamily?: string;
    sizePt?: number;
    bold?: boolean;
    italics?: boolean;
    color?: string;
    underline?: boolean;
  }
): TextRun[] {
  const isRtl = style.direction === 'rtl';
  const latinFont = style.fonts.latinFallback;

  if (!isRtl || !latinFont) {
    return [createTextRun(text, style, opts)];
  }

  // Match either parenthesized Latin `(A4)` / `(GDP per capita)` or bare Latin phrases
  const segments = text.split(
    /(\([A-Za-z][A-Za-z0-9._:/+\-\s]*\)|[A-Za-z][A-Za-z0-9._:/+-]*(?:\s+[A-Za-z0-9._:/+-]+)*)/g
  );
  const runs: TextRun[] = [];
  const latinSizePt =
    style.body.fontSizePt >= 13.5 && !opts?.sizePt
      ? Math.max(11, style.body.fontSizePt - 2)
      : opts?.sizePt;

  for (const seg of segments) {
    if (!seg) continue;
    const isLatinSegment = /^\(?[A-Za-z]/.test(seg);
    if (isLatinSegment) {
      runs.push(
        createTextRun(seg, style, {
          ...opts,
          sizePt: latinSizePt,
          fontFamily: latinFont,
          forceLtr: true,
        })
      );
    } else {
      runs.push(createTextRun(seg, style, opts));
    }
  }

  return runs;
}

/**
 * Splits code lines so embedded Persian comments/strings render in proper RTL order
 * inside an LTR code block instead of appearing reversed.
 */
function createCodeLineRuns(line: string, style: BookStyleConfig): TextRun[] {
  if (!/[\u0600-\u06FF]/.test(line)) {
    return [
      createTextRun(line || ' ', style, {
        fontFamily: style.fonts.monospace,
        sizePt: style.codeFontSizePt,
        isCode: true,
      }),
    ];
  }

  const parts = line.split(/([\u0600-\u06FF][\u0600-\u06FF\u200C\s،؛؟.!0-9۰-۹]*)/g);
  const runs: TextRun[] = [];
  for (const part of parts) {
    if (!part) continue;
    const isPersian = /[\u0600-\u06FF]/.test(part);
    if (isPersian) {
      runs.push(
        new TextRun({
          text: part,
          font: makeFontSpec(style.fonts.body),
          size: ptToHalfPoints(style.codeFontSizePt),
          rightToLeft: true,
        })
      );
    } else {
      runs.push(
        createTextRun(part, style, {
          fontFamily: style.fonts.monospace,
          sizePt: style.codeFontSizePt,
          isCode: true,
        })
      );
    }
  }
  return runs;
}

function parseInlineRuns(
  tokens: MdToken[],
  style: BookStyleConfig,
  footnotesByLabel: Map<string, ParsedFootnote>,
  baseOpts?: { fontFamily?: string; sizePt?: number; bold?: boolean; italics?: boolean; color?: string }
): ParagraphChild[] {
  const runs: ParagraphChild[] = [];
  let bold = baseOpts?.bold ?? false;
  let italics = baseOpts?.italics ?? false;
  let activeLinkHref: string | null = null;
  let linkChildren: TextRun[] = [];

  const pushTextRuns = (newRuns: TextRun[]) => {
    if (activeLinkHref !== null) {
      linkChildren.push(...newRuns);
    } else {
      runs.push(...newRuns);
    }
  };

  for (const token of tokens) {
    if (token.type === 'link_open') {
      activeLinkHref = token.attrGet('href') || '';
      linkChildren = [];
    } else if (token.type === 'link_close') {
      if (activeLinkHref) {
        runs.push(
          new ExternalHyperlink({
            link: activeLinkHref,
            children:
              linkChildren.length > 0
                ? linkChildren
                : [
                    createTextRun(activeLinkHref, style, {
                      color: '2563EB',
                      underline: true,
                      forceLtr: true,
                    }),
                  ],
          })
        );
      } else {
        runs.push(...linkChildren);
      }
      activeLinkHref = null;
      linkChildren = [];
    } else if (token.type === 'strong_open') {
      bold = true;
    } else if (token.type === 'strong_close') {
      bold = baseOpts?.bold ?? false;
    } else if (token.type === 'em_open') {
      italics = true;
    } else if (token.type === 'em_close') {
      italics = baseOpts?.italics ?? false;
    } else if (token.type === 'code_inline') {
      pushTextRuns([
        createTextRun(token.content, style, {
          fontFamily: style.fonts.monospace,
          sizePt: style.codeFontSizePt,
          isCode: true,
          color: activeLinkHref ? '2563EB' : baseOpts?.color,
        }),
      ]);
    } else if (token.type === 'softbreak' || token.type === 'hardbreak') {
      pushTextRuns([new TextRun({ break: 1 })]);
    } else if (token.type === 'text') {
      const parts = token.content.split(/(\[\^[^\]]+\]|(?<!\$)\$(?!\s)[^$\n]+?(?<!\s)\$(?!\$))/g);
      for (const part of parts) {
        if (!part) continue;
        const fnMatch = part.match(/^\[\^([^\]]+)\]$/);
        if (fnMatch) {
          const fn = footnotesByLabel.get(fnMatch[1].trim());
          if (fn && activeLinkHref === null) {
            runs.push(new FootnoteReferenceRun(fn.id));
            continue;
          }
        }
        const mathMatch = part.match(/^\$([^$\n]+)\$$/);
        if (mathMatch && activeLinkHref === null) {
          runs.push(latexToDocxMath(mathMatch[1].trim()));
          continue;
        }
        pushTextRuns(
          createBidiTextRuns(part, style, {
            fontFamily: baseOpts?.fontFamily,
            sizePt: baseOpts?.sizePt,
            bold,
            italics,
            color: activeLinkHref ? '2563EB' : baseOpts?.color,
            underline: Boolean(activeLinkHref),
          })
        );
      }
    }
  }

  return runs;
}

function buildHeadingParagraphs(
  level: 1 | 2 | 3 | 4,
  inlineToken: MdToken | undefined,
  style: BookStyleConfig,
  footnotesByLabel: Map<string, ParsedFootnote>,
  counters: number[],
  isFirstChapter: boolean,
  suppressPageBreak: boolean
): Paragraph[] {
  const key = `h${level}` as 'h1' | 'h2' | 'h3' | 'h4';
  const spec: HeadingLevelSpec = style.headings[key];
  const isRtl = style.direction === 'rtl';

  const headingEnum =
    level === 1
      ? HeadingLevel.HEADING_1
      : level === 2
        ? HeadingLevel.HEADING_2
        : level === 3
          ? HeadingLevel.HEADING_3
          : HeadingLevel.HEADING_4;

  counters[level - 1] = (counters[level - 1] ?? 0) + 1;
  for (let i = level; i < 4; i++) {
    counters[i] = 0;
  }

  const rawText = inlineToken?.content?.trim() ?? '';
  const shouldBreak =
    !suppressPageBreak &&
    (level === 1
      ? (spec.pageBreakBefore || style.editorial.chapterStartsOnNewPage) && !isFirstChapter
      : spec.pageBreakBefore);

  if (level === 1 && style.editorial.chapterTitleOnSeparatePage) {
    const colonIdx = rawText.search(/[:：]/);
    const chapterNumStr = style.editorial.autoNumberHeadings
      ? `${formatNumber(counters[0], style.numerals)}. `
      : '';

    if (colonIdx !== -1) {
      const partLabel = rawText.slice(0, colonIdx).trim();
      const partTitle = rawText.slice(colonIdx + 1).trim();

      return [
        new Paragraph({
          heading: HeadingLevel.HEADING_1,
          bidirectional: isRtl,
          alignment: AlignmentType.CENTER,
          pageBreakBefore: shouldBreak,
          keepNext: true,
          spacing: {
            before: ptToTwips(spec.spaceBeforePt),
            after: ptToTwips(16),
          },
          children: [
            createTextRun(`${chapterNumStr}${partLabel}`, style, {
              fontFamily: style.fonts.heading,
              sizePt: spec.fontSizePt,
              bold: true,
              color: spec.colorHex,
            }),
            new TextRun({ break: 1 }),
            createTextRun(partTitle, style, {
              fontFamily: style.fonts.heading,
              sizePt: spec.fontSizePt + 4,
              bold: true,
              color: spec.colorHex,
            }),
          ],
        }),
        new Paragraph({ children: [new PageBreak()] }),
      ];
    }

    return [
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        bidirectional: isRtl,
        alignment: AlignmentType.CENTER,
        pageBreakBefore: shouldBreak,
        spacing: {
          before: ptToTwips(spec.spaceBeforePt),
          after: ptToTwips(spec.spaceAfterPt),
        },
        children: [
          ...(chapterNumStr
            ? [
                createTextRun(chapterNumStr, style, {
                  fontFamily: style.fonts.heading,
                  sizePt: spec.fontSizePt,
                  bold: true,
                  color: spec.colorHex,
                }),
              ]
            : []),
          ...parseInlineRuns(inlineToken?.children ?? [], style, footnotesByLabel, {
            fontFamily: style.fonts.heading,
            sizePt: spec.fontSizePt + 2,
            bold: true,
            color: spec.colorHex,
          }),
        ],
      }),
      new Paragraph({ children: [new PageBreak()] }),
    ];
  }

  const prefixRuns: ParagraphChild[] = [];
  if (style.editorial.autoNumberHeadings) {
    const activeNums = counters.slice(0, level).map((n) => formatNumber(n, style.numerals));
    const sep = style.language === 'fa' ? '-' : '.';
    const prefix = `${activeNums.join(sep)}. `;
    prefixRuns.push(
      createTextRun(prefix, style, {
        fontFamily: style.fonts.heading,
        sizePt: spec.fontSizePt,
        bold: spec.bold,
        italics: spec.italic,
        color: spec.colorHex,
      })
    );
  }

  const contentRuns = parseInlineRuns(inlineToken?.children ?? [], style, footnotesByLabel, {
    fontFamily: style.fonts.heading,
    sizePt: spec.fontSizePt,
    bold: spec.bold,
    italics: spec.italic,
    color: spec.colorHex,
  });

  return [
    new Paragraph({
      heading: headingEnum,
      bidirectional: isRtl,
      alignment: mapAlignment(spec.alignment, isRtl),
      pageBreakBefore: shouldBreak,
      keepNext: spec.keepNext,
      keepLines: spec.keepLines,
      spacing: {
        before: ptToTwips(spec.spaceBeforePt),
        after: ptToTwips(spec.spaceAfterPt),
        line: Math.round(style.body.lineSpacing * 240),
      },
      children: [...prefixRuns, ...contentRuns],
    }),
  ];
}

function buildHeaderFooter(
  style: BookStyleConfig,
  title: string,
  author: string,
  kind: 'even' | 'odd'
): { header?: Header; footer?: Footer } {
  const isRtl = style.direction === 'rtl';
  const hf = style.headerFooter;
  let header: Header | undefined;
  let footer: Footer | undefined;

  if (hf.showRunningHeader) {
    const mode = kind === 'even' ? hf.evenHeaderText : hf.oddHeaderText;
    const children: ParagraphChild[] = [];

    if (mode === 'chapterTitle') {
      children.push(new SimpleField('STYLEREF "Heading 1"'));
    } else {
      let headerText = '';
      if (mode === 'bookTitle') headerText = title;
      else if (mode === 'author') headerText = author;
      else if (mode === 'custom') headerText = hf.customHeaderText || '';

      if (headerText) {
        children.push(
          createTextRun(headerText, style, {
            sizePt: Math.max(8.5, style.body.fontSizePt - 2),
            color: '64748B',
          })
        );
      }
    }

    if (hf.showPageNumbers && hf.pageNumberPosition === 'headerOuter') {
      children.push(new TextRun({ text: '   |   ', size: ptToHalfPoints(9), color: '94A3B8' }));
      children.push(
        new TextRun({
          children: [PageNumber.CURRENT],
          font: makeFontSpec(style.fonts.body),
          size: ptToHalfPoints(9.5),
        })
      );
    }

    if (children.length > 0) {
      header = new Header({
        children: [
          new Paragraph({
            bidirectional: isRtl,
            alignment: kind === 'even' ? AlignmentType.END : AlignmentType.START,
            border: {
              bottom: { color: 'CBD5E1', space: 4, style: BorderStyle.SINGLE, size: 4 },
            },
            children,
          }),
        ],
      });
    }
  }

  if (hf.showPageNumbers && hf.pageNumberPosition !== 'headerOuter') {
    const isOuter = hf.pageNumberPosition === 'footerOuter';
    const align =
      hf.pageNumberPosition === 'footerCenter'
        ? AlignmentType.CENTER
        : kind === 'even'
          ? AlignmentType.END
          : AlignmentType.START;

    footer = new Footer({
      children: [
        new Paragraph({
          bidirectional: isRtl,
          alignment: align,
          border: isOuter
            ? {
                top: { color: '7F7F7F', space: 2, style: BorderStyle.SINGLE, size: 4 },
              }
            : undefined,
          children: [
            new TextRun({
              children: [PageNumber.CURRENT],
              font: makeFontSpec(style.fonts.body),
              size: ptToHalfPoints(Math.max(9.5, style.body.fontSizePt - 1.5)),
              color: '334155',
            }),
          ],
        }),
      ],
    });
  }

  return { header, footer };
}

function buildSeqCaptionChildren(
  kind: 'table' | 'figure',
  style: BookStyleConfig,
  chapterCount: number,
  fallbackNumber: number,
  captionText?: string
): ParagraphChild[] {
  const isFa = style.language === 'fa';
  const seqIdentifier = kind === 'table' ? (isFa ? 'جدول' : 'Table') : isFa ? 'شکل' : 'Figure';
  const chapterPrefixed = Boolean(style.editorial.chapterPrefixedCaptions && chapterCount > 0);
  const seqInstruction = chapterPrefixed
    ? `SEQ ${seqIdentifier} \\* ARABIC \\s 1`
    : `SEQ ${seqIdentifier} \\* ARABIC`;

  const children: ParagraphChild[] = [
    createTextRun(`${seqIdentifier} `, style, {
      fontFamily: style.fonts.caption,
      sizePt: style.captionFontSizePt,
      bold: true,
      color: kind === 'figure' ? '334155' : undefined,
    }),
  ];

  if (chapterPrefixed) {
    children.push(
      createTextRun(`${formatNumber(chapterCount, style.numerals)}-`, style, {
        fontFamily: style.fonts.caption,
        sizePt: style.captionFontSizePt,
        bold: true,
        color: kind === 'figure' ? '334155' : undefined,
      })
    );
  }

  children.push(new SimpleField(seqInstruction, formatNumber(fallbackNumber, style.numerals)));

  if (captionText?.trim()) {
    children.push(
      ...createBidiTextRuns(`: ${captionText.trim()}`, style, {
        fontFamily: style.fonts.caption,
        sizePt: style.captionFontSizePt,
        bold: isFa,
        italics: !isFa && kind === 'figure',
        color: kind === 'figure' ? '334155' : undefined,
      })
    );
  }

  return children;
}

function buildSignatureParagraph(
  signatureMedia: MediaAsset | undefined,
  alignment: (typeof AlignmentType)[keyof typeof AlignmentType]
): Paragraph | null {
  if (!signatureMedia) return null;
  const aspect =
    signatureMedia.height > 0 ? signatureMedia.width / signatureMedia.height : 2.2;
  const w = mmToPixels96Dpi(42);
  const h = Math.max(24, Math.round(w / aspect));
  return new Paragraph({
    alignment,
    spacing: { before: ptToTwips(16), after: ptToTwips(4) },
    children: [
      new ImageRun({
        data: new Uint8Array(signatureMedia.buffer),
        transformation: { width: w, height: h },
        type: detectImageType(signatureMedia.mimeType),
      }),
    ],
  });
}

export interface CompileOptions {
  includeToc?: boolean;
  uploadedFonts?: FontAsset[];
  referenceTemplate?: ReferenceTemplateAsset | null;
}

export async function compileProjectToDocx(
  project: BookProject,
  mediaAssets: MediaAsset[],
  options: CompileOptions = { includeToc: true }
): Promise<Blob> {
  const { style } = project;
  const isRtl = style.direction === 'rtl';
  const mediaMap = new Map(mediaAssets.map((m) => [m.path, m]));
  const tableStyleVariant = style.tableStyle ?? 'grid';

  // 1. Unified Markdown-First parser: YAML Frontmatter + structural blocks + embedded ```references
  const parsedDoc = parseMarkdownDocument(project, options.includeToc ?? true);
  const { cover, frontMatter, thesis, includeToc, lotMode, lofMode } = parsedDoc;

  const combinedReferences = [project.bibtex?.trim(), parsedDoc.embeddedReferences?.trim()]
    .filter(Boolean)
    .join('\n\n');

  const { markdownWithTokens, blocks: editorialBlocks } = extractEditorialBlocks(
    parsedDoc.bodyMarkdown
  );
  const { markdown: crossRefMarkdown, tableCaptionsById } = resolveTableCaptionsAndCrossRefs(
    markdownWithTokens,
    style
  );
  const { processedMarkdown, citedEntries } = processCitationsInMarkdown(
    crossRefMarkdown,
    combinedReferences,
    style.citations.style,
    style.numerals
  );
  const { bodyMarkdown, footnotesByLabel } = extractMultiParagraphFootnotes(processedMarkdown);

  // 2. Parse Markdown to tokens
  const md = new MarkdownIt({ html: true, linkify: false, typographer: false }).use(footnotePlugin);
  const tokens = md.parse(bodyMarkdown, {});

  // 3. Build body chunks
  const splitOnOddChapter = style.editorial.chapterStartsOnOddPage;
  const chapterChunks: Array<Array<Paragraph | Table>> = [[]];
  let currentChunk = chapterChunks[0];

  const headingCounters: number[] = [0, 0, 0, 0];
  let chapterCount = 0;
  let figureCount = 0;
  let tableCount = 0;
  let chapterFigureCount = 0;
  let chapterTableCount = 0;
  let justAfterHeading = false;
  let pendingTableCaptionTitle: string | undefined;

  const contentWidthMm = Math.max(
    60,
    style.page.widthMm - style.page.marginsMm.inner - style.page.marginsMm.outer
  );
  const maxImgWidthPx = mmToPixels96Dpi(contentWidthMm * 0.92);

  let i = 0;
  while (i < tokens.length) {
    const token = tokens[i];

    if (token.type === 'html_block') {
      const tcapMatch = token.content.match(/<!--\s*(MDBOOK_TCAP_\d+)\s*-->/);
      if (tcapMatch && tableCaptionsById.has(tcapMatch[1])) {
        pendingTableCaptionTitle = tableCaptionsById.get(tcapMatch[1])!.title;
        i += 1;
        continue;
      }

      const blockMatch = token.content.match(/<!--\s*(MDBOOK_BLOCK_\d+)\s*-->/);
      if (blockMatch && editorialBlocks.has(blockMatch[1])) {
        const blk = editorialBlocks.get(blockMatch[1])!;
        if (blk.kind === 'part') {
          currentChunk.push(
            new Paragraph({
              bidirectional: isRtl,
              alignment: AlignmentType.CENTER,
              pageBreakBefore: true,
              spacing: { before: ptToTwips(160), after: ptToTwips(14) },
              children: [
                createTextRun(
                  `• ${blk.title || (style.language === 'fa' ? 'بخش' : 'Part')} •`,
                  style,
                  {
                    fontFamily: style.fonts.heading,
                    sizePt: Math.max(14, style.headings.h2.fontSizePt),
                    bold: true,
                    color: '475569',
                  }
                ),
              ],
            }),
            new Paragraph({
              bidirectional: isRtl,
              alignment: AlignmentType.CENTER,
              spacing: { after: ptToTwips(24) },
              children: createBidiTextRuns(blk.body, style, {
                fontFamily: style.fonts.heading,
                sizePt: style.headings.h1.fontSizePt + 4,
                bold: true,
              }),
            }),
            new Paragraph({ children: [new PageBreak()] })
          );
        } else if (blk.kind === 'epigraph') {
          const lines = blk.body.split(/\r?\n/).filter((l) => l.trim().length > 0);
          const quoteBody = lines.length > 1 ? lines.slice(0, -1).join(' ') : blk.body;
          const attribution = lines.length > 1 ? lines[lines.length - 1] : blk.title;

          currentChunk.push(
            new Paragraph({
              bidirectional: isRtl,
              alignment: AlignmentType.CENTER,
              spacing: { before: ptToTwips(12), after: ptToTwips(4), line: 280 },
              indent: {
                left: mmToTwips(style.blockquoteIndentMm),
                right: mmToTwips(style.blockquoteIndentMm),
              },
              border: {
                top: { color: '0F4761', space: 8, style: BorderStyle.SINGLE, size: 4 },
                bottom: !attribution
                  ? { color: '0F4761', space: 8, style: BorderStyle.SINGLE, size: 4 }
                  : undefined,
              },
              children: createBidiTextRuns(quoteBody, style, {
                sizePt: Math.max(9.5, style.body.fontSizePt - 0.5),
                italics: true,
                color: '334155',
              }),
            })
          );
          if (attribution) {
            currentChunk.push(
              new Paragraph({
                bidirectional: isRtl,
                alignment: AlignmentType.CENTER,
                spacing: { after: ptToTwips(16) },
                indent: {
                  left: mmToTwips(style.blockquoteIndentMm),
                  right: mmToTwips(style.blockquoteIndentMm),
                },
                border: {
                  bottom: { color: '0F4761', space: 8, style: BorderStyle.SINGLE, size: 4 },
                },
                children: createBidiTextRuns(attribution, style, {
                  sizePt: Math.max(9, style.body.fontSizePt - 1),
                  bold: true,
                  color: '64748B',
                }),
              })
            );
          }
        } else if (blk.kind === 'summary') {
          currentChunk.push(
            new Paragraph({
              bidirectional: isRtl,
              alignment: mapAlignment(style.body.alignment, isRtl),
              keepNext: true,
              spacing: { before: ptToTwips(10), after: ptToTwips(4) },
              indent: { left: mmToTwips(4), right: mmToTwips(4) },
              shading: { type: ShadingType.CLEAR, fill: 'F1F5F9', color: 'auto' },
              border: {
                top: { color: '94A3B8', size: 6, style: BorderStyle.SINGLE },
                right: isRtl ? { color: '0F4761', size: 16, style: BorderStyle.SINGLE } : undefined,
                left: !isRtl ? { color: '0F4761', size: 16, style: BorderStyle.SINGLE } : undefined,
              },
              children: [
                createTextRun(
                  blk.title || (style.language === 'fa' ? 'نکته کلیدی' : 'Key Note'),
                  style,
                  {
                    fontFamily: style.fonts.heading,
                    sizePt: style.body.fontSizePt + 0.5,
                    bold: true,
                    color: '0F172A',
                  }
                ),
              ],
            }),
            new Paragraph({
              bidirectional: isRtl,
              alignment: mapAlignment(style.body.alignment, isRtl),
              spacing: {
                before: ptToTwips(2),
                after: ptToTwips(14),
                line: Math.round(style.body.lineSpacing * 230),
              },
              indent: { left: mmToTwips(4), right: mmToTwips(4) },
              shading: { type: ShadingType.CLEAR, fill: 'F8FAFC', color: 'auto' },
              border: {
                bottom: { color: '94A3B8', size: 6, style: BorderStyle.SINGLE },
                right: isRtl ? { color: '0F4761', size: 16, style: BorderStyle.SINGLE } : undefined,
                left: !isRtl ? { color: '0F4761', size: 16, style: BorderStyle.SINGLE } : undefined,
              },
              children: createBidiTextRuns(blk.body, style, {
                sizePt: Math.max(9.5, style.body.fontSizePt - 0.5),
                color: '1E293B',
              }),
            })
          );
        }
        justAfterHeading = true;
        i += 1;
        continue;
      }
    }

    if (token.type === 'hr') {
      currentChunk.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: ptToTwips(12), after: ptToTwips(12) },
          children: [
            createTextRun('*   *   *', style, {
              sizePt: style.body.fontSizePt,
              color: '64748B',
            }),
          ],
        })
      );
      justAfterHeading = true;
      i += 1;
      continue;
    }

    if (
      (token.type === 'html_block' && /<!--\s*pagebreak\s*-->/i.test(token.content)) ||
      (token.type === 'paragraph_open' &&
        tokens[i + 1]?.type === 'inline' &&
        /^(\\pagebreak|<!--\s*pagebreak\s*-->)$/i.test(tokens[i + 1].content.trim()))
    ) {
      currentChunk.push(new Paragraph({ children: [new PageBreak()] }));
      i += token.type === 'paragraph_open' ? 3 : 1;
      continue;
    }

    if (token.type === 'heading_open') {
      const levelNum = Math.min(4, Math.max(1, Number(token.tag.replace('h', '')))) as 1 | 2 | 3 | 4;
      const inlineToken = tokens[i + 1];
      const isFirstChapter = levelNum === 1 && chapterCount === 0;
      if (levelNum === 1) {
        chapterCount += 1;
        chapterFigureCount = 0;
        chapterTableCount = 0;
        if (splitOnOddChapter && !isFirstChapter && currentChunk.length > 0) {
          currentChunk = [];
          chapterChunks.push(currentChunk);
        }
      }

      const headingParas = buildHeadingParagraphs(
        levelNum,
        inlineToken,
        style,
        footnotesByLabel,
        headingCounters,
        isFirstChapter,
        splitOnOddChapter && levelNum === 1
      );
      currentChunk.push(...headingParas);
      justAfterHeading = true;
      i += 3;
      continue;
    }

    if (token.type === 'paragraph_open') {
      const inlineToken = tokens[i + 1];
      const inlineText = inlineToken?.content?.trim() ?? '';
      const inlineChildren = inlineToken?.children ?? [];

      if (inlineText.startsWith('$$') && inlineText.endsWith('$$') && inlineText.length > 4) {
        const expr = inlineText.slice(2, -2).trim();
        currentChunk.push(
          new Paragraph({
            bidirectional: false,
            alignment: AlignmentType.CENTER,
            spacing: { before: ptToTwips(10), after: ptToTwips(10) },
            children: [latexToDocxMath(expr)],
          })
        );
        justAfterHeading = false;
        i += 3;
        continue;
      }

      if (inlineChildren.length === 1 && inlineChildren[0].type === 'image') {
        const imgTok = inlineChildren[0];
        const src = imgTok.attrGet('src') || '';
        const alt = imgTok.content || imgTok.attrGet('alt') || '';
        const media = mediaMap.get(src);

        if (media) {
          figureCount += 1;
          chapterFigureCount += 1;
          const aspect = media.height > 0 ? media.width / media.height : 1.5;
          const targetWidth = Math.min(media.width, maxImgWidthPx);
          const targetHeight = Math.round(targetWidth / aspect);

          const captionPara = new Paragraph({
            style: 'Caption',
            bidirectional: isRtl,
            alignment: AlignmentType.CENTER,
            spacing: { before: ptToTwips(4), after: ptToTwips(12) },
            children: buildSeqCaptionChildren(
              'figure',
              style,
              chapterCount,
              style.editorial.chapterPrefixedCaptions && chapterCount > 0
                ? chapterFigureCount
                : figureCount,
              alt
            ),
          });

          const imgPara = new Paragraph({
            alignment: AlignmentType.CENTER,
            keepNext: style.editorial.figureCaptionPosition === 'below',
            spacing: { before: ptToTwips(10), after: ptToTwips(4) },
            children: [
              new ImageRun({
                data: new Uint8Array(media.buffer),
                transformation: { width: targetWidth, height: targetHeight },
                type: detectImageType(media.mimeType),
              }),
            ],
          });

          if (style.editorial.figureCaptionPosition === 'above') {
            currentChunk.push(captionPara, imgPara);
          } else {
            currentChunk.push(imgPara, captionPara);
          }
          justAfterHeading = false;
          i += 3;
          continue;
        }
      }

      const applyIndent =
        style.body.firstLineIndentMm > 0 && !(style.body.noIndentAfterHeading && justAfterHeading);

      currentChunk.push(
        new Paragraph({
          bidirectional: isRtl,
          alignment: mapAlignment(style.body.alignment, isRtl),
          widowControl: style.body.widowControl,
          spacing: {
            before: ptToTwips(style.body.spaceBeforePt),
            after: ptToTwips(style.body.spaceAfterPt),
            line: Math.round(style.body.lineSpacing * 240),
          },
          indent: applyIndent ? { firstLine: mmToTwips(style.body.firstLineIndentMm) } : undefined,
          children: parseInlineRuns(inlineChildren, style, footnotesByLabel),
        })
      );
      justAfterHeading = false;
      i += 3;
      continue;
    }

    if (token.type === 'blockquote_open') {
      i += 1;
      while (i < tokens.length && tokens[i].type !== 'blockquote_close') {
        if (tokens[i].type === 'inline') {
          currentChunk.push(
            new Paragraph({
              bidirectional: isRtl,
              alignment: mapAlignment(style.body.alignment, isRtl),
              spacing: {
                before: ptToTwips(6),
                after: ptToTwips(6),
                line: Math.round(style.body.lineSpacing * 240),
              },
              indent: {
                left: mmToTwips(style.blockquoteIndentMm),
                right: mmToTwips(style.blockquoteIndentMm),
              },
              border: isRtl
                ? { right: { color: '64748B', space: 8, style: BorderStyle.SINGLE, size: 12 } }
                : { left: { color: '64748B', space: 8, style: BorderStyle.SINGLE, size: 12 } },
              children: parseInlineRuns(tokens[i].children ?? [], style, footnotesByLabel, {
                sizePt: Math.max(9.5, style.body.fontSizePt - 0.5),
                color: '334155',
              }),
            })
          );
        }
        i += 1;
      }
      justAfterHeading = false;
      i += 1;
      continue;
    }

    if (token.type === 'bullet_list_open' || token.type === 'ordered_list_open') {
      const isOrdered = token.type === 'ordered_list_open';
      const closeType = isOrdered ? 'ordered_list_close' : 'bullet_list_close';
      let itemIndex = 1;
      i += 1;
      while (i < tokens.length && tokens[i].type !== closeType) {
        if (tokens[i].type === 'inline') {
          const bulletPrefix = isOrdered
            ? `${formatNumber(itemIndex++, style.numerals)}. `
            : '• ';
          currentChunk.push(
            new Paragraph({
              bidirectional: isRtl,
              alignment: mapAlignment(style.body.alignment, isRtl),
              spacing: {
                before: ptToTwips(2),
                after: ptToTwips(4),
                line: Math.round(style.body.lineSpacing * 240),
              },
              indent: {
                start: mmToTwips(8),
                hanging: mmToTwips(4),
              },
              children: [
                createTextRun(bulletPrefix, style, { bold: isOrdered }),
                ...parseInlineRuns(tokens[i].children ?? [], style, footnotesByLabel),
              ],
            })
          );
        }
        i += 1;
      }
      justAfterHeading = false;
      i += 1;
      continue;
    }

    if (token.type === 'fence' || token.type === 'code_block') {
      const lines = token.content.replace(/\n$/, '').split('\n');
      const codeRuns: TextRun[] = [];
      lines.forEach((line, idx) => {
        if (idx > 0) codeRuns.push(new TextRun({ break: 1 }));
        codeRuns.push(...createCodeLineRuns(line, style));
      });

      currentChunk.push(
        new Paragraph({
          bidirectional: false,
          alignment: AlignmentType.LEFT,
          keepLines: true,
          spacing: { before: ptToTwips(8), after: ptToTwips(8), line: 276 },
          indent: { left: mmToTwips(4), right: mmToTwips(4) },
          shading: { type: ShadingType.CLEAR, fill: 'F1F5F9', color: 'auto' },
          border: {
            top: { color: 'CBD5E1', size: 4, style: BorderStyle.SINGLE },
            bottom: { color: 'CBD5E1', size: 4, style: BorderStyle.SINGLE },
            left: { color: '64748B', size: 12, style: BorderStyle.SINGLE },
            right: { color: 'CBD5E1', size: 4, style: BorderStyle.SINGLE },
          },
          children: codeRuns,
        })
      );
      justAfterHeading = false;
      i += 1;
      continue;
    }

    if (token.type === 'table_open') {
      tableCount += 1;
      chapterTableCount += 1;
      const captionTitleForThisTable = pendingTableCaptionTitle;
      pendingTableCaptionTitle = undefined;

      const rows: TableRow[] = [];
      let inHeader = false;
      let bodyRowIdx = 0;
      i += 1;

      while (i < tokens.length && tokens[i].type !== 'table_close') {
        if (tokens[i].type === 'thead_open') inHeader = true;
        if (tokens[i].type === 'thead_close') inHeader = false;

        if (tokens[i].type === 'tr_open') {
          const cells: TableCell[] = [];
          const isZebraRow = !inHeader && tableStyleVariant === 'darkHeader' && bodyRowIdx % 2 === 1;
          if (!inHeader) bodyRowIdx += 1;

          i += 1;
          while (i < tokens.length && tokens[i].type !== 'tr_close') {
            if (tokens[i].type === 'th_open' || tokens[i].type === 'td_open') {
              const inlineTok = tokens[i + 1];

              const cellShading =
                inHeader && tableStyleVariant === 'darkHeader'
                  ? { type: ShadingType.CLEAR, fill: '1E293B', color: 'auto' }
                  : inHeader && tableStyleVariant === 'grid'
                    ? { type: ShadingType.CLEAR, fill: 'E2E8F0', color: 'auto' }
                    : isZebraRow
                      ? { type: ShadingType.CLEAR, fill: 'F8FAFC', color: 'auto' }
                      : undefined;

              const cellBorders =
                tableStyleVariant === 'academic'
                  ? {
                      top: inHeader
                        ? { style: BorderStyle.SINGLE, size: 12, color: '0F172A' }
                        : { style: BorderStyle.NONE, size: 0, color: 'auto' },
                      bottom: inHeader
                        ? { style: BorderStyle.SINGLE, size: 8, color: '0F172A' }
                        : { style: BorderStyle.NONE, size: 0, color: 'auto' },
                      left: { style: BorderStyle.NONE, size: 0, color: 'auto' },
                      right: { style: BorderStyle.NONE, size: 0, color: 'auto' },
                    }
                  : tableStyleVariant === 'darkHeader'
                    ? {
                        top: { style: BorderStyle.NONE, size: 0, color: 'auto' },
                        bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
                        left: { style: BorderStyle.NONE, size: 0, color: 'auto' },
                        right: { style: BorderStyle.NONE, size: 0, color: 'auto' },
                      }
                    : undefined;

              cells.push(
                new TableCell({
                  shading: cellShading,
                  borders: cellBorders,
                  margins: {
                    top: ptToTwips(5),
                    bottom: ptToTwips(5),
                    left: ptToTwips(6),
                    right: ptToTwips(6),
                  },
                  children: [
                    new Paragraph({
                      bidirectional: isRtl,
                      alignment: AlignmentType.CENTER,
                      spacing: { line: 240 },
                      children: parseInlineRuns(inlineTok?.children ?? [], style, footnotesByLabel, {
                        sizePt: style.tableFontSizePt,
                        bold: inHeader,
                        color: inHeader && tableStyleVariant === 'darkHeader' ? 'FFFFFF' : undefined,
                      }),
                    }),
                  ],
                })
              );
              i += 3;
              continue;
            }
            i += 1;
          }
          rows.push(
            new TableRow({
              tableHeader: inHeader && style.editorial.repeatTableHeaderRow,
              cantSplit: true,
              children: cells,
            })
          );
        }
        i += 1;
      }

      const tableCaption = new Paragraph({
        style: 'Caption',
        bidirectional: isRtl,
        alignment: AlignmentType.CENTER,
        keepNext: style.editorial.tableCaptionPosition === 'above',
        spacing: { before: ptToTwips(10), after: ptToTwips(4) },
        children: buildSeqCaptionChildren(
          'table',
          style,
          chapterCount,
          style.editorial.chapterPrefixedCaptions && chapterCount > 0
            ? chapterTableCount
            : tableCount,
          captionTitleForThisTable
        ),
      });

      const tableBorders =
        tableStyleVariant === 'academic'
          ? {
              top: { style: BorderStyle.SINGLE, size: 12, color: '0F172A' },
              bottom: { style: BorderStyle.SINGLE, size: 12, color: '0F172A' },
              left: { style: BorderStyle.NONE, size: 0, color: 'auto' },
              right: { style: BorderStyle.NONE, size: 0, color: 'auto' },
              insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'auto' },
              insideVertical: { style: BorderStyle.NONE, size: 0, color: 'auto' },
            }
          : tableStyleVariant === 'darkHeader'
            ? {
                top: { style: BorderStyle.SINGLE, size: 6, color: '1E293B' },
                bottom: { style: BorderStyle.SINGLE, size: 8, color: '1E293B' },
                left: { style: BorderStyle.NONE, size: 0, color: 'auto' },
                right: { style: BorderStyle.NONE, size: 0, color: 'auto' },
                insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
                insideVertical: { style: BorderStyle.NONE, size: 0, color: 'auto' },
              }
            : undefined;

      const docxTable = new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        visuallyRightToLeft: isRtl,
        borders: tableBorders,
        rows,
      });

      if (style.editorial.tableCaptionPosition === 'above') {
        currentChunk.push(tableCaption, docxTable);
      } else {
        currentChunk.push(docxTable, tableCaption);
      }
      currentChunk.push(new Paragraph({ spacing: { after: ptToTwips(8) }, children: [] }));
      justAfterHeading = false;
      i += 1;
      continue;
    }

    i += 1;
  }

  // 4. Append Bibliography section
  if (citedEntries.length > 0) {
    currentChunk.push(
      new Paragraph({
        heading: HeadingLevel.HEADING_1,
        bidirectional: isRtl,
        alignment: mapAlignment(style.headings.h1.alignment, isRtl),
        pageBreakBefore: true,
        keepNext: true,
        spacing: { before: ptToTwips(24), after: ptToTwips(14) },
        children: [
          createTextRun(style.citations.bibliographyHeading, style, {
            fontFamily: style.fonts.heading,
            sizePt: style.headings.h1.fontSizePt,
            bold: true,
          }),
        ],
      })
    );

    citedEntries.forEach((entry, idx) => {
      const latinEntry = isLatinBibEntry(entry);
      const formatted = formatBibliographyEntry(entry, style.citations.style, idx, style.numerals);

      if (latinEntry) {
        currentChunk.push(
          new Paragraph({
            bidirectional: false,
            alignment: AlignmentType.LEFT,
            spacing: { after: ptToTwips(6), line: 276 },
            indent: {
              left: mmToTwips(style.citations.hangingIndentMm),
              hanging: mmToTwips(style.citations.hangingIndentMm),
            },
            children: [
              createTextRun(formatted, style, {
                fontFamily: style.fonts.latinFallback || 'Times New Roman',
                sizePt: Math.min(12, style.body.fontSizePt),
                forceLtr: true,
              }),
            ],
          })
        );
      } else {
        currentChunk.push(
          new Paragraph({
            bidirectional: isRtl,
            alignment: mapAlignment(style.body.alignment, isRtl),
            spacing: { after: ptToTwips(6), line: Math.round(style.body.lineSpacing * 240) },
            indent: {
              start: mmToTwips(style.citations.hangingIndentMm),
              hanging: mmToTwips(style.citations.hangingIndentMm),
            },
            children: createBidiTextRuns(formatted, style),
          })
        );
      }
    });
  }

  // 5. Build native OpenXML Footnotes map (multi-paragraph supported)
  const footnotes: Record<number, { children: Paragraph[] }> = {};
  footnotesByLabel.forEach((fn) => {
    footnotes[fn.id] = {
      children: fn.paragraphs.map(
        (paraText, pIdx) =>
          new Paragraph({
            bidirectional: isRtl,
            alignment: mapAlignment(style.body.alignment, isRtl),
            spacing: {
              before: pIdx > 0 ? ptToTwips(3) : 0,
              after: ptToTwips(2),
              line: Math.round(style.citations.footnoteLineSpacing * 240),
            },
            children: createBidiTextRuns(paraText, style, {
              fontFamily: style.fonts.footnote,
              sizePt: style.citations.footnoteFontSizePt,
            }),
          })
      ),
    };
  });

  // 6. Assemble Document Sections
  const sections: ISectionOptions[] = [];
  const pageSize = {
    width: mmToTwips(style.page.widthMm),
    height: mmToTwips(style.page.heightMm),
  };
  const pageMargins = {
    top: mmToTwips(style.page.marginsMm.top),
    bottom: mmToTwips(style.page.marginsMm.bottom),
    left: mmToTwips(isRtl ? style.page.marginsMm.outer : style.page.marginsMm.inner),
    right: mmToTwips(isRtl ? style.page.marginsMm.inner : style.page.marginsMm.outer),
    header: mmToTwips(style.page.marginsMm.headerDistance),
    footer: mmToTwips(style.page.marginsMm.footerDistance),
  };

  const bismillahMedia = thesis.bismillahImagePath
    ? mediaMap.get(thesis.bismillahImagePath)
    : undefined;
  const signatureMedia = thesis.signatureImagePath
    ? mediaMap.get(thesis.signatureImagePath)
    : undefined;

  // 6a. Optional Bismillah page (no page number)
  if (thesis.enabled && thesis.includeBismillah) {
    const bismillahChildren: Paragraph[] = [];
    if (bismillahMedia) {
      const aspect =
        bismillahMedia.height > 0 ? bismillahMedia.width / bismillahMedia.height : 2.0;
      const w = mmToPixels96Dpi(110);
      bismillahChildren.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: ptToTwips(180) },
          children: [
            new ImageRun({
              data: new Uint8Array(bismillahMedia.buffer),
              transformation: { width: w, height: Math.round(w / aspect) },
              type: detectImageType(bismillahMedia.mimeType),
            }),
          ],
        })
      );
    } else {
      bismillahChildren.push(
        new Paragraph({
          bidirectional: true,
          alignment: AlignmentType.CENTER,
          spacing: { before: ptToTwips(210) },
          children: [
            createTextRun('بسم الله الرحمن الرحیم', style, {
              fontFamily: style.fonts.heading,
              sizePt: 22,
              bold: true,
            }),
          ],
        })
      );
    }

    sections.push({
      properties: {
        type: SectionType.NEXT_PAGE,
        page: { size: pageSize, margin: pageMargins },
      },
      children: bismillahChildren,
    });
  }

  // 6b. Cover / Official Thesis Title Page (no page number)
  if (cover.enabled) {
    const coverChildren: Paragraph[] = [];
    const coverMedia = cover.coverImagePath ? mediaMap.get(cover.coverImagePath) : undefined;

    if (cover.fullImageOnly && coverMedia) {
      const fullWidthPx = mmToPixels96Dpi(style.page.widthMm);
      const fullHeightPx = mmToPixels96Dpi(style.page.heightMm);
      coverChildren.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 0, after: 0 },
          children: [
            new ImageRun({
              data: new Uint8Array(coverMedia.buffer),
              transformation: { width: fullWidthPx, height: fullHeightPx },
              type: detectImageType(coverMedia.mimeType),
            }),
          ],
        })
      );
      sections.push({
        properties: {
          type: SectionType.NEXT_PAGE,
          page: {
            size: pageSize,
            margin: { top: 0, bottom: 0, left: 0, right: 0 },
          },
        },
        children: coverChildren,
      });
    } else if (thesis.enabled) {
      if (coverMedia) {
        const logoPx = mmToPixels96Dpi(22);
        coverChildren.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: ptToTwips(12), after: ptToTwips(10) },
            children: [
              new ImageRun({
                data: new Uint8Array(coverMedia.buffer),
                transformation: { width: logoPx, height: logoPx },
                type: detectImageType(coverMedia.mimeType),
              }),
            ],
          })
        );
      }

      if (thesis.university) {
        coverChildren.push(
          new Paragraph({
            bidirectional: isRtl,
            alignment: AlignmentType.CENTER,
            spacing: { after: ptToTwips(6) },
            children: [
              createTextRun(thesis.university, style, {
                fontFamily: style.fonts.heading,
                sizePt: 14,
                bold: true,
              }),
            ],
          })
        );
      }
      if (thesis.faculty) {
        coverChildren.push(
          new Paragraph({
            bidirectional: isRtl,
            alignment: AlignmentType.CENTER,
            spacing: { after: ptToTwips(6) },
            children: [
              createTextRun(thesis.faculty, style, {
                fontFamily: style.fonts.heading,
                sizePt: 14,
                bold: true,
              }),
            ],
          })
        );
      }
      if (thesis.degree) {
        coverChildren.push(
          new Paragraph({
            bidirectional: isRtl,
            alignment: AlignmentType.CENTER,
            spacing: { after: ptToTwips(32) },
            children: [
              createTextRun(thesis.degree, style, {
                fontFamily: style.fonts.heading,
                sizePt: 14,
                bold: true,
              }),
            ],
          })
        );
      }

      coverChildren.push(
        new Paragraph({
          bidirectional: isRtl,
          alignment: AlignmentType.CENTER,
          spacing: { after: ptToTwips(8) },
          children: [
            createTextRun('عنوان:', style, {
              fontFamily: style.fonts.heading,
              sizePt: 14,
              bold: true,
            }),
          ],
        }),
        new Paragraph({
          bidirectional: isRtl,
          alignment: AlignmentType.CENTER,
          spacing: { after: ptToTwips(36) },
          children: createBidiTextRuns(cover.title || project.name, style, {
            fontFamily: style.fonts.heading,
            sizePt: 16,
            bold: true,
          }),
        })
      );

      if (thesis.supervisor) {
        coverChildren.push(
          new Paragraph({
            bidirectional: isRtl,
            alignment: AlignmentType.CENTER,
            spacing: { after: ptToTwips(4) },
            children: [
              createTextRun('استاد راهنما:', style, {
                fontFamily: style.fonts.heading,
                sizePt: 14,
                bold: true,
              }),
            ],
          }),
          new Paragraph({
            bidirectional: isRtl,
            alignment: AlignmentType.CENTER,
            spacing: { after: ptToTwips(16) },
            children: createBidiTextRuns(thesis.supervisor, style, {
              fontFamily: style.fonts.heading,
              sizePt: 14,
              bold: true,
            }),
          })
        );
      }

      if (thesis.advisor) {
        coverChildren.push(
          new Paragraph({
            bidirectional: isRtl,
            alignment: AlignmentType.CENTER,
            spacing: { after: ptToTwips(4) },
            children: [
              createTextRun('استاد مشاور:', style, {
                fontFamily: style.fonts.heading,
                sizePt: 12,
                bold: true,
              }),
            ],
          }),
          new Paragraph({
            bidirectional: isRtl,
            alignment: AlignmentType.CENTER,
            spacing: { after: ptToTwips(24) },
            children: createBidiTextRuns(thesis.advisor, style, {
              fontFamily: style.fonts.heading,
              sizePt: 12,
              bold: true,
            }),
          })
        );
      }

      if (cover.author) {
        coverChildren.push(
          new Paragraph({
            bidirectional: isRtl,
            alignment: AlignmentType.CENTER,
            spacing: { after: ptToTwips(4) },
            children: [
              createTextRun('نگارنده:', style, {
                fontFamily: style.fonts.heading,
                sizePt: 14,
                bold: true,
              }),
            ],
          }),
          new Paragraph({
            bidirectional: isRtl,
            alignment: AlignmentType.CENTER,
            spacing: { after: ptToTwips(28) },
            children: createBidiTextRuns(cover.author, style, {
              fontFamily: style.fonts.heading,
              sizePt: 14,
              bold: true,
            }),
          })
        );
      }

      if (cover.year) {
        coverChildren.push(
          new Paragraph({
            bidirectional: isRtl,
            alignment: AlignmentType.CENTER,
            spacing: { after: ptToTwips(6) },
            children: [
              createTextRun(cover.year, style, {
                fontFamily: style.fonts.heading,
                sizePt: 12,
                bold: true,
              }),
            ],
          })
        );
      }
      if (thesis.registerNumber) {
        coverChildren.push(
          new Paragraph({
            bidirectional: isRtl,
            alignment: AlignmentType.CENTER,
            children: [
              createTextRun(`شماره پایان‌نامه: ${thesis.registerNumber}`, style, {
                fontFamily: style.fonts.heading,
                sizePt: 12,
                bold: true,
              }),
            ],
          })
        );
      }

      sections.push({
        properties: {
          type: SectionType.NEXT_PAGE,
          page: { size: pageSize, margin: pageMargins },
        },
        children: coverChildren,
      });
    } else {
      if (coverMedia) {
        const aspect = coverMedia.height > 0 ? coverMedia.width / coverMedia.height : 0.7;
        const w = Math.min(coverMedia.width, maxImgWidthPx * 0.75);
        coverChildren.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: ptToTwips(20), after: ptToTwips(24) },
            children: [
              new ImageRun({
                data: new Uint8Array(coverMedia.buffer),
                transformation: { width: w, height: Math.round(w / aspect) },
                type: detectImageType(coverMedia.mimeType),
              }),
            ],
          })
        );
      }

      coverChildren.push(
        new Paragraph({
          bidirectional: isRtl,
          alignment: AlignmentType.CENTER,
          spacing: { before: ptToTwips(coverMedia ? 16 : 120), after: ptToTwips(16) },
          children: createBidiTextRuns(cover.title || project.name, style, {
            fontFamily: style.fonts.heading,
            sizePt: 26,
            bold: true,
          }),
        })
      );

      if (cover.subtitle) {
        coverChildren.push(
          new Paragraph({
            bidirectional: isRtl,
            alignment: AlignmentType.CENTER,
            spacing: { after: ptToTwips(32) },
            children: createBidiTextRuns(cover.subtitle, style, {
              fontFamily: style.fonts.heading,
              sizePt: 15,
              color: '475569',
            }),
          })
        );
      }

      if (cover.author) {
        coverChildren.push(
          new Paragraph({
            bidirectional: isRtl,
            alignment: AlignmentType.CENTER,
            spacing: { before: ptToTwips(48), after: ptToTwips(12) },
            children: createBidiTextRuns(cover.author, style, {
              fontFamily: style.fonts.body,
              sizePt: 14,
              bold: true,
            }),
          })
        );
      }

      if (cover.publisher || cover.year) {
        const imprint = [cover.publisher, cover.year].filter(Boolean).join(' — ');
        coverChildren.push(
          new Paragraph({
            bidirectional: isRtl,
            alignment: AlignmentType.CENTER,
            spacing: { before: ptToTwips(64) },
            children: createBidiTextRuns(imprint, style, {
              fontFamily: style.fonts.body,
              sizePt: 11,
              color: '64748B',
            }),
          })
        );
      }

      sections.push({
        properties: {
          type: SectionType.NEXT_PAGE,
          page: { size: pageSize, margin: pageMargins },
        },
        children: coverChildren,
      });
    }
  }

  // 6c. Front Matter Section
  const frontMatterChildren: Array<Paragraph | Table | TableOfContents> = [];

  if (thesis.enabled && thesis.declarationText?.trim()) {
    frontMatterChildren.push(
      new Paragraph({
        bidirectional: isRtl,
        alignment: AlignmentType.CENTER,
        spacing: { before: ptToTwips(16), after: ptToTwips(16) },
        children: [
          createTextRun('اظهارنامه دانشجو', style, {
            fontFamily: style.fonts.heading,
            sizePt: 16,
            bold: true,
          }),
        ],
      }),
      new Paragraph({
        bidirectional: isRtl,
        alignment: AlignmentType.BOTH,
        spacing: { after: ptToTwips(24), line: Math.round(style.body.lineSpacing * 240) },
        children: createBidiTextRuns(thesis.declarationText.trim(), style),
      })
    );
    const sigPara = buildSignatureParagraph(signatureMedia, AlignmentType.END);
    if (sigPara) frontMatterChildren.push(sigPara);
    frontMatterChildren.push(
      new Paragraph({
        bidirectional: isRtl,
        alignment: AlignmentType.END,
        spacing: { before: sigPara ? ptToTwips(4) : ptToTwips(28) },
        children: [
          createTextRun(
            `امضای دانشجو: ${cover.author || '.................'}    تاریخ: ${cover.year || '..........'}`,
            style
          ),
        ],
      }),
      new Paragraph({ children: [new PageBreak()] })
    );
  }

  if (thesis.enabled && thesis.copyrightRulesText?.trim()) {
    frontMatterChildren.push(
      new Paragraph({
        bidirectional: isRtl,
        alignment: AlignmentType.CENTER,
        spacing: { before: ptToTwips(16), after: ptToTwips(16) },
        children: [
          createTextRun('حق چاپ، نشر و مالکیت معنوی پایان‌نامه', style, {
            fontFamily: style.fonts.heading,
            sizePt: 16,
            bold: true,
          }),
        ],
      }),
      ...thesis.copyrightRulesText
        .trim()
        .split(/\r?\n/)
        .filter(Boolean)
        .map(
          (line) =>
            new Paragraph({
              bidirectional: isRtl,
              alignment: AlignmentType.BOTH,
              spacing: { after: ptToTwips(8), line: Math.round(style.body.lineSpacing * 240) },
              children: createBidiTextRuns(line.trim(), style),
            })
        )
    );
    const sigPara = buildSignatureParagraph(signatureMedia, AlignmentType.END);
    if (sigPara) frontMatterChildren.push(sigPara);
    frontMatterChildren.push(
      new Paragraph({
        bidirectional: isRtl,
        alignment: AlignmentType.END,
        spacing: { before: sigPara ? ptToTwips(4) : ptToTwips(24) },
        children: [
          createTextRun(
            `نام و امضای دانشجو: ${cover.author || '.................'}    تاریخ: ${cover.year || '..........'}`,
            style
          ),
        ],
      }),
      new Paragraph({ children: [new PageBreak()] })
    );
  }

  if (frontMatter.copyrightText?.trim()) {
    frontMatterChildren.push(
      new Paragraph({
        bidirectional: isRtl,
        alignment: mapAlignment(style.body.alignment, isRtl),
        spacing: { before: ptToTwips(24), after: ptToTwips(12), line: 280 },
        children: createBidiTextRuns(frontMatter.copyrightText.trim(), style, {
          sizePt: Math.max(9.5, style.body.fontSizePt - 1.5),
          color: '475569',
        }),
      }),
      new Paragraph({ children: [new PageBreak()] })
    );
  }

  if (frontMatter.dedication?.trim() || (thesis.enabled && thesis.acknowledgements?.trim())) {
    if (frontMatter.dedication?.trim()) {
      frontMatterChildren.push(
        new Paragraph({
          bidirectional: isRtl,
          alignment: AlignmentType.CENTER,
          spacing: { before: ptToTwips(48), after: ptToTwips(12) },
          children: [
            createTextRun(style.language === 'fa' ? 'تقدیم به' : 'Dedication', style, {
              fontFamily: style.fonts.heading,
              sizePt: 15,
              bold: true,
            }),
          ],
        }),
        new Paragraph({
          bidirectional: isRtl,
          alignment: AlignmentType.CENTER,
          spacing: { after: ptToTwips(28), line: 340 },
          children: createBidiTextRuns(frontMatter.dedication.trim(), style, {
            sizePt: style.body.fontSizePt,
            italics: true,
          }),
        })
      );
    }

    if (thesis.enabled && thesis.acknowledgements?.trim()) {
      frontMatterChildren.push(
        new Paragraph({
          bidirectional: isRtl,
          alignment: AlignmentType.CENTER,
          spacing: { before: ptToTwips(24), after: ptToTwips(12) },
          children: [
            createTextRun('سپاسگزاری', style, {
              fontFamily: style.fonts.heading,
              sizePt: 15,
              bold: true,
            }),
          ],
        }),
        new Paragraph({
          bidirectional: isRtl,
          alignment: AlignmentType.BOTH,
          spacing: { after: ptToTwips(16), line: Math.round(style.body.lineSpacing * 240) },
          children: createBidiTextRuns(thesis.acknowledgements.trim(), style),
        })
      );
    }

    frontMatterChildren.push(new Paragraph({ children: [new PageBreak()] }));
  }

  if (frontMatter.abstract?.trim()) {
    frontMatterChildren.push(
      new Paragraph({
        bidirectional: isRtl,
        alignment: AlignmentType.CENTER,
        spacing: { before: ptToTwips(16), after: ptToTwips(12) },
        children: [
          createTextRun(style.language === 'fa' ? 'چکیده' : 'Abstract', style, {
            fontFamily: style.fonts.heading,
            sizePt: style.headings.h2.fontSizePt,
            bold: true,
          }),
        ],
      }),
      new Paragraph({
        bidirectional: isRtl,
        alignment: mapAlignment(style.body.alignment, isRtl),
        spacing: { after: ptToTwips(12), line: Math.round(style.body.lineSpacing * 220) },
        children: createBidiTextRuns(frontMatter.abstract.trim(), style, {
          sizePt: Math.max(10, style.body.fontSizePt - 1),
        }),
      })
    );

    if (frontMatter.keywords?.trim()) {
      frontMatterChildren.push(
        new Paragraph({
          bidirectional: isRtl,
          alignment: mapAlignment(style.body.alignment, isRtl),
          spacing: { after: ptToTwips(16) },
          children: [
            createTextRun(style.language === 'fa' ? 'کلیدواژه‌ها: ' : 'Keywords: ', style, {
              sizePt: Math.max(10, style.body.fontSizePt - 1),
              bold: true,
            }),
            ...createBidiTextRuns(frontMatter.keywords.trim(), style, {
              sizePt: Math.max(10, style.body.fontSizePt - 1),
            }),
          ],
        })
      );
    }

    frontMatterChildren.push(new Paragraph({ children: [new PageBreak()] }));
  }

  const abbrRows = thesis.enabled ? parseAbbreviations(thesis.abbreviations) : [];
  if (abbrRows.length > 0) {
    frontMatterChildren.push(
      new Paragraph({
        bidirectional: isRtl,
        alignment: AlignmentType.CENTER,
        spacing: { before: ptToTwips(16), after: ptToTwips(14) },
        children: [
          createTextRun('فهرست علائم و اختصارات', style, {
            fontFamily: style.fonts.heading,
            sizePt: 14,
            bold: true,
          }),
        ],
      }),
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: abbrRows.map(
          (row) =>
            new TableRow({
              cantSplit: true,
              children: [
                new TableCell({
                  width: { size: 28, type: WidthType.PERCENTAGE },
                  margins: { top: 60, bottom: 60, left: 100, right: 100 },
                  children: [
                    new Paragraph({
                      bidirectional: false,
                      alignment: AlignmentType.LEFT,
                      children: [
                        createTextRun(row.symbol, style, {
                          fontFamily: style.fonts.latinFallback || 'Times New Roman',
                          sizePt: 12,
                          bold: true,
                          forceLtr: true,
                        }),
                      ],
                    }),
                  ],
                }),
                new TableCell({
                  width: { size: 72, type: WidthType.PERCENTAGE },
                  margins: { top: 60, bottom: 60, left: 100, right: 100 },
                  children: [
                    new Paragraph({
                      bidirectional: false,
                      alignment: AlignmentType.LEFT,
                      children: [
                        createTextRun(row.meaning, style, {
                          fontFamily: style.fonts.latinFallback || 'Times New Roman',
                          sizePt: 12,
                          forceLtr: true,
                        }),
                      ],
                    }),
                  ],
                }),
              ],
            })
        ),
      }),
      new Paragraph({ children: [new PageBreak()] })
    );
  }

  if (includeToc) {
    const seqTableId = style.language === 'fa' ? 'جدول' : 'Table';
    const seqFigureId = style.language === 'fa' ? 'شکل' : 'Figure';
    const shouldEmitLot =
      lotMode === 'always' || (lotMode === 'auto' && tableCount > 0);
    const shouldEmitLof =
      lofMode === 'always' || (lofMode === 'auto' && figureCount > 0);

    frontMatterChildren.push(
      new Paragraph({
        bidirectional: isRtl,
        alignment: AlignmentType.CENTER,
        keepNext: true,
        spacing: { before: ptToTwips(16), after: ptToTwips(16) },
        children: [
          createTextRun(style.language === 'fa' ? 'فهرست مطالب' : 'Table of Contents', style, {
            fontFamily: style.fonts.heading,
            sizePt: Math.min(18, style.headings.h1.fontSizePt),
            bold: true,
          }),
        ],
      }),
      new TableOfContents('', {
        hyperlink: true,
        headingStyleRange: '1-3',
      })
    );

    if (frontMatter.tocColophon?.trim()) {
      frontMatterChildren.push(
        new Paragraph({
          bidirectional: isRtl,
          alignment: AlignmentType.CENTER,
          spacing: { before: ptToTwips(32), after: ptToTwips(8), line: 260 },
          border: {
            top: { color: 'CBD5E1', space: 8, style: BorderStyle.SINGLE, size: 6 },
          },
          children: frontMatter.tocColophon
            .trim()
            .split(/\r?\n/)
            .flatMap((line, idx) => [
              ...(idx > 0 ? [new TextRun({ break: 1 })] : []),
              ...createBidiTextRuns(line.trim(), style, {
                sizePt: Math.max(8.5, style.body.fontSizePt - 1.5),
                color: '475569',
              }),
            ]),
        })
      );
    }

    if (shouldEmitLot) {
      frontMatterChildren.push(
        new Paragraph({ children: [new PageBreak()] }),
        new Paragraph({
          bidirectional: isRtl,
          alignment: AlignmentType.CENTER,
          keepNext: true,
          spacing: { before: ptToTwips(16), after: ptToTwips(14) },
          children: [
            createTextRun(style.language === 'fa' ? 'فهرست جداول' : 'List of Tables', style, {
              fontFamily: style.fonts.heading,
              sizePt: 14,
              bold: true,
            }),
          ],
        }),
        new Paragraph({
          bidirectional: isRtl,
          children: [new SimpleField(`TOC \\h \\z \\c "${seqTableId}"`)],
        })
      );
    }

    if (shouldEmitLof) {
      frontMatterChildren.push(
        new Paragraph({ children: [new PageBreak()] }),
        new Paragraph({
          bidirectional: isRtl,
          alignment: AlignmentType.CENTER,
          keepNext: true,
          spacing: { before: ptToTwips(16), after: ptToTwips(14) },
          children: [
            createTextRun(style.language === 'fa' ? 'فهرست شکل‌ها' : 'List of Figures', style, {
              fontFamily: style.fonts.heading,
              sizePt: 14,
              bold: true,
            }),
          ],
        }),
        new Paragraph({
          bidirectional: isRtl,
          children: [new SimpleField(`TOC \\h \\z \\c "${seqFigureId}"`)],
        })
      );
    }
  }

  if (frontMatterChildren.length > 0) {
    const showFrontNum = style.headerFooter.frontMatterNumberFormat !== 'none';
    sections.push({
      properties: {
        type: SectionType.NEXT_PAGE,
        page: {
          size: pageSize,
          margin: pageMargins,
          pageNumbers: showFrontNum
            ? {
                start: 1,
                formatType: mapPageNumberFormat(style.headerFooter.frontMatterNumberFormat),
              }
            : undefined,
        },
      },
      footers: showFrontNum
        ? {
            default: new Footer({
              children: [
                new Paragraph({
                  bidirectional: isRtl,
                  alignment: AlignmentType.CENTER,
                  children: [
                    new TextRun({
                      children: [PageNumber.CURRENT],
                      font: makeFontSpec(style.fonts.body),
                      size: ptToHalfPoints(Math.max(9.5, style.body.fontSizePt - 1.5)),
                      color: '64748B',
                    }),
                  ],
                }),
              ],
            }),
          }
        : undefined,
      children: frontMatterChildren,
    });
  }

  // 6d. Main Body Sections
  const oddHF = buildHeaderFooter(style, cover.title || project.name, cover.author || '', 'odd');
  const evenHF = buildHeaderFooter(style, cover.title || project.name, cover.author || '', 'even');

  chapterChunks.forEach((chunk, chunkIdx) => {
    const isFirstMainSection = chunkIdx === 0;
    sections.push({
      properties: {
        type:
          splitOnOddChapter && !isFirstMainSection
            ? SectionType.ODD_PAGE
            : SectionType.NEXT_PAGE,
        titlePage: style.editorial.differentFirstPage,
        page: {
          size: pageSize,
          margin: pageMargins,
          pageNumbers: isFirstMainSection
            ? {
                start: 1,
                formatType: mapPageNumberFormat(style.headerFooter.mainBodyNumberFormat),
              }
            : {
                formatType: mapPageNumberFormat(style.headerFooter.mainBodyNumberFormat),
              },
        },
      },
      headers: {
        default: oddHF.header,
        even: style.editorial.evenAndOddHeaders ? evenHF.header : oddHF.header,
      },
      footers: {
        default: oddHF.footer,
        even: style.editorial.evenAndOddHeaders ? evenHF.footer : oddHF.footer,
      },
      children: chunk,
    });
  });

  // 6e. English Back-Matter Section (Thesis)
  const hasEnglishBackMatter = Boolean(
    thesis.enabled &&
      (thesis.englishAbstract?.trim() ||
        thesis.englishDeclaration?.trim() ||
        thesis.englishTitle?.trim())
  );

  if (hasEnglishBackMatter) {
    const enChildren: Paragraph[] = [];
    const enFont = style.fonts.latinFallback || 'Times New Roman';

    if (thesis.englishAbstract?.trim()) {
      enChildren.push(
        new Paragraph({
          bidirectional: false,
          alignment: AlignmentType.LEFT,
          spacing: { before: ptToTwips(16), after: ptToTwips(12) },
          children: [
            createTextRun('Abstract', style, {
              fontFamily: enFont,
              sizePt: 14,
              bold: true,
              forceLtr: true,
            }),
          ],
        }),
        new Paragraph({
          bidirectional: false,
          alignment: AlignmentType.BOTH,
          spacing: { after: ptToTwips(12), line: 340 },
          children: [
            createTextRun(thesis.englishAbstract.trim(), style, {
              fontFamily: enFont,
              sizePt: 12,
              forceLtr: true,
            }),
          ],
        })
      );
      if (thesis.englishKeywords?.trim()) {
        enChildren.push(
          new Paragraph({
            bidirectional: false,
            alignment: AlignmentType.LEFT,
            spacing: { after: ptToTwips(16) },
            children: [
              createTextRun('Keywords: ', style, {
                fontFamily: enFont,
                sizePt: 12,
                bold: true,
                forceLtr: true,
              }),
              createTextRun(thesis.englishKeywords.trim(), style, {
                fontFamily: enFont,
                sizePt: 12,
                forceLtr: true,
              }),
            ],
          })
        );
      }
      if (thesis.englishDeclaration?.trim() || thesis.englishTitle?.trim()) {
        enChildren.push(new Paragraph({ children: [new PageBreak()] }));
      }
    }

    if (thesis.englishDeclaration?.trim()) {
      enChildren.push(
        new Paragraph({
          bidirectional: false,
          alignment: AlignmentType.CENTER,
          spacing: { before: ptToTwips(16), after: ptToTwips(16) },
          children: [
            createTextRun('Declaration', style, {
              fontFamily: enFont,
              sizePt: 14,
              bold: true,
              forceLtr: true,
            }),
          ],
        }),
        new Paragraph({
          bidirectional: false,
          alignment: AlignmentType.BOTH,
          spacing: { after: ptToTwips(24), line: 340 },
          children: [
            createTextRun(thesis.englishDeclaration.trim(), style, {
              fontFamily: enFont,
              sizePt: 12,
              forceLtr: true,
            }),
          ],
        })
      );
      const enSigPara = buildSignatureParagraph(signatureMedia, AlignmentType.RIGHT);
      if (enSigPara) enChildren.push(enSigPara);
      if (thesis.englishAuthor || thesis.englishYear) {
        enChildren.push(
          new Paragraph({
            bidirectional: false,
            alignment: AlignmentType.RIGHT,
            spacing: { before: enSigPara ? ptToTwips(4) : ptToTwips(20) },
            children: [
              createTextRun(
                `Student's Name: ${thesis.englishAuthor || ''}    Date: ${thesis.englishYear || ''}`,
                style,
                {
                  fontFamily: enFont,
                  sizePt: 11,
                  forceLtr: true,
                }
              ),
            ],
          })
        );
      }
      if (thesis.englishTitle?.trim()) {
        enChildren.push(new Paragraph({ children: [new PageBreak()] }));
      }
    }

    if (thesis.englishTitle?.trim()) {
      const enTitleLines: Array<{ text: string; sizePt: number; afterPt: number }> = [
        ...(thesis.englishUniversity
          ? [{ text: thesis.englishUniversity, sizePt: 13, afterPt: 6 }]
          : []),
        ...(thesis.englishFaculty ? [{ text: thesis.englishFaculty, sizePt: 13, afterPt: 10 }] : []),
        ...(thesis.englishDegree ? [{ text: thesis.englishDegree, sizePt: 12, afterPt: 28 }] : []),
        { text: 'Title:', sizePt: 12, afterPt: 6 },
        { text: thesis.englishTitle, sizePt: 16, afterPt: 32 },
        ...(thesis.englishSupervisor
          ? [
              { text: 'Supervisor:', sizePt: 12, afterPt: 4 },
              { text: thesis.englishSupervisor, sizePt: 12, afterPt: 16 },
            ]
          : []),
        ...(thesis.englishAdvisor
          ? [
              { text: 'Advisor:', sizePt: 12, afterPt: 4 },
              { text: thesis.englishAdvisor, sizePt: 12, afterPt: 24 },
            ]
          : []),
        ...(thesis.englishAuthor
          ? [
              { text: 'By:', sizePt: 12, afterPt: 4 },
              { text: thesis.englishAuthor, sizePt: 12, afterPt: 24 },
            ]
          : []),
        ...(thesis.englishYear ? [{ text: `Year: ${thesis.englishYear}`, sizePt: 12, afterPt: 6 }] : []),
        ...(thesis.registerNumber
          ? [{ text: `Register number: ${thesis.registerNumber}`, sizePt: 12, afterPt: 0 }]
          : []),
      ];

      enTitleLines.forEach((item, idx) => {
        enChildren.push(
          new Paragraph({
            bidirectional: false,
            alignment: AlignmentType.CENTER,
            spacing: {
              before: idx === 0 ? ptToTwips(36) : 0,
              after: ptToTwips(item.afterPt),
            },
            children: [
              createTextRun(item.text, style, {
                fontFamily: enFont,
                sizePt: item.sizePt,
                bold: true,
                forceLtr: true,
              }),
            ],
          })
        );
      });
    }

    sections.push({
      properties: {
        type: SectionType.NEXT_PAGE,
        page: { size: pageSize, margin: pageMargins },
      },
      children: enChildren,
    });
  }

  const doc = new Document({
    title: cover.title || project.name,
    creator: cover.author || 'md-book',
    features: {
      updateFields: true,
    },
    evenAndOddHeaderAndFooters: style.editorial.evenAndOddHeaders,
    footnotes,
    styles: {
      default: {
        document: {
          run: {
            font: makeFontSpec(style.fonts.body),
            size: ptToHalfPoints(style.body.fontSizePt),
            rightToLeft: isRtl,
          },
          paragraph: {
            bidirectional: isRtl,
          },
        },
      },
    },
    sections,
  });

  const rawBlob = await Packer.toBlob(doc);

  return postProcessDocxBlob(rawBlob, {
    style,
    uploadedFonts: options.uploadedFonts ?? [],
    referenceTemplate: options.referenceTemplate ?? null,
  });
}
