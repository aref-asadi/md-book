import { describe, expect, it } from 'vitest';
import {
  cslJsonToBibTeX,
  formatBibliographyEntry,
  isLatinBibEntry,
  parseBibTeX,
  processCitationsInMarkdown,
} from '../citations';

const SAMPLE_BIB = `
@book{rezai1402,
  author = {رضایی، علی},
  title = {مبانی صفحه‌آرایی کتاب},
  publisher = {نشر دانشگاهی},
  year = {1402}
}

@article{smith2024,
  author = {Smith, John and Doe, Jane},
  title = {Antimicrobial Synergy Analysis},
  journal = {Journal of Clinical Microbiology},
  volume = {18},
  pages = {120-134},
  year = {2024}
}
`;

describe('citations engine', () => {
  it('parses BibTeX entries and detects Latin vs Persian entries', () => {
    const entries = parseBibTeX(SAMPLE_BIB);
    expect(entries).toHaveLength(2);
    expect(isLatinBibEntry(entries[0])).toBe(false);
    expect(isLatinBibEntry(entries[1])).toBe(true);
  });

  it('handles Persian comma (،) in author last-name extraction and narrative citations', () => {
    const md = 'مطابق پژوهش [@rezai1402] و نیز بررسی @smith2024 این نتیجه تأیید شد.';
    const res = processCitationsInMarkdown(md, SAMPLE_BIB, 'persian-academic', 'persian');
    expect(res.missingKeys).toHaveLength(0);
    expect(res.citedEntries).toHaveLength(2);
    expect(res.processedMarkdown).toContain('(رضایی، ۱۴۰۲)');
    expect(res.processedMarkdown).toContain('Smith');
  });

  it('formats Vancouver citations and keeps Latin bibliography numerals Latin', () => {
    const md = 'نتایج بالینی [@smith2024] با مطالعه قبلی [@rezai1402] همسو است.';
    const res = processCitationsInMarkdown(md, SAMPLE_BIB, 'vancouver', 'persian');
    expect(res.processedMarkdown).toContain('(۱)');
    expect(res.processedMarkdown).toContain('(۲)');

    const smithEntry = res.citedEntries.find((e) => e.key === 'smith2024')!;
    const formatted = formatBibliographyEntry(smithEntry, 'vancouver', 0, 'persian');
    expect(formatted).toContain('1. Smith, John and Doe, Jane.');
    expect(formatted).toContain('2024;18:120-134.');
  });

  it('reports missing citation keys accurately', () => {
    const res = processCitationsInMarkdown('منبع ناموجود [@unknown2099]', SAMPLE_BIB, 'apa', 'latin');
    expect(res.missingKeys).toEqual(['unknown2099']);
  });

  it('converts CSL-JSON array to BibTeX', () => {
    const csl = JSON.stringify([
      {
        id: 'knuth1984',
        type: 'book',
        title: 'The TeXbook',
        author: [{ family: 'Knuth', given: 'Donald' }],
        issued: { 'date-parts': [[1984]] },
        publisher: 'Addison-Wesley',
      },
    ]);
    const bib = cslJsonToBibTeX(csl);
    const parsed = parseBibTeX(bib);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].key).toBe('knuth1984');
    expect(parsed[0].year).toBe('1984');
  });
});
