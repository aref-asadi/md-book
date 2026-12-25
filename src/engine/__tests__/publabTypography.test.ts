import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { compileProjectToDocx } from '../docxCompiler';
import { getPresetById } from '../../presets';
import type { BookProject } from '../../types/book';

describe('PubLab preset v27 typography & mirrored book layout', () => {
  it('enables mirror margins, even/odd mirrored outer headers (STYLEREF H1) & footers, Persian alpha front-matter, chapter-prefixed captions, and smaller Latin runs', async () => {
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
      id: 'test-publab-v27',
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
        'این متن فارسی با فونت B Mitra و عبارت انگلیسی Classical Liberalism در کنار آن است.',
        '',
        'جدول: مقایسه دیدگاه‌ها',
        '| مکتب | محور |',
        '|---|---|',
        '| کلاسیک | آزادی فردی |',
      ].join('\n'),
    };

    const blob = await compileProjectToDocx(project, [], { includeToc: true });
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const settingsXml = (await zip.file('word/settings.xml')?.async('string')) ?? '';
    const docXml = (await zip.file('word/document.xml')?.async('string')) ?? '';
    const relsXml = (await zip.file('word/_rels/document.xml.rels')?.async('string')) ?? '';

    // 1. Mirror margins + evenAndOddHeaders in settings.xml
    expect(settingsXml).toContain('<w:mirrorMargins/>');
    expect(settingsXml).toContain('<w:evenAndOddHeaders/>');

    // 2. Front-matter uses Persian alpha (arabicAbjad) and has both default + even footers
    expect(docXml).toContain('w:fmt="arabicAbjad"');

    // 3. Chapter-prefixed table caption (`جدول ۱-۱`) with `\s 1` SEQ reset & editorial color
    expect(docXml).toContain('SEQ جدول \\* ARABIC \\s 1');
    expect(docXml).toContain('۱-\u200F');
    expect(docXml).toContain('<w:color w:val="0F4761"/>');

    // 4. Embedded Latin run (`Aptos`) scaled down to 9.5pt (19 half-points) vs 11pt (22) Persian
    expect(docXml).toMatch(
      /<w:rPr>[\s\S]*?w:ascii="Aptos"[\s\S]*?<w:sz w:val="19"\/>[\s\S]*?<\/w:rPr><w:t[^>]*>Classical Liberalism/
    );

    // 5. Headers contain STYLEREF "Heading 1" styled in B Mitra with mirrored outer alignment
    const headerFiles = Object.keys(zip.files).filter((k) => /^word\/header.*\.xml$/i.test(k));
    expect(headerFiles.length).toBeGreaterThanOrEqual(2);
    const headerXmls = await Promise.all(headerFiles.map((k) => zip.file(k)!.async('string')));
    const combinedHeaders = headerXmls.join('\n');
    expect(combinedHeaders).toContain('STYLEREF &quot;Heading 1&quot;');
    expect(combinedHeaders).toContain('w:cs="B Mitra"');
    expect(combinedHeaders).toContain('<w:jc w:val="end"/>');
    expect(combinedHeaders).toContain('<w:jc w:val="start"/>');

    // 6. Footers have mirrored outer alignment (end for odd/default, start for even)
    const footerFiles = Object.keys(zip.files).filter((k) => /^word\/footer.*\.xml$/i.test(k));
    expect(footerFiles.length).toBeGreaterThanOrEqual(2);
    const footerXmls = await Promise.all(footerFiles.map((k) => zip.file(k)!.async('string')));
    const combinedFooters = footerXmls.join('\n');
    expect(combinedFooters).toContain('<w:jc w:val="end"/>');
    expect(combinedFooters).toContain('<w:jc w:val="start"/>');
    expect(relsXml).toContain('footer_even_auto_');
  });
});
