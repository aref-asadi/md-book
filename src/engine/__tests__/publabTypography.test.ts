import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { compileProjectToDocx } from '../docxCompiler';
import { normalizePersianZwnj } from '../orthography';
import { getPresetById } from '../../presets';
import type { BookProject } from '../../types/book';

describe('PubLab preset v27-v28 typography, smart STYLEREF, BiDi & ZWNJ', () => {
  it('enables mirror margins, even/odd mirrored outer headers (STYLEREF H1) & footers, Persian alpha front-matter, chapter-prefixed captions, smaller Latin runs, and clean BiDi parentheses/footnotes', async () => {
    const publab = getPresetById('book-startuplab-editorial');
    expect(publab.config.page.mirrorMargins).toBe(true);
    expect(publab.config.editorial.evenAndOddHeaders).toBe(true);
    expect(publab.config.editorial.chapterPrefixedCaptions).toBe(true);
    expect(publab.config.headerFooter.showRunningHeader).toBe(true);
    expect(publab.config.headerFooter.evenHeaderText).toBe('chapterTitle');
    expect(publab.config.headerFooter.oddHeaderText).toBe('chapterTitle');
    expect(publab.config.headerFooter.pageNumberPosition).toBe('footerOuter');
    expect(publab.config.headerFooter.frontMatterNumberFormat).toBe('persianAlpha');

    const project: BookProject = {
      id: 'test-publab-v28',
      name: 'کتاب آزمایشی پاب‌لب',
      updatedAt: '2026-12-25T00:00:00Z',
      activePresetId: publab.id,
      style: structuredClone(publab.config),
      cover: {
        enabled: true,
        title: 'کتاب آزمایشی پاب‌لب',
        author: 'نویسنده نمونه',
        year: '۱۴۰۵',
      },
      bibtex: '',
      markdown: [
        '---',
        'preset: book-startuplab-editorial',
        'title: کتاب آزمایشی پاب‌لب',
        'toc: true',
        '---',
        '',
        '# فصل اول: مقدمه‌ای بر آزادی',
        '',
        'این متن فارسی (Old Order) و رژیم کهن (ancien régime) است که می شود و نمیتواند را اصلاح میکند[^1].',
        '',
        'جدول: مقایسه دیدگاه‌ها',
        '| مکتب | محور |',
        '|---|---|',
        '| کلاسیک | آزادی فردی |',
        '',
        '[^1]: بنگرید به Gertrude Himmelfarb, Lord Acton (Chicago: University of Chicago Press, 1962), pp. 204-05.',
      ].join('\n'),
    };

    const blob = await compileProjectToDocx(project, [], { includeToc: true });
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const settingsXml = (await zip.file('word/settings.xml')?.async('string')) ?? '';
    const docXml = (await zip.file('word/document.xml')?.async('string')) ?? '';
    const footnotesXml = (await zip.file('word/footnotes.xml')?.async('string')) ?? '';
    const relsXml = (await zip.file('word/_rels/document.xml.rels')?.async('string')) ?? '';

    // 1. Mirror margins + evenAndOddHeaders + updateFields in settings.xml
    expect(settingsXml).toContain('<w:mirrorMargins/>');
    expect(settingsXml).toContain('<w:evenAndOddHeaders/>');
    expect(settingsXml).toContain('<w:updateFields w:val="true"/>');

    // 2. Front-matter uses Persian alpha (arabicAbjad)
    expect(docXml).toContain('w:fmt="arabicAbjad"');

    // 3. Chapter-prefixed table caption (`جدول ۱-۱`) with `\s 1` SEQ reset & editorial color
    expect(docXml).toContain('SEQ جدول \\* ARABIC \\s 1');
    expect(docXml).toContain('۱-\u200F');
    expect(docXml).toContain('<w:color w:val="0F4761"/>');

    // 4. Parenthesized English & accented Latin stay intact inside LTR runs at 9.5pt (19 half-pt)
    expect(docXml).toMatch(
      /<w:rPr>[\s\S]*?w:ascii="Aptos"[\s\S]*?<w:sz w:val="19"\/>[\s\S]*?<\/w:rPr><w:t[^>]*>\(Old Order\)<\/w:t>/
    );
    expect(docXml).toContain('(ancien régime)');

    // 5. ZWNJ normalization on Persian verbs
    expect(docXml).toContain('می\u200Cشود');
    expect(docXml).toContain('نمی\u200Cتواند');
    expect(docXml).toContain('می\u200Cکند');

    // 6. English citation in footnote merged into one unbroken LTR run with Latin year 1962
    expect(footnotesXml).toContain(
      'Gertrude Himmelfarb, Lord Acton (Chicago: University of Chicago Press, 1962), pp. 204-05.'
    );
    expect(footnotesXml).not.toContain('۱۹۶۲');

    // 7. Headers contain STYLEREF "Heading 1" styled in B Mitra with mirrored outer alignment
    const headerFiles = Object.keys(zip.files).filter((k) => /^word\/header.*\.xml$/i.test(k));
    expect(headerFiles.length).toBeGreaterThanOrEqual(2);
    const headerXmls = await Promise.all(headerFiles.map((k) => zip.file(k)!.async('string')));
    const combinedHeaders = headerXmls.join('\n');
    expect(combinedHeaders).toContain('STYLEREF &quot;Heading 1&quot;');
    expect(combinedHeaders).toContain('w:cs="B Mitra"');
    expect(combinedHeaders).toContain('<w:jc w:val="end"/>');
    expect(combinedHeaders).toContain('<w:jc w:val="start"/>');

    // 8. Footers have mirrored outer alignment
    const footerFiles = Object.keys(zip.files).filter((k) => /^word\/footer.*\.xml$/i.test(k));
    expect(footerFiles.length).toBeGreaterThanOrEqual(2);
    const footerXmls = await Promise.all(footerFiles.map((k) => zip.file(k)!.async('string')));
    const combinedFooters = footerXmls.join('\n');
    expect(combinedFooters).toContain('<w:jc w:val="end"/>');
    expect(combinedFooters).toContain('<w:jc w:val="start"/>');
    expect(relsXml).toContain('footer_even_auto_');
  });

  it('falls back STYLEREF to Heading 2 automatically when a book only has H2 chapters (zero Word header errors)', async () => {
    const publab = getPresetById('book-startuplab-editorial');
    const project: BookProject = {
      id: 'test-publab-h2-only',
      name: 'جستار تک‌فصلی',
      updatedAt: '2026-12-25T00:00:00Z',
      activePresetId: publab.id,
      style: structuredClone(publab.config),
      cover: { enabled: false, title: 'جستار تک‌فصلی', author: '', year: '۱۴۰۵' },
      bibtex: '',
      markdown: '## چپ، راست و چشم‌انداز آزادی\n\nمتن نمونه فصل اول.',
    };

    const blob = await compileProjectToDocx(project, [], { includeToc: false });
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const headerFiles = Object.keys(zip.files).filter((k) => /^word\/header.*\.xml$/i.test(k));
    const headerXmls = await Promise.all(headerFiles.map((k) => zip.file(k)!.async('string')));
    const combinedHeaders = headerXmls.join('\n');
    expect(combinedHeaders).toContain('STYLEREF &quot;Heading 2&quot;');
    expect(combinedHeaders).not.toContain('STYLEREF &quot;Heading 1&quot;');
  });

  it('normalizes Persian ZWNJ safely without breaking unrelated words', () => {
    expect(normalizePersianZwnj('او می شود و نمیتواند و میکند.')).toBe(
      'او می\u200Cشود و نمی\u200Cتواند و می\u200Cکند.'
    );
  });
});
