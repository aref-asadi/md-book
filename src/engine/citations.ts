import type { CitationStyle, NumeralSystem } from '../types/book';
import { formatNumber } from './orthography';

export interface BibEntry {
  key: string;
  type: string;
  title: string;
  author: string;
  year: string;
  journal?: string;
  publisher?: string;
  volume?: string;
  number?: string;
  pages?: string;
  doi?: string;
  url?: string;
  raw: Record<string, string>;
}

/**
 * Returns true if the bibliography entry is written in Latin script (English/European)
 * rather than Persian/Arabic, so it can be formatted and aligned LTR cleanly.
 */
export function isLatinBibEntry(entry: BibEntry): boolean {
  return !/[\u0600-\u06FF]/.test(`${entry.author} ${entry.title}`);
}

/**
 * Converts a CSL-JSON or simplified JSON array string into BibTeX format.
 * Supports both standard CSL-JSON (`id`, `issued.date-parts`, `author: [{family, given}]`)
 * and simplified agent-friendly JSON (`key`, `author: "string"`, `year: "1402"`, `publisher`, `journal`).
 */
export function cslJsonToBibTeX(jsonText: string): string {
  const parsed = JSON.parse(jsonText);
  const items: Array<Record<string, unknown>> = Array.isArray(parsed) ? parsed : [parsed];

  return items
    .map((item, idx) => {
      const key = String(item.key || item.id || `ref${idx + 1}`).replace(/[^a-zA-Z0-9_:-]/g, '');
      const cslType = String(item.type || 'article').toLowerCase();
      const bibType = cslType.includes('book') ? 'book' : 'article';

      let authorStr = 'Unknown Author';
      if (typeof item.author === 'string' && item.author.trim()) {
        authorStr = item.author.trim();
      } else if (Array.isArray(item.author) && item.author.length > 0) {
        authorStr = item.author
          .map((a: Record<string, string>) => {
            if (a.literal) return a.literal;
            return [a.family, a.given].filter(Boolean).join(', ');
          })
          .join(' and ');
      }

      const issued = item.issued as { 'date-parts'?: number[][] } | undefined;
      const year =
        item.year !== undefined
          ? String(item.year)
          : issued?.['date-parts']?.[0]?.[0]
            ? String(issued['date-parts'][0][0])
            : 'n.d.';

      const fields: string[] = [
        `  author = {${authorStr}}`,
        `  title = {${String(item.title || 'Untitled')}}`,
      ];
      if (item['container-title'] || item.journal) {
        fields.push(`  journal = {${String(item['container-title'] || item.journal)}}`);
      }
      if (item.publisher) fields.push(`  publisher = {${String(item.publisher)}}`);
      if (item.volume) fields.push(`  volume = {${String(item.volume)}}`);
      if (item.page || item.pages) fields.push(`  pages = {${String(item.page || item.pages)}}`);
      if (item.DOI || item.doi) fields.push(`  doi = {${String(item.DOI || item.doi)}}`);
      fields.push(`  year = {${year}}`);

      return `@${bibType}{${key},\n${fields.join(',\n')}\n}`;
    })
    .join('\n\n');
}

/**
 * Parses either a JSON array (CSL-JSON or simplified JSON) OR standard BibTeX into BibEntry[].
 */
export function parseReferencesSource(source: string): BibEntry[] {
  const trimmed = source.trim();
  if (!trimmed) return [];

  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const bib = cslJsonToBibTeX(trimmed);
      return parseBibTeX(bib);
    } catch {
      // Fall through to BibTeX parser if not valid JSON
    }
  }
  return parseBibTeX(trimmed);
}

export function parseBibTeX(bibtex: string): BibEntry[] {
  const entries: BibEntry[] = [];
  if (!bibtex.trim()) return entries;

  const entryRegex = /@(\w+)\s*\{\s*([^,\s]+)\s*,([\s\S]*?)\n\s*\}(?=\s*(?:@|$))/g;
  let match: RegExpExecArray | null;

  const normalized = bibtex.replace(/\r\n/g, '\n').trim() + '\n';

  while ((match = entryRegex.exec(normalized)) !== null) {
    const [, type, key, body] = match;
    const fields: Record<string, string> = {};

    const fieldRegex = /(\w+)\s*=\s*(?:\{([\s\S]*?)\}|"([\s\S]*?)"|(\d+))\s*,?/g;
    let fMatch: RegExpExecArray | null;
    while ((fMatch = fieldRegex.exec(body)) !== null) {
      const fieldName = fMatch[1].toLowerCase();
      const val = (fMatch[2] ?? fMatch[3] ?? fMatch[4] ?? '').replace(/\s+/g, ' ').trim();
      fields[fieldName] = val;
    }

    entries.push({
      key: key.trim(),
      type: type.toLowerCase(),
      title: fields.title || 'Untitled',
      author: fields.author || 'Unknown Author',
      year: fields.year || 'n.d.',
      journal: fields.journal || fields.booktitle,
      publisher: fields.publisher,
      volume: fields.volume,
      number: fields.number,
      pages: fields.pages,
      doi: fields.doi,
      url: fields.url,
      raw: fields,
    });
  }

  return entries;
}

function getPrimaryAuthorLastName(authorField: string): string {
  const firstAuthor = authorField.split(/\s+and\s+|\s+و\s+/i)[0].trim();
  if (/[,،]/.test(firstAuthor)) {
    return firstAuthor.split(/[,،]/)[0].trim();
  }
  const parts = firstAuthor.split(/\s+/);
  return parts[parts.length - 1] || firstAuthor;
}

function hasMultipleAuthors(authorField: string): boolean {
  return /\s+and\s+|\s+و\s+/i.test(authorField);
}

export function formatInlineCitation(
  keys: Array<{ key: string; locator?: string }>,
  entryMap: Map<string, BibEntry>,
  style: CitationStyle,
  numerals: NumeralSystem,
  citedOrder: string[]
): string {
  const parts = keys.map(({ key, locator }) => {
    const entry = entryMap.get(key);
    if (!entry) return `[?${key}]`;

    if (style === 'ieee' || style === 'vancouver') {
      const idx = citedOrder.indexOf(key) + 1;
      const num = formatNumber(idx, numerals);
      if (style === 'vancouver') {
        return locator ? `(${num}، ${locator})` : `(${num})`;
      }
      return locator ? `[${num}, ${locator}]` : `[${num}]`;
    }

    const lastName = getPrimaryAuthorLastName(entry.author);
    const etAl = hasMultipleAuthors(entry.author)
      ? style.startsWith('persian')
        ? ' و همکاران'
        : ' et al.'
      : '';
    const year = formatNumber(entry.year, numerals);
    const sep = style.startsWith('persian') ? '، ' : ', ';
    const loc = locator ? `${sep}${locator}` : '';

    return `${lastName}${etAl}${sep}${year}${loc}`;
  });

  if (style === 'ieee' || style === 'vancouver') {
    return parts.join('');
  }

  const joiner = style.startsWith('persian') ? '؛ ' : '; ';
  return `(${parts.join(joiner)})`;
}

export function formatNarrativeCitation(
  entry: BibEntry,
  style: CitationStyle,
  numerals: NumeralSystem,
  citedOrder: string[]
): string {
  const lastName = getPrimaryAuthorLastName(entry.author);
  const etAl = hasMultipleAuthors(entry.author)
    ? style.startsWith('persian') || !isLatinBibEntry(entry)
      ? ' و همکاران'
      : ' et al.'
    : '';

  if (style === 'ieee') {
    const num = formatNumber(citedOrder.indexOf(entry.key) + 1, numerals);
    return `${lastName}${etAl} [${num}]`;
  }
  if (style === 'vancouver') {
    const num = formatNumber(citedOrder.indexOf(entry.key) + 1, numerals);
    return `${lastName}${etAl} (${num})`;
  }
  const year = formatNumber(entry.year, isLatinBibEntry(entry) ? 'latin' : numerals);
  return `${lastName}${etAl} (${year})`;
}

export function formatBibliographyEntry(
  entry: BibEntry,
  style: CitationStyle,
  index: number,
  numerals: NumeralSystem
): string {
  const latin = isLatinBibEntry(entry);
  const effectiveNumerals: NumeralSystem = latin ? 'latin' : numerals;

  const year = formatNumber(entry.year, effectiveNumerals);
  const pages = entry.pages ? formatNumber(entry.pages, effectiveNumerals) : '';
  const vol = entry.volume ? formatNumber(entry.volume, effectiveNumerals) : '';

  if (style === 'ieee') {
    const num = formatNumber(index + 1, effectiveNumerals);
    const venue = entry.journal ? `, ${entry.journal}` : entry.publisher ? `, ${entry.publisher}` : '';
    const pg = pages ? `, pp. ${pages}` : '';
    return `[${num}] ${entry.author}, "${entry.title}"${venue}${vol ? `, vol. ${vol}` : ''}${pg}, ${year}.`;
  }

  if (style === 'vancouver') {
    const num = formatNumber(index + 1, effectiveNumerals);
    const venue = entry.journal || entry.publisher || '';
    const details = [year, vol ? `;${vol}` : '', pages ? `:${pages}` : ''].join('');
    return `${num}. ${entry.author}. ${entry.title}. ${venue ? `${venue}. ` : ''}${details}.`;
  }

  if (!latin && (style === 'persian-academic' || style === 'persian-book')) {
    const venue = entry.journal
      ? ` ${entry.journal}`
      : entry.publisher
        ? ` ${entry.publisher}`
        : '';
    const volStr = vol ? `، دوره ${vol}` : '';
    const pgStr = pages ? `، صص ${pages}` : '';
    return `${entry.author} (${year}). ${entry.title}.${venue}${volStr}${pgStr}.`;
  }

  const venue = entry.journal
    ? ` ${entry.journal}`
    : entry.publisher
      ? ` ${entry.publisher}`
      : '';
  const volStr = vol ? `, ${vol}` : '';
  const pgStr = pages ? `, pp. ${pages}` : '';
  const doiStr = entry.doi ? ` https://doi.org/${entry.doi}` : '';
  return `${entry.author} (${year}). ${entry.title}.${venue}${volStr}${pgStr}.${doiStr}`;
}

export interface CitationProcessResult {
  processedMarkdown: string;
  citedEntries: BibEntry[];
  missingKeys: string[];
}

/**
 * Replaces parenthetical `[@key]` and narrative `@key` citations cleanly.
 * Protects fenced code blocks & inline code, and uses a single-pass tokenizer
 * so Vancouver/IEEE numeric replacements never collide with narrative `@key` matches.
 */
export function processCitationsInMarkdown(
  markdown: string,
  referencesSource: string,
  style: CitationStyle,
  numerals: NumeralSystem
): CitationProcessResult {
  const entries = parseReferencesSource(referencesSource);
  const entryMap = new Map(entries.map((e) => [e.key, e]));
  const citedOrder: string[] = [];
  const missingSet = new Set<string>();

  // Protect code fences and inline code from citation replacement
  const codePlaceholders: string[] = [];
  let working = markdown.replace(/```[\s\S]*?```|`[^`\n]+`/g, (match) => {
    const idx = codePlaceholders.push(match) - 1;
    return `\uE000CODE_${idx}\uE001`;
  });

  // 1. Parenthetical citations: [@key1; @key2, p. 42]
  const citationGroupRegex =
    /\[(@[a-zA-Z0-9_:-]+(?:\s*,\s*[^;\]]+)?(?:\s*;\s*@[a-zA-Z0-9_:-]+(?:\s*,\s*[^;\]]+)?)*)\]/g;

  working = working.replace(citationGroupRegex, (_full, inner: string) => {
    const items = inner.split(';').map((part) => {
      const cleaned = part.trim();
      const commaIdx = cleaned.indexOf(',');
      const rawKey = (commaIdx === -1 ? cleaned : cleaned.slice(0, commaIdx))
        .replace(/^@/, '')
        .trim();
      const locator = commaIdx === -1 ? undefined : cleaned.slice(commaIdx + 1).trim();

      if (entryMap.has(rawKey)) {
        if (!citedOrder.includes(rawKey)) {
          citedOrder.push(rawKey);
        }
      } else {
        missingSet.add(rawKey);
      }
      return { key: rawKey, locator };
    });

    return formatInlineCitation(items, entryMap, style, numerals, citedOrder);
  });

  // 2. Narrative citations: `@key` preceded by start-of-line, whitespace, or opening punctuation
  //    (strictly ignores emails like a@b.com and unknown @handles)
  if (entryMap.size > 0) {
    working = working.replace(
      /(^|[\s(«])@([a-zA-Z0-9_:-]+)(?![a-zA-Z0-9_:@.-])/gm,
      (full, prefix: string, rawKey: string) => {
        const entry = entryMap.get(rawKey);
        if (!entry) return full;
        if (!citedOrder.includes(rawKey)) {
          citedOrder.push(rawKey);
        }
        return `${prefix}${formatNarrativeCitation(entry, style, numerals, citedOrder)}`;
      }
    );
  }

  // Restore code blocks
  const processedMarkdown = working.replace(
    /\uE000CODE_(\d+)\uE001/g,
    (_m, idx: string) => codePlaceholders[Number(idx)] ?? ''
  );

  let citedEntries = citedOrder
    .map((k) => entryMap.get(k))
    .filter((e): e is BibEntry => Boolean(e));

  if (style !== 'ieee' && style !== 'vancouver') {
    citedEntries = [...citedEntries].sort((a, b) => a.author.localeCompare(b.author));
  }

  return {
    processedMarkdown,
    citedEntries,
    missingKeys: Array.from(missingSet),
  };
}
