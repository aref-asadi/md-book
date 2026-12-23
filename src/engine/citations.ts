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
 * Converts a CSL-JSON array string into BibTeX format so users can import
 * `.json` reference libraries exported from Zotero, Mendeley, or JabRef.
 */
export function cslJsonToBibTeX(jsonText: string): string {
  const parsed = JSON.parse(jsonText);
  const items: Array<Record<string, unknown>> = Array.isArray(parsed) ? parsed : [parsed];

  return items
    .map((item, idx) => {
      const key = String(item.id || `ref${idx + 1}`).replace(/[^a-zA-Z0-9_:-]/g, '_');
      const rawType = String(item.type || 'book');
      const bibType = rawType.includes('article') ? 'article' : 'book';

      let authorStr = 'Unknown Author';
      if (Array.isArray(item.author) && item.author.length > 0) {
        authorStr = item.author
          .map((a: Record<string, string>) => {
            if (a.literal) return a.literal;
            return [a.family, a.given].filter(Boolean).join(', ');
          })
          .join(' and ');
      }

      const issued = item.issued as { 'date-parts'?: Array<Array<number | string>> } | undefined;
      const year = issued?.['date-parts']?.[0]?.[0] ?? item.year ?? 'n.d.';
      const title = String(item.title || 'Untitled');
      const container = item['container-title'] ? String(item['container-title']) : '';
      const publisher = item.publisher ? String(item.publisher) : '';
      const volume = item.volume ? String(item.volume) : '';
      const pages = item.page ? String(item.page) : '';
      const doi = item.DOI ? String(item.DOI) : '';

      const lines = [
        `@${bibType}{${key},`,
        `  author = {${authorStr}},`,
        `  title = {${title}},`,
        container ? `  journal = {${container}},` : '',
        publisher ? `  publisher = {${publisher}},` : '',
        volume ? `  volume = {${volume}},` : '',
        pages ? `  pages = {${pages}},` : '',
        doi ? `  doi = {${doi}},` : '',
        `  year = {${year}}`,
        `}`,
      ].filter(Boolean);

      return lines.join('\n');
    })
    .join('\n\n');
}

/**
 * Lightweight, zero-dependency BibTeX parser for browser use.
 */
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
  if (firstAuthor.includes(',')) {
    return firstAuthor.split(',')[0].trim();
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
        return locator ? `(${num}, ${locator})` : `(${num})`;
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
  key: string,
  entryMap: Map<string, BibEntry>,
  style: CitationStyle,
  numerals: NumeralSystem,
  citedOrder: string[]
): string {
  const entry = entryMap.get(key);
  if (!entry) return `@${key}`;

  const lastName = getPrimaryAuthorLastName(entry.author);
  const etAl = hasMultipleAuthors(entry.author)
    ? style.startsWith('persian')
      ? ' و همکاران'
      : ' et al.'
    : '';

  if (style === 'ieee' || style === 'vancouver') {
    const idx = citedOrder.indexOf(key) + 1;
    const num = formatNumber(idx, numerals);
    return style === 'vancouver' ? `${lastName}${etAl} (${num})` : `${lastName}${etAl} [${num}]`;
  }

  const year = formatNumber(entry.year, numerals);
  return `${lastName}${etAl} (${year})`;
}

export function formatBibliographyEntry(
  entry: BibEntry,
  style: CitationStyle,
  index: number,
  numerals: NumeralSystem
): string {
  const year = formatNumber(entry.year, numerals);
  const pages = entry.pages ? formatNumber(entry.pages, numerals) : '';
  const vol = entry.volume ? formatNumber(entry.volume, numerals) : '';

  if (style === 'ieee') {
    const num = formatNumber(index + 1, numerals);
    const venue = entry.journal ? `, ${entry.journal}` : entry.publisher ? `, ${entry.publisher}` : '';
    const pg = pages ? `, pp. ${pages}` : '';
    return `[${num}] ${entry.author}, "${entry.title}"${venue}${vol ? `, vol. ${vol}` : ''}${pg}, ${year}.`;
  }

  if (style === 'vancouver') {
    const num = formatNumber(index + 1, numerals);
    const venue = entry.journal || entry.publisher || '';
    const details = [year, vol ? `;${vol}` : '', pages ? `:${pages}` : ''].join('');
    return `${num}. ${entry.author}. ${entry.title}. ${venue ? `${venue}. ` : ''}${details}.`;
  }

  if (style === 'persian-academic' || style === 'persian-book') {
    const venue = entry.journal
      ? ` ${entry.journal}`
      : entry.publisher
        ? ` ${entry.publisher}`
        : '';
    const volStr = vol ? `، دوره ${vol}` : '';
    const pgStr = pages ? `، صص ${pages}` : '';
    return `${entry.author} (${year}). ${entry.title}.${venue}${volStr}${pgStr}.`;
  }

  // APA / Chicago default
  const venue = entry.journal
    ? ` ${entry.journal}`
    : entry.publisher
      ? ` ${entry.publisher}`
      : '';
  const volStr = vol ? `, ${vol}` : '';
  const pgStr = pages ? `, ${pages}` : '';
  const doiStr = entry.doi ? ` https://doi.org/${entry.doi}` : '';
  return `${entry.author} (${year}). ${entry.title}.${venue}${volStr}${pgStr}.${doiStr}`;
}

export interface CitationProcessResult {
  processedMarkdown: string;
  citedEntries: BibEntry[];
  missingKeys: string[];
}

/**
 * Replaces both parenthetical citations `[@key]` / `[@k1, p. 12; @k2]`
 * and narrative citations `@key` (when matching a known BibTeX key) in Markdown.
 */
export function processCitationsInMarkdown(
  markdown: string,
  bibtex: string,
  style: CitationStyle,
  numerals: NumeralSystem
): CitationProcessResult {
  const entries = parseBibTeX(bibtex);
  const entryMap = new Map(entries.map((e) => [e.key, e]));
  const citedOrder: string[] = [];
  const missingSet = new Set<string>();

  // 1. Parenthetical citations: [@key1; @key2, p. 42]
  const citationGroupRegex =
    /\[(@[a-zA-Z0-9_:-]+(?:\s*,\s*[^;\]]+)?(?:\s*;\s*@[a-zA-Z0-9_:-]+(?:\s*,\s*[^;\]]+)?)*)\]/g;

  let processedMarkdown = markdown.replace(citationGroupRegex, (_full, inner: string) => {
    const items = inner.split(';').map((part) => {
      const cleaned = part.trim();
      const commaIdx = cleaned.indexOf(',');
      const rawKey = (commaIdx === -1 ? cleaned : cleaned.slice(0, commaIdx)).replace(/^@/, '').trim();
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

  // 2. Narrative citations: `@key` preceded by start-of-line or whitespace (ignores emails like a@b.com)
  if (entryMap.size > 0) {
    processedMarkdown = processedMarkdown.replace(
      /(^|[\s(«])@([a-zA-Z0-9_:-]+)/gm,
      (full, prefix: string, rawKey: string) => {
        if (!entryMap.has(rawKey)) return full;
        if (!citedOrder.includes(rawKey)) {
          citedOrder.push(rawKey);
        }
        return `${prefix}${formatNarrativeCitation(rawKey, entryMap, style, numerals, citedOrder)}`;
      }
    );
  }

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
