import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { compileProjectToDocx } from '../docxCompiler';
import { getPresetById } from '../../presets';
import type { BookProject } from '../../types/book';

describe('DOCX compiler OpenXML output', () => {
  it('generates Alborz Dey 1402 compliant OpenXML without eating Chapter 1 or LOF when upgrading self-closing TOC \\c fields', async () => {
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
    // Critical regression check: Chapter 1, Intro, LOT, and LOF must ALL survive self-closing TOC \c upgrade!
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
    // SEQ field inner run gets uniform 12pt (24 half-pt) bold black RTL styling
    expect(docXml).toMatch(/<w:fldSimple[^>]*w:instr="SEQ جدول[^"]*"[^>]*><w:r><w:rPr>[\s\S]*?<w:sz w:val="24"\/>/);
    // All headings explicitly black (#000000)
    expect(docXml).toContain('<w:color w:val="000000"/>');
    // LOT & LOF use TableofFigures style + upgraded complex fldChar TOC fields
    expect(docXml).toContain('<w:pStyle w:val="TableofFigures"/>');
    expect(docXml).toContain('TOC \\h \\z \\c &quot;جدول&quot;');
    expect(docXml).toContain('TOC \\h \\z \\c &quot;شکل&quot;');
    expect(docXml).toContain('w:fldCharType="begin" w:dirty="true"');
    // Standalone math paragraphs explicitly set <w:bidi w:val="0"/> and left alignment
    expect(docXml).toContain('<w:bidi w:val="0"/><w:ind w:left="0" w:right="0" w:firstLine="0"/><w:jc w:val="left"/>');
    // Protected underscore math rendered as OMML <m:f>
    expect(docXml).toContain('<m:f>');
    expect(docXml).not.toContain('MDBOOKMATH');
    // Short English line stays LTR with Latin digits
    expect(docXml).toContain('July 2026');
    expect(docXml).not.toContain('۲۰۲۶ July');
    // Persian OMML fraction gets <m:nor/> and <w:rtl/>
    expect(docXml).toContain('<m:rPr><m:nor/></m:rPr><w:rPr><w:rtl/></w:rPr>');
    // RTL TOC, TableofFigures, and Caption styles injected/upserted into styles.xml
    expect(stylesXml).toContain('w:styleId="TOC1"');
    expect(stylesXml).toContain('w:styleId="TableofFigures"');
    expect(stylesXml).toContain('w:styleId="Caption"');
    expect(stylesXml).toContain('<w:bidi w:val="1"/>');
    expect(stylesXml).toContain('w:leader="dot"');
    // Auto LOC omitted when 0 charts exist
    expect(docXml).not.toContain('فهرست نمودارها');
    // English back-matter order: Declaration before Abstract, Consultant(s) used
    expect(docXml!.indexOf('Declaration')).toBeGreaterThan(-1);
    expect(docXml!.indexOf('Abstract:')).toBeGreaterThan(docXml!.indexOf('Declaration'));
    expect(docXml).toContain('Consultant(s):');
    // Ensure no visible Unicode isolate markers leak into Word
    expect(docXml).not.toContain('\u2066');
    expect(docXml).not.toContain('\u2069');

    expect(settingsXml).toContain('<w:mirrorMargins/>');

    expect(footnotesXml).toBeTruthy();
    expect(footnotesXml).toContain('پاراگراف اول پانوشت آزمایشی');
    expect(footnotesXml).toContain('پاراگراف دوم پانوشت آزمایشی');
  });
});
