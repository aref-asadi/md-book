import { describe, expect, it } from 'vitest';
import {
  extractMultiParagraphFootnotes,
  resolveTableCaptionsAndCrossRefs,
} from '../crossRefs';
import { getPresetById } from '../../presets';

describe('crossRefs & multi-paragraph footnotes engine', () => {
  it('extracts single-line and multi-paragraph indented footnotes', () => {
    const md = [
      'متن اصلی با پانوشت اول[^1] و دوم[^2].',
      '',
      '[^1]: پاراگراف اول پانوشت اول',
      '    ادامه همین پاراگراف در خط بعد.',
      '',
      '    پاراگراف دوم از همان پانوشت اول.',
      '',
      '[^2]: پانوشت تک‌خطی دوم.',
    ].join('\n');

    const { bodyMarkdown, footnotesByLabel } = extractMultiParagraphFootnotes(md);
    expect(bodyMarkdown).toContain('[^1]');
    expect(bodyMarkdown).not.toContain('پاراگراف اول پانوشت اول');

    const fn1 = footnotesByLabel.get('1');
    expect(fn1?.id).toBe(1);
    expect(fn1?.paragraphs).toHaveLength(2);
    expect(fn1?.paragraphs[0]).toBe('پاراگراف اول پانوشت اول ادامه همین پاراگراف در خط بعد.');
    expect(fn1?.paragraphs[1]).toBe('پاراگراف دوم از همان پانوشت اول.');

    const fn2 = footnotesByLabel.get('2');
    expect(fn2?.id).toBe(2);
    expect(fn2?.paragraphs).toEqual(['پانوشت تک‌خطی دوم.']);
  });

  it('resolves table captions and [@tbl:...] / [@fig:...] cross-references with chapter prefixing', () => {
    const thesisStyle = getPresetById('academic-alborz-thesis').config;
    const md = [
      '# فصل اول: مقدمه',
      '',
      'مطابق [@tbl:mech] و همچنین [@fig:curve] نتایج زیر به دست آمد.',
      '',
      'جدول: مقایسه مکانیسم‌ها {#tbl:mech}',
      '| روش | کارایی |',
      '|---|---|',
      '| الف | بالا |',
      '',
      '![نمودار رشد {#fig:curve}](assets/curve.png)',
    ].join('\n');

    const res = resolveTableCaptionsAndCrossRefs(md, thesisStyle);
    expect(res.tableCaptionsById.size).toBe(1);
    const captionMeta = Array.from(res.tableCaptionsById.values())[0];
    expect(captionMeta.title).toBe('مقایسه مکانیسم‌ها');
    expect(res.markdown).toContain('مطابق جدول ۱-۱ و همچنین شکل ۱-۱ نتایج زیر به دست آمد.');
    expect(res.markdown).toContain('![نمودار رشد](assets/curve.png)');
    expect(res.markdown).not.toContain('{#fig:curve}');
  });
});
