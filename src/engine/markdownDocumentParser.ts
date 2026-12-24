import type { BookProject, CoverConfig, FrontMatterConfig, ThesisConfig } from '../types/book';

export interface ParsedMarkdownDocument {
  cover: CoverConfig;
  frontMatter: FrontMatterConfig;
  thesis: ThesisConfig;
  /** Whether TOC should be included (from frontmatter `toc: true|false`, default true) */
  includeToc: boolean;
  /** `auto` = include only when tables exist; `always` = always; `never` = never */
  lotMode: 'auto' | 'always' | 'never';
  /** `auto` = include only when figures exist; `always` = always; `never` = never */
  lofMode: 'auto' | 'always' | 'never';
  /** `auto` = include only when charts exist; `always` = always; `never` = never */
  locMode: 'auto' | 'always' | 'never';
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

/** Official Alborz Medical University Dey 1402 Appendix 5 Student Declaration */
export function buildDefaultAlborzDeclaration(
  author?: string,
  degree?: string,
  faculty?: string,
  university?: string
): string {
  const name = author?.trim() || '................';
  const deg = degree?.trim() || 'دکتری عمومی / کارشناسی ارشد / دستیاری';
  const fac = faculty?.trim() || 'دانشکده ................';
  const uni = university?.trim() || 'دانشگاه علوم پزشکی البرز';
  return `اینجانب ${name} دانشجوی دوره ${deg} ${fac} ${uni} گواهی می‌نمایم که تحقیقات ارائه شده در این پایان‌نامه توسط اینجانب انجام شده و صحت و اصالت مطالب نگارش شده مورد تایید می‌باشد و در موارد استفاده از کار دیگر محققان به مرجع مورد استفاده اشاره شده است. به‌علاوه گواهی می‌نمایم که مطالب مندرج در پایان‌نامه تاکنون برای دریافت مدرک توسط اینجانب یا فرد دیگری ارائه نشده است و هیچ بخش آن از کار سایر دانشجویان و محققین کپی نشده است. در تدوین متن پایان‌نامه دستورالعمل مصوب دانشگاه را به‌طور کامل رعایت کرده‌ام.`;
}

/** Official Alborz Medical University Dey 1402 Appendix 6 Copyright & IP Rules */
export function buildDefaultAlborzCopyright(university?: string): string {
  const uni = university?.trim() || 'دانشگاه علوم پزشکی البرز';
  return [
    '۱- هرگونه کپی‌برداری به صورت کل پایان‌نامه یا بخشی از آن تنها با موافقت استاد راهنما مجاز می‌باشد.',
    `۲- کلیه حقوق معنوی این اثر متعلق به ${uni} می‌باشد و بدون اجازه کتبی دانشگاه به شخص ثالث قابل واگذاری نیست.`,
    '۳- استفاده از اطلاعات و نتایج موجود در پایان‌نامه بدون ذکر مرجع مجاز نمی‌باشد.',
  ].join('\n');
}

/** Official Alborz Medical University Dey 1402 Appendix 13 English Declaration */
export function buildDefaultAlborzEnglishDeclaration(
  enFaculty?: string,
  enUniversity?: string
): string {
  const fac = enFaculty?.trim() || 'Faculty of ................';
  const uni = enUniversity?.trim() || 'Alborz University of Medical Sciences';
  return [
    `Hereby I declare that the present thesis is exclusively my own work, based on my research at the ${fac}, ${uni}, Karaj, Iran.`,
    'I also declare that no part of this thesis has been submitted in this form to any other university or institution of higher education for an academic degree.',
    'Information delivered from the published or unpublished work of others has been acknowledged in the text and a list of reference is given.',
    `All the rights including printing, duplication, translation, adoption, etc., of the results of this thesis is reserved for the ${uni}. Criticism by mentioning the source is allowed.`,
  ].join('\n\n');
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
 * `:::appendix`, `:::knowledge-translation`, `:::defense-minutes`,
 * `:::english-declaration`, `:::english-abstract`), and optional ```` ```references ````
 * directly from the Markdown text.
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

  // 2. Extract structural front-matter & back-matter blocks (allowing empty body for default official texts)
  const structuralBlocks = new Map<string, string>();
  const structuralRegex =
    /^:::(declaration|copyright|dedication|acknowledgements|abstract|abbreviations|colophon|appendix|knowledge-translation|defense-minutes|english-abstract|english-declaration)[ \t]*\r?\n([\s\S]*?)^:::[ \t]*$/gm;

  working = working.replace(structuralRegex, (_full, kind: string, content: string) => {
    const k = kind.toLowerCase();
    const trimmedContent = content.trim();
    const prev = structuralBlocks.get(k);
    structuralBlocks.set(
      k,
      prev !== undefined ? [prev, trimmedContent].filter(Boolean).join('\n\n') : trimmedContent
    );
    return '';
  });

  const extractAbstractAndKeywords = (
    raw: string | undefined,
    fallbackKeywords: string | undefined
  ): { text?: string; keywords?: string } => {
    if (!raw) return { text: undefined, keywords: fallbackKeywords };
    let keywords = fallbackKeywords;
    const lines = raw.split(/\r?\n/);
    const kept: string[] = [];
    for (const ln of lines) {
      const kwMatch = ln.match(/^(?:کلیدواژه‌ها|کلیدواژه|کلمات کلیدی|keywords)\s*[:：]\s*(.+)$/i);
      if (kwMatch) {
        keywords = kwMatch[1].trim();
      } else {
        kept.push(ln);
      }
    }
    return { text: kept.join('\n').trim() || undefined, keywords };
  };

  const faAbs = extractAbstractAndKeywords(
    structuralBlocks.get('abstract') || project.frontMatter?.abstract,
    meta.keywords ?? project.frontMatter?.keywords
  );
  const enAbs = extractAbstractAndKeywords(
    structuralBlocks.get('english-abstract') || project.thesis?.englishAbstract,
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
    Boolean(bismillahRaw) &&
    bismillahBool === undefined &&
    /\.(png|jpe?g|webp|gif)$/i.test(bismillahRaw);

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
    coverImagePath: meta.cover_image ?? meta.logo ?? project.cover.coverImagePath,
  };

  const thesisEnabled =
    parseBool(meta.thesis) ?? (isThesisPreset || Boolean(project.thesis?.enabled));

  const university = meta.university ?? project.thesis?.university;
  const faculty = meta.faculty ?? project.thesis?.faculty;
  const degree = meta.degree ?? project.thesis?.degree;
  const enUniversity =
    meta.en_university ?? meta.english_university ?? project.thesis?.englishUniversity;
  const enFaculty = meta.en_faculty ?? meta.english_faculty ?? project.thesis?.englishFaculty;

  // Auto-populate official Alborz Appendix 5 / 6 / 13 texts when block is present with empty body or frontmatter is `default`
  let declarationText = structuralBlocks.get('declaration');
  if (
    (structuralBlocks.has('declaration') && !declarationText) ||
    meta.declaration?.toLowerCase() === 'default'
  ) {
    declarationText = buildDefaultAlborzDeclaration(cover.author, degree, faculty, university);
  } else if (declarationText === undefined) {
    declarationText = project.thesis?.declarationText;
  }

  let copyrightRulesText = thesisEnabled ? structuralBlocks.get('copyright') : undefined;
  if (
    thesisEnabled &&
    ((structuralBlocks.has('copyright') && !copyrightRulesText) ||
      meta.copyright?.toLowerCase() === 'default')
  ) {
    copyrightRulesText = buildDefaultAlborzCopyright(university);
  } else if (copyrightRulesText === undefined) {
    copyrightRulesText = project.thesis?.copyrightRulesText;
  }

  let englishDeclaration = structuralBlocks.get('english-declaration');
  if (
    (structuralBlocks.has('english-declaration') && !englishDeclaration) ||
    meta.en_declaration?.toLowerCase() === 'default' ||
    meta.english_declaration?.toLowerCase() === 'default'
  ) {
    englishDeclaration = buildDefaultAlborzEnglishDeclaration(enFaculty, enUniversity);
  } else if (englishDeclaration === undefined) {
    englishDeclaration = project.thesis?.englishDeclaration;
  }

  const frontMatter: FrontMatterConfig = {
    copyrightText:
      thesisEnabled && structuralBlocks.has('copyright')
        ? undefined
        : structuralBlocks.get('copyright') || project.frontMatter?.copyrightText,
    dedication: structuralBlocks.get('dedication') || project.frontMatter?.dedication,
    abstract: faAbs.text,
    keywords: faAbs.keywords,
    tocColophon: structuralBlocks.get('colophon') || project.frontMatter?.tocColophon,
  };

  const thesis: ThesisConfig = {
    enabled: thesisEnabled,
    includeBismillah: bismillahIsImagePath
      ? true
      : bismillahBool ??
        project.thesis?.includeBismillah ??
        project.activePresetId === 'academic-alborz-thesis',
    includeBlankPages: parseBool(meta.blank_pages) ?? project.thesis?.includeBlankPages ?? false,
    bismillahImagePath: bismillahIsImagePath
      ? bismillahRaw
      : meta.bismillah_image ?? project.thesis?.bismillahImagePath,
    signatureImagePath: meta.signature ?? meta.signature_image ?? project.thesis?.signatureImagePath,
    university,
    faculty,
    degree,
    supervisor: meta.supervisor ?? project.thesis?.supervisor,
    advisor: meta.advisor ?? meta.consultant ?? project.thesis?.advisor,
    registerNumber: meta.register_number ?? meta.registernumber ?? project.thesis?.registerNumber,
    declarationText,
    copyrightRulesText,
    acknowledgements:
      structuralBlocks.get('acknowledgements') || project.thesis?.acknowledgements,
    abbreviations: structuralBlocks.get('abbreviations') || project.thesis?.abbreviations,
    includeListOfTables: project.thesis?.includeListOfTables ?? thesisEnabled,
    includeListOfFigures: project.thesis?.includeListOfFigures ?? thesisEnabled,
    includeListOfCharts: project.thesis?.includeListOfCharts ?? thesisEnabled,
    appendixMarkdown: structuralBlocks.get('appendix') || project.thesis?.appendixMarkdown,
    knowledgeTranslationMarkdown:
      structuralBlocks.get('knowledge-translation') ||
      project.thesis?.knowledgeTranslationMarkdown,
    defenseMinutesText:
      structuralBlocks.get('defense-minutes') || project.thesis?.defenseMinutesText,
    englishDeclaration,
    englishAbstract: enAbs.text,
    englishKeywords: enAbs.keywords,
    englishTitle: meta.en_title ?? meta.english_title ?? project.thesis?.englishTitle,
    englishUniversity: enUniversity,
    englishFaculty: enFaculty,
    englishDegree: meta.en_degree ?? meta.english_degree ?? project.thesis?.englishDegree,
    englishSupervisor:
      meta.en_supervisor ?? meta.english_supervisor ?? project.thesis?.englishSupervisor,
    englishAdvisor:
      meta.en_consultant ??
      meta.english_consultant ??
      meta.en_advisor ??
      meta.english_advisor ??
      project.thesis?.englishAdvisor,
    englishAuthor: meta.en_author ?? meta.english_author ?? project.thesis?.englishAuthor,
    englishYear: meta.en_year ?? meta.english_year ?? project.thesis?.englishYear,
  };

  const includeToc = parseBool(meta.toc) ?? defaultIncludeToc;
  const lotMode =
    parseBoolOrAuto(meta.lot) ?? (thesis.enabled && thesis.includeListOfTables ? 'auto' : 'never');
  const lofMode =
    parseBoolOrAuto(meta.lof) ?? (thesis.enabled && thesis.includeListOfFigures ? 'auto' : 'never');
  const locMode =
    parseBoolOrAuto(meta.loc) ?? (thesis.enabled && thesis.includeListOfCharts ? 'auto' : 'never');

  return {
    cover,
    frontMatter,
    thesis,
    includeToc,
    lotMode,
    lofMode,
    locMode,
    embeddedReferences,
    bodyMarkdown: working.trim(),
  };
}
