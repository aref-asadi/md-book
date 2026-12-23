import type { BookProject, CoverConfig, FrontMatterConfig, ThesisConfig } from '../types/book';

export interface ParsedMarkdownDocument {
  cover: CoverConfig;
  frontMatter: FrontMatterConfig;
  thesis: ThesisConfig;
  /** Whether TOC should be included (from frontmatter `toc: true|false`, default true) */
  includeToc: boolean;
  /** `auto` = include only when tables exist; `true` = always; `false` = never */
  lotMode: 'auto' | 'always' | 'never';
  /** `auto` = include only when figures exist; `true` = always; `false` = never */
  lofMode: 'auto' | 'always' | 'never';
  /** Optional embedded JSON or BibTeX references extracted from ```references fenced block */
  embeddedReferences?: string;
  /** Clean body Markdown with YAML frontmatter, structural blocks, and ```references stripped */
  bodyMarkdown: string;
}

function parseBoolOrAuto(val: string | undefined): 'auto' | 'always' | 'never' | undefined {
  if (!val) return undefined;
  const v = val.trim().toLowerCase();
  if (v === 'auto') return 'auto';
  if (v === 'true' || v === 'yes' || v === '1') return 'always';
  if (v === 'false' || v === 'no' || v === '0') return 'never';
  return undefined;
}

function parseBool(val: string | undefined): boolean | undefined {
  if (!val) return undefined;
  const v = val.trim().toLowerCase();
  if (v === 'true' || v === 'yes' || v === '1') return true;
  if (v === 'false' || v === 'no' || v === '0') return false;
  return undefined;
}

/**
 * Parses YAML frontmatter key-value pairs cleanly (supports both snake_case and camelCase).
 */
export function parseExtendedFrontmatter(markdown: string): {
  meta: Record<string, string>;
  body: string;
} {
  const match = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!match) {
    return { meta: {}, body: markdown };
  }

  const meta: Record<string, string> = {};
  const lines = match[1].split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const colonIdx = trimmed.indexOf(':');
    if (colonIdx === -1) continue;
    const key = trimmed.slice(0, colonIdx).trim().toLowerCase();
    let value = trimmed.slice(colonIdx + 1).trim();
    // Strip inline comments that are outside quotes
    if (!value.startsWith('"') && !value.startsWith("'")) {
      value = value.replace(/\s+#.*$/, '').trim();
    }
    value = value.replace(/^["']|["']$/g, '').trim();
    if (key && value !== '') {
      meta[key] = value;
    }
  }

  return {
    meta,
    body: markdown.slice(match[0].length),
  };
}

/**
 * Markdown-First / Agent-First unified document parser.
 * Extracts YAML frontmatter, structural page blocks (`:::declaration`, `:::copyright`,
 * `:::dedication`, `:::acknowledgements`, `:::abstract`, `:::abbreviations`, `:::colophon`,
 * `:::english-abstract`, `:::english-declaration`), and optional ```` ```references ````
 * directly from the Markdown text, merging gracefully with project defaults.
 */
export function parseMarkdownDocument(
  project: BookProject,
  defaultIncludeToc = true
): ParsedMarkdownDocument {
  const { meta, body: afterFm } = parseExtendedFrontmatter(project.markdown);

  let working = afterFm;
  let embeddedReferences: string | undefined;

  // 1. Extract optional ```references block (JSON or BibTeX) directly from Markdown
  working = working.replace(
    /^```references[ \t]*\r?\n([\s\S]*?)^```[ \t]*$/gm,
    (_full, content: string) => {
      const clean = content.trim();
      if (clean) {
        embeddedReferences = embeddedReferences
          ? `${embeddedReferences}\n\n${clean}`
          : clean;
      }
      return '';
    }
  );

  // 2. Extract structural front-matter & back-matter blocks (`:::declaration`, `:::abstract`, etc.)
  const structuralBlocks = new Map<string, string>();
  const structuralRegex =
    /^:::(declaration|copyright|dedication|acknowledgements|abstract|abbreviations|colophon|english-abstract|english-declaration)[ \t]*\r?\n([\s\S]*?)^:::[ \t]*$/gm;

  working = working.replace(structuralRegex, (_full, kind: string, content: string) => {
    const k = kind.toLowerCase();
    const prev = structuralBlocks.get(k);
    structuralBlocks.set(k, prev ? `${prev}\n\n${content.trim()}` : content.trim());
    return '';
  });

  // Helper to split optional `کلیدواژه‌ها:` / `Keywords:` line out of abstract blocks
  const extractAbstractAndKeywords = (
    raw: string | undefined,
    fallbackKeywords: string | undefined
  ): { text?: string; keywords?: string } => {
    if (!raw) return { text: undefined, keywords: fallbackKeywords };
    let keywords = fallbackKeywords;
    const lines = raw.split(/\r?\n/);
    const kept: string[] = [];
    for (const ln of lines) {
      const kwMatch = ln.match(/^(?:کلیدواژه‌ها|کلیدواژه|keywords)\s*[:：]\s*(.+)$/i);
      if (kwMatch) {
        keywords = kwMatch[1].trim();
      } else {
        kept.push(ln);
      }
    }
    return { text: kept.join('\n').trim() || undefined, keywords };
  };

  const faAbs = extractAbstractAndKeywords(
    structuralBlocks.get('abstract') ?? project.frontMatter?.abstract,
    meta.keywords ?? project.frontMatter?.keywords
  );
  const enAbs = extractAbstractAndKeywords(
    structuralBlocks.get('english-abstract') ?? project.thesis?.englishAbstract,
    meta.en_keywords ?? meta.english_keywords ?? project.thesis?.englishKeywords
  );

  const isThesisPreset =
    project.activePresetId === 'academic-alborz-thesis' ||
    project.activePresetId === 'academic-persian-thesis' ||
    meta.preset === 'academic-alborz-thesis' ||
    meta.preset === 'academic-persian-thesis' ||
    Boolean(meta.university || meta.supervisor || meta.degree || meta.bismillah);

  const bismillahRaw = meta.bismillah;
  const bismillahBool = parseBool(bismillahRaw);
  const bismillahIsImagePath =
    Boolean(bismillahRaw) && bismillahBool === undefined && /\.(png|jpe?g|webp|gif)$/i.test(bismillahRaw);

  const coverEnabled =
    parseBool(meta.cover) ??
    (Boolean(meta.title || meta.cover_image || meta.university) ? true : project.cover.enabled);

  const cover: CoverConfig = {
    enabled: coverEnabled,
    fullImageOnly:
      parseBool(meta.cover_full_image ?? meta.full_image_only) ?? project.cover.fullImageOnly,
    title: meta.title ?? project.cover.title ?? project.name,
    subtitle: meta.subtitle ?? project.cover.subtitle,
    author: meta.author ?? project.cover.author ?? '',
    publisher: meta.publisher ?? project.cover.publisher,
    year: meta.year ?? project.cover.year,
    coverImagePath:
      meta.cover_image ?? meta.logo ?? project.cover.coverImagePath,
  };

  const frontMatter: FrontMatterConfig = {
    copyrightText: structuralBlocks.get('copyright') ?? project.frontMatter?.copyrightText,
    dedication: structuralBlocks.get('dedication') ?? project.frontMatter?.dedication,
    abstract: faAbs.text,
    keywords: faAbs.keywords,
    tocColophon: structuralBlocks.get('colophon') ?? project.frontMatter?.tocColophon,
  };

  const thesisEnabled = parseBool(meta.thesis) ?? (isThesisPreset || Boolean(project.thesis?.enabled));

  const thesis: ThesisConfig = {
    enabled: thesisEnabled,
    includeBismillah:
      bismillahIsImagePath
        ? true
        : bismillahBool ?? project.thesis?.includeBismillah ?? (project.activePresetId === 'academic-alborz-thesis'),
    bismillahImagePath: bismillahIsImagePath
      ? bismillahRaw
      : meta.bismillah_image ?? project.thesis?.bismillahImagePath,
    signatureImagePath: meta.signature ?? meta.signature_image ?? project.thesis?.signatureImagePath,
    university: meta.university ?? project.thesis?.university,
    faculty: meta.faculty ?? project.thesis?.faculty,
    degree: meta.degree ?? project.thesis?.degree,
    supervisor: meta.supervisor ?? project.thesis?.supervisor,
    advisor: meta.advisor ?? project.thesis?.advisor,
    registerNumber: meta.register_number ?? meta.registernumber ?? project.thesis?.registerNumber,
    declarationText: structuralBlocks.get('declaration') ?? project.thesis?.declarationText,
    copyrightRulesText:
      thesisEnabled && structuralBlocks.has('copyright')
        ? structuralBlocks.get('copyright')
        : project.thesis?.copyrightRulesText,
    acknowledgements: structuralBlocks.get('acknowledgements') ?? project.thesis?.acknowledgements,
    abbreviations: structuralBlocks.get('abbreviations') ?? project.thesis?.abbreviations,
    includeListOfTables: project.thesis?.includeListOfTables ?? thesisEnabled,
    includeListOfFigures: project.thesis?.includeListOfFigures ?? thesisEnabled,
    englishAbstract: enAbs.text,
    englishKeywords: enAbs.keywords,
    englishDeclaration:
      structuralBlocks.get('english-declaration') ?? project.thesis?.englishDeclaration,
    englishTitle: meta.en_title ?? meta.english_title ?? project.thesis?.englishTitle,
    englishUniversity:
      meta.en_university ?? meta.english_university ?? project.thesis?.englishUniversity,
    englishFaculty: meta.en_faculty ?? meta.english_faculty ?? project.thesis?.englishFaculty,
    englishDegree: meta.en_degree ?? meta.english_degree ?? project.thesis?.englishDegree,
    englishSupervisor:
      meta.en_supervisor ?? meta.english_supervisor ?? project.thesis?.englishSupervisor,
    englishAdvisor: meta.en_advisor ?? meta.english_advisor ?? project.thesis?.englishAdvisor,
    englishAuthor: meta.en_author ?? meta.english_author ?? project.thesis?.englishAuthor,
    englishYear: meta.en_year ?? meta.english_year ?? project.thesis?.englishYear,
  };

  // Avoid printing `copyright` twice when in thesis mode (thesis has its own official copyright page)
  if (thesis.enabled && structuralBlocks.has('copyright')) {
    frontMatter.copyrightText = undefined;
  }

  const includeToc = parseBool(meta.toc) ?? defaultIncludeToc;
  const lotMode =
    parseBoolOrAuto(meta.lot) ?? (thesis.enabled && thesis.includeListOfTables ? 'auto' : 'never');
  const lofMode =
    parseBoolOrAuto(meta.lof) ?? (thesis.enabled && thesis.includeListOfFigures ? 'auto' : 'never');

  return {
    cover,
    frontMatter,
    thesis,
    includeToc,
    lotMode,
    lofMode,
    embeddedReferences,
    bodyMarkdown: working.trim(),
  };
}
