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

type MdToken = ReturnType<MarkdownIt['parse']>[number];

// OpenXML unit conversions (see AGENTS.md)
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

function stripFrontmatter(md: string): string {
  return md.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '');
}

interface ParsedFootnote {
  id: number;
  text: string;
}

function extractFootnotes(markdown: string): {
  bodyMarkdown: string;
  footnotesByLabel: Map<string, ParsedFootnote>;
} {
  const footnotesByLabel = new Map<string, ParsedFootnote>();
  let counter = 1;

  const bodyMarkdown = markdown.replace(
    /^\[\^([^\]]+)\]:\s*(.+)$/gm,
    (_full, label: string, text: string) => {
      const cleanLabel = label.trim();
      if (!footnotesByLabel.has(cleanLabel)) {
        footnotesByLabel.set(cleanLabel, { id: counter++, text: text.trim() });
      }
      return '';
    }
  );

  return { bodyMarkdown, footnotesByLabel };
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
 * Splits RTL prose containing embedded Latin words/phrases into separate TextRuns
 * using `style.fonts.latinFallback` and isolates them with Unicode LRI/PDI + RLM
 * so surrounding Persian parentheses like `(A4 دانشگاهی)` or `(Smith و همکاران، ۲۰۲۴)`
 * never invert in Microsoft Word.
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

  // Match contiguous Latin words/identifiers without consuming surrounding parentheses
  const segments = text.split(/([A-Za-z][A-Za-z0-9._:/+-]*(?:\s+[A-Za-z0-9._:/+-]+)*)/g);
  const runs: TextRun[] = [];
  const latinSizePt =
    style.body.fontSizePt >= 13.5 && !opts?.sizePt
      ? Math.max(11, style.body.fontSizePt - 2) // e.g. B Nazanin 14 -> Times New Roman 12
      : opts?.sizePt;

  for (const seg of segments) {
    if (!seg) continue;
    const isLatinSegment = /^[A-Za-z]/.test(seg);
    if (isLatinSegment) {
      runs.push(
        createTextRun(`\u2066${seg}\u2069`, style, {
          ...opts,
          sizePt: latinSizePt,
          fontFamily: latinFont,
          forceLtr: true,
        })
      );
    } else {
      // Anchor RTL parentheses with RLM so Word never flips them when adjacent to LTR runs
      const anchored = seg.replace(/\(/g, '\u200F(').replace(/\)/g, ')\u200F');
      runs.push(createTextRun(anchored, style, opts));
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
        createTextRun(`\u2066${token.content}\u2069`, style, {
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

  // Dedicated Chapter Title Page (Alborz Thesis Appendix 19: "فصل اول" 18pt + "عنوان فصل" 22pt centered on its own page)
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
  project: BookProject,
  kind: 'even' | 'odd'
): { header?: Header; footer?: Footer } {
  const { style, cover } = project;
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
      if (mode === 'bookTitle') headerText = cover.title || project.name;
      else if (mode === 'author') headerText = cover.author || '';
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
          children: [
            new TextRun({
              children: [PageNumber.CURRENT],
              font: makeFontSpec(style.fonts.body),
              size: ptToHalfPoints(Math.max(9, style.body.fontSizePt - 1.5)),
              color: '475569',
            }),
          ],
        }),
      ],
    });
  }

  return { header, footer };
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
  const { style, cover, frontMatter } = project;
  const isRtl = style.direction === 'rtl';
  const mediaMap = new Map(mediaAssets.map((m) => [m.path, m]));

  // 1. Strip frontmatter, process citations, extract footnotes
  const rawBody = stripFrontmatter(project.markdown);
  const { processedMarkdown, citedEntries } = processCitationsInMarkdown(
    rawBody,
    project.bibtex,
    style.citations.style,
    style.numerals
  );
  const { bodyMarkdown, footnotesByLabel } = extractFootnotes(processedMarkdown);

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

  const contentWidthMm = Math.max(
    60,
    style.page.widthMm - style.page.marginsMm.inner - style.page.marginsMm.outer
  );
  const maxImgWidthPx = mmToPixels96Dpi(contentWidthMm * 0.92);

  let i = 0;
  while (i < tokens.length) {
    const token = tokens[i];

    // Manual page break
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

    // Headings H1–H4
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

    // Paragraph (display math $$...$$ or standalone figure image or prose)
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

          const figNumberStr =
            style.editorial.chapterPrefixedCaptions && chapterCount > 0
              ? `${formatNumber(chapterCount, style.numerals)}-${formatNumber(chapterFigureCount, style.numerals)}`
              : formatNumber(figureCount, style.numerals);

          const captionLabel =
            style.language === 'fa'
              ? `شکل ${figNumberStr}: ${alt}`
              : `Figure ${figNumberStr}: ${alt}`;

          const captionPara = new Paragraph({
            bidirectional: isRtl,
            alignment: AlignmentType.CENTER,
            spacing: { before: ptToTwips(4), after: ptToTwips(12) },
            children: createBidiTextRuns(captionLabel, style, {
              fontFamily: style.fonts.caption,
              sizePt: style.captionFontSizePt,
              bold: style.language === 'fa',
              italics: style.language !== 'fa',
              color: '334155',
            }),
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

    // Blockquote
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

    // Bullet / Ordered Lists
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

    // Code block (one Paragraph per line inside shaded box so RTL comments don't merge lines)
    if (token.type === 'fence' || token.type === 'code_block') {
      const lines = token.content.replace(/\n$/, '').split('\n');
      const codeRuns: TextRun[] = [];
      lines.forEach((line, idx) => {
        if (idx > 0) codeRuns.push(new TextRun({ break: 1 }));
        codeRuns.push(
          createTextRun(`\u2066${line || ' '}\u2069`, style, {
            fontFamily: style.fonts.monospace,
            sizePt: style.codeFontSizePt,
            isCode: true,
          })
        );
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

    // GFM Tables
    if (token.type === 'table_open') {
      tableCount += 1;
      chapterTableCount += 1;
      const rows: TableRow[] = [];
      let inHeader = false;
      i += 1;

      while (i < tokens.length && tokens[i].type !== 'table_close') {
        if (tokens[i].type === 'thead_open') inHeader = true;
        if (tokens[i].type === 'thead_close') inHeader = false;

        if (tokens[i].type === 'tr_open') {
          const cells: TableCell[] = [];
          i += 1;
          while (i < tokens.length && tokens[i].type !== 'tr_close') {
            if (tokens[i].type === 'th_open' || tokens[i].type === 'td_open') {
              const inlineTok = tokens[i + 1];
              cells.push(
                new TableCell({
                  shading: inHeader
                    ? { type: ShadingType.CLEAR, fill: 'E2E8F0', color: 'auto' }
                    : undefined,
                  margins: {
                    top: ptToTwips(4),
                    bottom: ptToTwips(4),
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

      const tblNumberStr =
        style.editorial.chapterPrefixedCaptions && chapterCount > 0
          ? `${formatNumber(chapterCount, style.numerals)}-${formatNumber(chapterTableCount, style.numerals)}`
          : formatNumber(tableCount, style.numerals);

      const tableCaption = new Paragraph({
        bidirectional: isRtl,
        alignment: AlignmentType.CENTER,
        keepNext: style.editorial.tableCaptionPosition === 'above',
        spacing: { before: ptToTwips(10), after: ptToTwips(4) },
        children: [
          createTextRun(
            style.language === 'fa' ? `جدول ${tblNumberStr}` : `Table ${tblNumberStr}`,
            style,
            {
              fontFamily: style.fonts.caption,
              sizePt: style.captionFontSizePt,
              bold: true,
            }
          ),
        ],
      });

      const docxTable = new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        visuallyRightToLeft: isRtl,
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

  // 4. Append Bibliography section (RTL for Persian entries, LTR for English entries!)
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

  // 5. Build native OpenXML Footnotes map
  const footnotes: Record<number, { children: Paragraph[] }> = {};
  footnotesByLabel.forEach((fn) => {
    footnotes[fn.id] = {
      children: [
        new Paragraph({
          bidirectional: isRtl,
          alignment: mapAlignment(style.body.alignment, isRtl),
          spacing: { line: Math.round(style.citations.footnoteLineSpacing * 240) },
          children: createBidiTextRuns(fn.text, style, {
            fontFamily: style.fonts.footnote,
            sizePt: style.citations.footnoteFontSizePt,
          }),
        }),
      ],
    };
  });

  // 6. Assemble Document Sections (Cover -> Front Matter & TOC -> Main Body Sections)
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

  if (cover.enabled) {
    const coverChildren: Paragraph[] = [];
    if (cover.coverImagePath && mediaMap.has(cover.coverImagePath)) {
      const coverMedia = mediaMap.get(cover.coverImagePath)!;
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
        spacing: { before: ptToTwips(cover.coverImagePath ? 16 : 120), after: ptToTwips(16) },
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

  // Front Matter Section (Copyright, Dedication, Abstract, TOC)
  const frontMatterChildren: Array<Paragraph | TableOfContents> = [];
  if (frontMatter?.copyrightText?.trim()) {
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

  if (frontMatter?.dedication?.trim()) {
    frontMatterChildren.push(
      new Paragraph({
        bidirectional: isRtl,
        alignment: AlignmentType.CENTER,
        spacing: { before: ptToTwips(140), after: ptToTwips(24), line: 340 },
        children: createBidiTextRuns(frontMatter.dedication.trim(), style, {
          sizePt: style.body.fontSizePt + 1,
          italics: true,
        }),
      }),
      new Paragraph({ children: [new PageBreak()] })
    );
  }

  if (frontMatter?.abstract?.trim()) {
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

    if (options.includeToc) {
      frontMatterChildren.push(new Paragraph({ children: [new PageBreak()] }));
    }
  }

  if (options.includeToc) {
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
                      size: ptToHalfPoints(Math.max(9, style.body.fontSizePt - 1.5)),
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

  const oddHF = buildHeaderFooter(project, 'odd');
  const evenHF = buildHeaderFooter(project, 'even');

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
