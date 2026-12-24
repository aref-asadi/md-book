import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { compileProjectToDocx } from '../docxCompiler';
import { getPresetById } from '../../presets';
import type { BookProject } from '../../types/book';

describe('DOCX compiler OpenXML output', () => {
  it('generates Alborz Dey 1402 compliant OpenXML with strict RTL TableofFigures, 1-3 TOC, black headings, uniform SEQ caption sizing, and Declaration->Abstract->Title order', async () => {
    const thesisPreset = getPresetById('academic-alborz-thesis');
    const project: BookProject = {
      id: 'test-thesis',
      name: 'پایان‌نامه آزمایشی',
      updatedAt: '2026-12-23T00:00:00Z',
      activePresetId: thesisPreset.id,
      style: structuredClone(thesisPreset.config),
      cover: {
        enabled: true,
        title: 'بررسی اثر هم‌افزایی آنتی‌بیوتیکی',
        author: 'عارف اسدی',
        year: 'دی ۱۴۰۲',
      },
      bibtex: '',
      markdown: [
        '---',
        'preset: academic-alborz-thesis',
        'title: بررسی اثر هم‌افزایی آنتی‌بیوتیکی',
        'author: عارف اسدی',
        'university: دانشگاه علوم پزشکی البرز',
        'bismillah: true',
        'declaration: default',
        'en_declaration: default',
        'en_title: Synergistic Antibiotic Study',
        'en_consultant: Dr. Karimi',
        'toc: true',
        'lot: always',
        'lof: always',
        'loc: auto',
        '---',
        '',
        ':::english-abstract',
        'This study evaluates synergistic effects.',
        'Keywords: Antibiotic, Synergy',
        ':::',
        '',
        '# فصل اول',
        '',
        'کلیات و بیان مسئله',
        '',
        '## مقدمه',
        '',
        'این متن شامل اصطلاح لاتین (*Berberis* *vulgaris*) و ارجاع به [@tbl:res] و پانوشت[^1] است.',
        '',
        'July 2026',
        '',
        '$FICI = FIC_{A} + FIC_{B}$',
        '',
        '$$FIC_{A} = \\frac{MIC_{A} in combination}{MIC_{A} alone}$$',
        '',
        '$$Rf = \\frac{مسافت طی شده توسط لکه}{مسافت طی شده توسط جبهه حلال}$$',
        '',
        'جدول: نتایج آزمایشگاهی {#tbl:res ltr compact}',
        '| Sample | Result |',
        '|---|---|',
        '| A1 | Positive |',
        'پانویس جدول: نتایج بر اساس آزمون استاندارد است.',
        '',
        '[^1]: پاراگراف اول پانوشت آزمایشی.',
        '',
        '    پاراگراف دوم پانوشت آزمایشی.',
      ].join('\n'),
    };

    const blob = await compileProjectToDocx(project, [], { includeToc: true });
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());

    const docXml = await zip.file('word/document.xml')?.async('string');
    const stylesXml = await zip.file('word/styles.xml')?.async('string');
    const settingsXml = await zip.file('word/settings.xml')?.async('string');
    const footnotesXml = await zip.file('word/footnotes.xml')?.async('string');

    expect(docXml).toBeTruthy();
    expect(docXml).toContain('TOC \\o "1-3"');
    expect(docXml).toContain('فهرست جداول');
    expect(docXml).toContain('فهرست شکل‌ها');
    expect(docXml).toContain('فصل اول');
    expect(docXml).toContain('کلیات و بیان مسئله');
    expect(docXml).toContain('مقدمه');
    expect(docXml).toContain('SEQ جدول');
    expect(docXml).toContain('۱-\u200F');
    expect(docXml).toContain('جدول ۱-۱');
    expect(docXml).toContain('نتایج آزمایشگاهی');
    expect(docXml).toContain('نتایج بر اساس آزمون استاندارد است');
    expect(docXml).toMatch(/<w:fldSimple[^>]*w:instr="SEQ جدول[^"]*"[^>]*><w:r><w:rPr>[\s\S]*?<w:sz w:val="24"\/>/);
    expect(docXml).toContain('<w:color w:val="000000"/>');
    expect(docXml).toContain('<w:pStyle w:val="TableofFigures"/>');
    expect(docXml).toContain('TOC \\h \\z \\c &quot;جدول&quot;');
    expect(docXml).toContain('TOC \\h \\z \\c &quot;شکل&quot;');
    expect(docXml).toContain('w:fldCharType="begin" w:dirty="true"');
    expect(docXml).toContain('<w:bidi w:val="0"/><w:ind w:left="0" w:right="0" w:firstLine="0"/><w:jc w:val="left"/>');
    expect(docXml).toContain('<m:f>');
    expect(docXml).not.toContain('MDBOOKMATH');
    expect(docXml).toContain('July 2026');
    expect(docXml).not.toContain('۲۰۲۶ July');
    expect(docXml).toContain('<m:rPr><m:nor/></m:rPr><w:rPr><w:rtl/></w:rPr>');
    expect(stylesXml).toContain('w:styleId="TOC1"');
    expect(stylesXml).toContain('w:styleId="TableofFigures"');
    expect(stylesXml).toContain('w:styleId="Caption"');
    expect(stylesXml).toContain('<w:bidi/>');
    expect(stylesXml).toContain('<w:jc w:val="right"/>');
    expect(stylesXml).toContain('w:leader="dot"');
    expect(docXml).not.toContain('فهرست نمودارها');
    expect(docXml!.indexOf('Declaration')).toBeGreaterThan(-1);
    expect(docXml!.indexOf('Abstract:')).toBeGreaterThan(docXml!.indexOf('Declaration'));
    expect(docXml).toContain('Consultant(s):');
    expect(docXml).not.toContain('\u2066');
    expect(docXml).not.toContain('\u2069');
    expect(settingsXml).toContain('<w:mirrorMargins/>');
    expect(footnotesXml).toContain('پاراگراف اول پانوشت آزمایشی');
    expect(footnotesXml).toContain('پاراگراف دوم پانوشت آزمایشی');
  });

  it('compiles PubLab editorial books with right-aligned H3 excluded from TOC (1-2), zero heading indent, editorial blockquotes & captions, intact apostrophes/emails/AT&T, and no empty table captions', async () => {
    const publabPreset = getPresetById('book-startuplab-editorial');
    const project: BookProject = {
      id: 'test-publab',
      name: 'پارادوکس رفاه',
      updatedAt: '2026-12-24T00:00:00Z',
      activePresetId: publabPreset.id,
      style: structuredClone(publabPreset.config),
      cover: {
        enabled: true,
        title: 'پارادوکس رفاه',
        author: 'کلیتون کریستنسن',
        year: '۱۴۰۵',
      },
      bibtex: '',
      markdown: [
        '---',
        'preset: book-startuplab-editorial',
        'title: پارادوکس رفاه',
        'toc: true',
        '---',
        '',
        ':::colophon',
        'تهیه، ویراست و صفحه‌آرایی: عارف اسدی (aref@startuplab.site)',
        'کانال تلگرام: @startuplabinternational',
        ':::',
        '',
        ':::part بخش اول',
        '# قدرت نوآوری‌های بازارآفرین',
        ':::',
        '',
        '## فصل اول',
        '',
        'مقدمه‌ای بر پارادوکس رفاه',
        '',
        '### درک پارادوکس رفاه',
        '',
        '> صفحه‌آرایی خوب دیده نمی‌شود؛ تنها خواندن را لذت‌بخش‌تر می‌کند.',
        '',
        "برای مثال شرکت AT&T و کتاب The White Man's Burden و Why Economics Can't Explain the Modern World.",
        '',
        'جدول: مقایسه درآمد سرانه',
        '| کشور | درآمد |',
        '|---|---|',
        '| بوروندی | ۳۱۵ دلار |',
        '',
        '| ستون ۱ | ستون ۲ |',
        '|---|---|',
        '| الف | ب |',
      ].join('\n'),
    };

    const blob = await compileProjectToDocx(project, [], { includeToc: true });
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const docXml = await zip.file('word/document.xml')?.async('string');

    expect(docXml).toBeTruthy();
    // Book TOC uses 1-2 only so H3 subheadings do NOT appear in TOC
    expect(docXml).toContain('TOC \\o "1-2"');
    // PubLab H3 subheading is right-aligned and has zero first-line indent
    expect(publabPreset.config.headings.h3.alignment).toBe('right');
    expect(docXml).toContain('w:firstLine="0"');
    // :::part strips raw `#` and uses Heading1 so it enters TOC
    expect(docXml).not.toContain('# قدرت نوآوری');
    expect(docXml).toContain('قدرت نوآوری‌های بازارآفرین');
    expect(docXml).toContain('<w:pStyle w:val="Heading1"/>');
    // Combined chapter + subtitle in one Heading2 paragraph
    expect(docXml).toContain('فصل اول');
    expect(docXml).toContain('مقدمه‌ای بر پارادوکس رفاه');
    // Editorial blockquote gets soft shading (F8FAFC) and accent bar (0F4761)
    expect(docXml).toContain('w:fill="F8FAFC"');
    expect(docXml).toContain('w:color="0F4761"');
    // Editorial caption: bold 0F4761 label + regular 334155 description text
    expect(docXml).toContain('<w:color w:val="0F4761"/>');
    expect(docXml).toContain('<w:color w:val="334155"/>');
    // Emails, @handles, AT&T, and apostrophes kept intact in single LTR runs
    expect(docXml).toContain('>aref@startuplab.site<');
    expect(docXml).toContain('>@startuplabinternational<');
    expect(docXml).toContain('>AT&amp;T<');
    expect(docXml).toContain(">The White Man's Burden<");
    expect(docXml).toContain(">Why Economics Can't Explain the Modern World<");
    // Only the titled table gets a SEQ caption (1 occurrence, not 2)
    const seqMatches = docXml!.match(/SEQ جدول/g) ?? [];
    expect(seqMatches.length).toBe(1);
  });
});
