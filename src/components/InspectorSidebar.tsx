import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  BookText,
  FileCode2,
  Image as ImageIcon,
  Layers,
  Plus,
  Trash2,
  Type,
  Upload,
} from 'lucide-react';
import type { BookProject, BookStyleConfig, CitationStyle, FontAsset, TypographyPreset } from '../types/book';
import type { MediaAsset, ReferenceTemplateAsset } from '../storage/db';
import type { PreflightIssue } from '../engine/preflight';
import { BUILTIN_PRESETS } from '../presets';
import { parseBibTeX } from '../engine/citations';

type TabKey = 'presets' | 'fonts' | 'cover' | 'media' | 'citations' | 'preflight';

interface InspectorSidebarProps {
  project: BookProject;
  includeToc: boolean;
  onToggleToc: (val: boolean) => void;
  customPresets: TypographyPreset[];
  uploadedFonts: FontAsset[];
  mediaAssets: MediaAsset[];
  referenceTemplate: ReferenceTemplateAsset | null;
  preflightIssues: PreflightIssue[];
  onApplyPreset: (preset: TypographyPreset) => void;
  onSaveCustomPreset: (name: string) => void;
  onUpdateStyle: (updater: (prev: BookStyleConfig) => BookStyleConfig) => void;
  onUpdateCover: (patch: Partial<BookProject['cover']>) => void;
  onUpdateBibtex: (bibtex: string) => void;
  onUploadFont: (file: File, familyOverride?: string) => Promise<void>;
  onDeleteFont: (id: string) => Promise<void>;
  onUploadMedia: (file: File, asCover?: boolean) => Promise<void>;
  onDeleteMedia: (path: string) => Promise<void>;
  onUploadReferenceTemplate: (file: File) => Promise<void>;
  onDeleteReferenceTemplate: () => Promise<void>;
  onInsertIntoEditor: (snippet: string) => void;
}

export const InspectorSidebar: React.FC<InspectorSidebarProps> = ({
  project,
  includeToc,
  onToggleToc,
  customPresets,
  uploadedFonts,
  mediaAssets,
  referenceTemplate,
  preflightIssues,
  onApplyPreset,
  onSaveCustomPreset,
  onUpdateStyle,
  onUpdateCover,
  onUpdateBibtex,
  onUploadFont,
  onDeleteFont,
  onUploadMedia,
  onDeleteMedia,
  onUploadReferenceTemplate,
  onDeleteReferenceTemplate,
  onInsertIntoEditor,
}) => {
  const [tab, setTab] = useState<TabKey>('presets');
  const [customFontFamily, setCustomFontFamily] = useState('');
  const [newPresetName, setNewPresetName] = useState('');

  const [refKey, setRefKey] = useState('');
  const [refAuthor, setRefAuthor] = useState('');
  const [refTitle, setRefTitle] = useState('');
  const [refVenue, setRefVenue] = useState('');
  const [refYear, setRefYear] = useState('1405');

  const fontInputRef = useRef<HTMLInputElement>(null);
  const mediaInputRef = useRef<HTMLInputElement>(null);
  const coverImgInputRef = useRef<HTMLInputElement>(null);
  const refDocxInputRef = useRef<HTMLInputElement>(null);

  const allPresets = [...BUILTIN_PRESETS, ...customPresets];
  const distinctFontFamilies = Array.from(
    new Set([
      ...uploadedFonts.map((f) => f.family),
      'Vazirmatn',
      'B Nazanin',
      'B Titr',
      'Times New Roman',
      'Georgia',
      'Consolas',
    ])
  );

  const bibEntries = parseBibTeX(project.bibtex);
  const { style, cover } = project;

  const handleAddQuickBib = () => {
    if (!refKey.trim() || !refTitle.trim()) return;
    const cleanKey = refKey.trim().replace(/\s+/g, '_');
    const entry = `\n@book{${cleanKey},\n  author = {${refAuthor || 'نامشخص'}},\n  title = {${refTitle}},\n  publisher = {${refVenue || ''}},\n  year = {${refYear || '1405'}}\n}\n`;
    onUpdateBibtex((project.bibtex.trim() + '\n' + entry).trim());
    setRefKey('');
    setRefAuthor('');
    setRefTitle('');
    setRefVenue('');
  };

  return (
    <aside className="inspector">
      <div className="inspector-tabs">
        <button
          type="button"
          className={`inspector-tab ${tab === 'presets' ? 'active' : ''}`}
          onClick={() => setTab('presets')}
        >
          <Layers size={15} />
          <span>پریست</span>
        </button>
        <button
          type="button"
          className={`inspector-tab ${tab === 'fonts' ? 'active' : ''}`}
          onClick={() => setTab('fonts')}
        >
          <Type size={15} />
          <span>فونت</span>
        </button>
        <button
          type="button"
          className={`inspector-tab ${tab === 'cover' ? 'active' : ''}`}
          onClick={() => setTab('cover')}
        >
          <BookOpen size={15} />
          <span>جلد</span>
        </button>
        <button
          type="button"
          className={`inspector-tab ${tab === 'media' ? 'active' : ''}`}
          onClick={() => setTab('media')}
        >
          <ImageIcon size={15} />
          <span>تصاویر</span>
        </button>
        <button
          type="button"
          className={`inspector-tab ${tab === 'citations' ? 'active' : ''}`}
          onClick={() => setTab('citations')}
        >
          <BookText size={15} />
          <span>منابع</span>
        </button>
        <button
          type="button"
          className={`inspector-tab ${tab === 'preflight' ? 'active' : ''}`}
          onClick={() => setTab('preflight')}
        >
          <AlertTriangle size={15} />
          <span>چک ({preflightIssues.length})</span>
        </button>
      </div>

      <div className="inspector-body">
        {tab === 'presets' && (
          <>
            <div className="panel-section">
              <h4>پریست‌های استاندارد (کتابی و علمی)</h4>
              {allPresets.map((preset) => (
                <div
                  key={preset.id}
                  className={`preset-card ${project.activePresetId === preset.id ? 'active' : ''}`}
                  onClick={() => onApplyPreset(preset)}
                >
                  <div className="preset-card-title">
                    <span>{preset.localizedName}</span>
                    <span className="preset-badge">
                      {preset.category === 'book' ? 'کتابی' : 'علمی'}
                    </span>
                  </div>
                  <p className="preset-card-desc">{preset.description}</p>
                </div>
              ))}
            </div>

            <div className="panel-section">
              <h4>ابعاد صفحه و حاشیه‌ها (mm)</h4>
              <div className="field-row">
                <div className="field">
                  <label>عرض صفحه</label>
                  <input
                    type="number"
                    value={style.page.widthMm}
                    onChange={(e) =>
                      onUpdateStyle((s) => ({
                        ...s,
                        page: { ...s.page, presetName: 'Custom', widthMm: Number(e.target.value) || 170 },
                      }))
                    }
                  />
                </div>
                <div className="field">
                  <label>ارتفاع صفحه</label>
                  <input
                    type="number"
                    value={style.page.heightMm}
                    onChange={(e) =>
                      onUpdateStyle((s) => ({
                        ...s,
                        page: { ...s.page, presetName: 'Custom', heightMm: Number(e.target.value) || 240 },
                      }))
                    }
                  />
                </div>
              </div>

              <div className="field-row">
                <div className="field">
                  <label>حاشیه بالا</label>
                  <input
                    type="number"
                    value={style.page.marginsMm.top}
                    onChange={(e) =>
                      onUpdateStyle((s) => ({
                        ...s,
                        page: {
                          ...s.page,
                          marginsMm: { ...s.page.marginsMm, top: Number(e.target.value) || 20 },
                        },
                      }))
                    }
                  />
                </div>
                <div className="field">
                  <label>حاشیه پایین</label>
                  <input
                    type="number"
                    value={style.page.marginsMm.bottom}
                    onChange={(e) =>
                      onUpdateStyle((s) => ({
                        ...s,
                        page: {
                          ...s.page,
                          marginsMm: { ...s.page.marginsMm, bottom: Number(e.target.value) || 24 },
                        },
                      }))
                    }
                  />
                </div>
              </div>

              <div className="field-row">
                <div className="field">
                  <label>داخلی / عطف</label>
                  <input
                    type="number"
                    value={style.page.marginsMm.inner}
                    onChange={(e) =>
                      onUpdateStyle((s) => ({
                        ...s,
                        page: {
                          ...s.page,
                          marginsMm: { ...s.page.marginsMm, inner: Number(e.target.value) || 25 },
                        },
                      }))
                    }
                  />
                </div>
                <div className="field">
                  <label>خارجی</label>
                  <input
                    type="number"
                    value={style.page.marginsMm.outer}
                    onChange={(e) =>
                      onUpdateStyle((s) => ({
                        ...s,
                        page: {
                          ...s.page,
                          marginsMm: { ...s.page.marginsMm, outer: Number(e.target.value) || 20 },
                        },
                      }))
                    }
                  />
                </div>
              </div>

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={style.page.mirrorMargins}
                  onChange={(e) =>
                    onUpdateStyle((s) => ({
                      ...s,
                      page: { ...s.page, mirrorMargins: e.target.checked },
                    }))
                  }
                />
                <span>حاشیه آینه‌ای برای چاپ دوطرفه (Mirror Margins)</span>
              </label>
            </div>

            <div className="panel-section">
              <h4>تایپوگرافی، سرصفحه و اصول نگارش</h4>
              <div className="field-row">
                <div className="field">
                  <label>اندازه متن (pt)</label>
                  <input
                    type="number"
                    step="0.5"
                    value={style.body.fontSizePt}
                    onChange={(e) =>
                      onUpdateStyle((s) => ({
                        ...s,
                        body: { ...s.body, fontSizePt: Number(e.target.value) || 11.5 },
                      }))
                    }
                  />
                </div>
                <div className="field">
                  <label>فاصله خطوط</label>
                  <input
                    type="number"
                    step="0.05"
                    value={style.body.lineSpacing}
                    onChange={(e) =>
                      onUpdateStyle((s) => ({
                        ...s,
                        body: { ...s.body, lineSpacing: Number(e.target.value) || 1.5 },
                      }))
                    }
                  />
                </div>
              </div>

              <div className="field-row">
                <div className="field">
                  <label>تورفتگی سرخط (mm)</label>
                  <input
                    type="number"
                    value={style.body.firstLineIndentMm}
                    onChange={(e) =>
                      onUpdateStyle((s) => ({
                        ...s,
                        body: { ...s.body, firstLineIndentMm: Number(e.target.value) || 0 },
                      }))
                    }
                  />
                </div>
                <div className="field">
                  <label>اندازه H1 (pt)</label>
                  <input
                    type="number"
                    value={style.headings.h1.fontSizePt}
                    onChange={(e) =>
                      onUpdateStyle((s) => ({
                        ...s,
                        headings: {
                          ...s.headings,
                          h1: { ...s.headings.h1, fontSizePt: Number(e.target.value) || 18 },
                        },
                      }))
                    }
                  />
                </div>
              </div>

              <div className="field-row">
                <div className="field">
                  <label>جهت متن</label>
                  <select
                    value={style.direction}
                    onChange={(e) =>
                      onUpdateStyle((s) => ({
                        ...s,
                        direction: e.target.value as 'rtl' | 'ltr',
                      }))
                    }
                  >
                    <option value="rtl">راست‌به‌چپ (RTL)</option>
                    <option value="ltr">چپ‌به‌راست (LTR)</option>
                  </select>
                </div>
                <div className="field">
                  <label>اعداد</label>
                  <select
                    value={style.numerals}
                    onChange={(e) =>
                      onUpdateStyle((s) => ({
                        ...s,
                        numerals: e.target.value as 'persian' | 'latin',
                      }))
                    }
                  >
                    <option value="persian">فارسی (۰-۹)</option>
                    <option value="latin">لاتین (0-9)</option>
                  </select>
                </div>
              </div>

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={includeToc}
                  onChange={(e) => onToggleToc(e.target.checked)}
                />
                <span>درج فهرست مطالب خودکار (TOC)</span>
              </label>

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={style.editorial.chapterStartsOnNewPage}
                  onChange={(e) =>
                    onUpdateStyle((s) => ({
                      ...s,
                      editorial: { ...s.editorial, chapterStartsOnNewPage: e.target.checked },
                    }))
                  }
                />
                <span>شروع هر فصل (H1) در صفحه جدید</span>
              </label>

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={style.editorial.autoNumberHeadings}
                  onChange={(e) =>
                    onUpdateStyle((s) => ({
                      ...s,
                      editorial: { ...s.editorial, autoNumberHeadings: e.target.checked },
                    }))
                  }
                />
                <span>شماره‌گذاری خودکار تیترها (حالت علمی)</span>
              </label>

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={style.editorial.evenAndOddHeaders}
                  onChange={(e) =>
                    onUpdateStyle((s) => ({
                      ...s,
                      editorial: { ...s.editorial, evenAndOddHeaders: e.target.checked },
                    }))
                  }
                />
                <span>سرصفحه زوج و فرد کتابی</span>
              </label>

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={style.editorial.persianOrthography.enabled}
                  onChange={(e) =>
                    onUpdateStyle((s) => ({
                      ...s,
                      editorial: {
                        ...s.editorial,
                        persianOrthography: {
                          ...s.editorial.persianOrthography,
                          enabled: e.target.checked,
                        },
                      },
                    }))
                  }
                />
                <span>ویراستار نگارشی فارسی (ی/ک، گیومه، سجاوندی)</span>
              </label>
            </div>

            <div className="panel-section">
              <h4>قالب مرجع Word (اختیاری — Reference .docx)</h4>
              <p className="preset-card-desc">
                اگر فایل Word خام با تم یا استایل اختصاصی دارید، اینجا آپلود کنید تا در خروجی اعمال شود.
              </p>
              {referenceTemplate ? (
                <div className="list-item-card">
                  <div>
                    <FileCode2 size={14} style={{ verticalAlign: 'middle', marginInlineEnd: 4 }} />
                    <strong>{referenceTemplate.fileName}</strong>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={onDeleteReferenceTemplate}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => refDocxInputRef.current?.click()}
                >
                  <Upload size={13} />
                  <span>آپلود قالب مرجع (.docx)</span>
                </button>
              )}
              <input
                ref={refDocxInputRef}
                type="file"
                accept=".docx"
                style={{ display: 'none' }}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (file) await onUploadReferenceTemplate(file);
                  e.target.value = '';
                }}
              />
            </div>

            <div className="panel-section">
              <h4>ذخیره به عنوان پریست شخصی</h4>
              <div className="field-row">
                <input
                  type="text"
                  placeholder="نام پریست جدید..."
                  value={newPresetName}
                  onChange={(e) => setNewPresetName(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    if (!newPresetName.trim()) return;
                    onSaveCustomPreset(newPresetName.trim());
                    setNewPresetName('');
                  }}
                >
                  ذخیره پریست
                </button>
              </div>
            </div>
          </>
        )}

        {tab === 'fonts' && (
          <>
            <div className="panel-section">
              <h4>آپلود فونت سفارشی (ماندگار در مرورگر)</h4>
              <p className="preset-card-desc">
                فایل‌های TTF، OTF یا WOFF2 را یک بار آپلود کنید تا دائماً روی اپ بمانند. فایل‌های TTF/OTF به صورت واقعی (ODTTF) در خروجی Word جاسازی می‌شوند.
              </p>
              <div className="field">
                <label>نام خانواده فونت (اختیاری — تشخیص خودکار از نام فایل)</label>
                <input
                  type="text"
                  placeholder="مثلاً: B Nazanin یا IRANSansX"
                  value={customFontFamily}
                  onChange={(e) => setCustomFontFamily(e.target.value)}
                />
              </div>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => fontInputRef.current?.click()}
              >
                <Upload size={14} />
                <span>انتخاب فایل فونت (TTF / OTF / WOFF2)</span>
              </button>
              <input
                ref={fontInputRef}
                type="file"
                accept=".ttf,.otf,.woff2"
                style={{ display: 'none' }}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    await onUploadFont(file, customFontFamily || undefined);
                    setCustomFontFamily('');
                  }
                  e.target.value = '';
                }}
              />

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={style.fonts.embedUploadedTrueType}
                  onChange={(e) =>
                    onUpdateStyle((s) => ({
                      ...s,
                      fonts: { ...s.fonts, embedUploadedTrueType: e.target.checked },
                    }))
                  }
                />
                <span>جاسازی واقعی فونت‌های TTF/OTF در فایل Word (.odttf)</span>
              </label>
            </div>

            <div className="panel-section">
              <h4>انتخاب فونت برای بخش‌های سند</h4>
              <div className="field">
                <label>فونت متن اصلی (Body)</label>
                <select
                  value={style.fonts.body}
                  onChange={(e) =>
                    onUpdateStyle((s) => ({ ...s, fonts: { ...s.fonts, body: e.target.value } }))
                  }
                >
                  {distinctFontFamilies.map((fam) => (
                    <option key={fam} value={fam}>
                      {fam}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label>فونت تیترها و فصل‌ها (Headings)</label>
                <select
                  value={style.fonts.heading}
                  onChange={(e) =>
                    onUpdateStyle((s) => ({ ...s, fonts: { ...s.fonts, heading: e.target.value } }))
                  }
                >
                  {distinctFontFamilies.map((fam) => (
                    <option key={fam} value={fam}>
                      {fam}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label>فونت پانوشت (Footnotes)</label>
                <select
                  value={style.fonts.footnote}
                  onChange={(e) =>
                    onUpdateStyle((s) => ({
                      ...s,
                      fonts: { ...s.fonts, footnote: e.target.value },
                    }))
                  }
                >
                  {distinctFontFamilies.map((fam) => (
                    <option key={fam} value={fam}>
                      {fam}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="panel-section">
              <h4>فونت‌های ذخیره‌شده ({uploadedFonts.length})</h4>
              {uploadedFonts.length === 0 ? (
                <p className="preset-card-desc">هنوز فونت سفارشی آپلود نکرده‌اید.</p>
              ) : (
                uploadedFonts.map((f) => (
                  <div key={f.id} className="list-item-card">
                    <div>
                      <strong style={{ fontFamily: `"${f.family}", sans-serif` }}>{f.family}</strong>
                      <div style={{ color: '#64748b', fontSize: 11 }}>
                        {f.format.toUpperCase()} • وزن {f.weight} • {(f.sizeBytes / 1024).toFixed(0)} KB
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm btn-danger"
                      onClick={() => onDeleteFont(f.id)}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))
              )}
            </div>
          </>
        )}

        {tab === 'cover' && (
          <div className="panel-section">
            <h4>تنظیمات صفحه جلد</h4>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={cover.enabled}
                onChange={(e) => onUpdateCover({ enabled: e.target.checked })}
              />
              <span>درج صفحه جلد مستقل در ابتدای فایل Word</span>
            </label>

            <div className="field">
              <label>عنوان کتاب / مقاله</label>
              <input
                type="text"
                value={cover.title}
                onChange={(e) => onUpdateCover({ title: e.target.value })}
              />
            </div>

            <div className="field">
              <label>زیرعنوان</label>
              <input
                type="text"
                value={cover.subtitle || ''}
                onChange={(e) => onUpdateCover({ subtitle: e.target.value })}
              />
            </div>

            <div className="field">
              <label>نویسنده / مؤلف</label>
              <input
                type="text"
                value={cover.author}
                onChange={(e) => onUpdateCover({ author: e.target.value })}
              />
            </div>

            <div className="field-row">
              <div className="field">
                <label>ناشر / دانشگاه</label>
                <input
                  type="text"
                  value={cover.publisher || ''}
                  onChange={(e) => onUpdateCover({ publisher: e.target.value })}
                />
              </div>
              <div className="field">
                <label>سال انتشار</label>
                <input
                  type="text"
                  value={cover.year || ''}
                  onChange={(e) => onUpdateCover({ year: e.target.value })}
                />
              </div>
            </div>

            <button
              type="button"
              className="btn"
              onClick={() => coverImgInputRef.current?.click()}
            >
              <Upload size={14} />
              <span>{cover.coverImagePath ? 'تغییر تصویر جلد' : 'آپلود تصویر جلد'}</span>
            </button>
            <input
              ref={coverImgInputRef}
              type="file"
              accept="image/*"
              style={{ display: 'none' }}
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (file) await onUploadMedia(file, true);
                e.target.value = '';
              }}
            />
          </div>
        )}

        {tab === 'media' && (
          <div className="panel-section">
            <h4>کتابخانه تصاویر پروژه ({mediaAssets.length})</h4>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => mediaInputRef.current?.click()}
            >
              <Upload size={14} />
              <span>آپلود تصویر جدید</span>
            </button>
            <input
              ref={mediaInputRef}
              type="file"
              accept="image/*"
              style={{ display: 'none' }}
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (file) await onUploadMedia(file, false);
                e.target.value = '';
              }}
            />

            {mediaAssets.map((m) => (
              <div key={m.path} className="list-item-card">
                <div style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  <strong>{m.fileName}</strong>
                  <div style={{ fontSize: 11, color: '#64748b' }}>
                    {m.width}×{m.height}px
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 4 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onInsertIntoEditor(`\n![${m.fileName}](${m.path})\n`)}
                  >
                    درج
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={() => onDeleteMedia(m.path)}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === 'citations' && (
          <>
            <div className="panel-section">
              <h4>سبک رفرنس‌دهی و منابع</h4>
              <div className="field">
                <label>فرمت استناد</label>
                <select
                  value={style.citations.style}
                  onChange={(e) =>
                    onUpdateStyle((s) => ({
                      ...s,
                      citations: { ...s.citations, style: e.target.value as CitationStyle },
                    }))
                  }
                >
                  <option value="persian-book">کتابی فارسی</option>
                  <option value="persian-academic">علمی / دانشگاهی فارسی</option>
                  <option value="apa">APA 7th</option>
                  <option value="chicago">Chicago</option>
                  <option value="ieee">IEEE [1]</option>
                </select>
              </div>
              <div className="field">
                <label>عنوان بخش منابع</label>
                <input
                  type="text"
                  value={style.citations.bibliographyHeading}
                  onChange={(e) =>
                    onUpdateStyle((s) => ({
                      ...s,
                      citations: { ...s.citations, bibliographyHeading: e.target.value },
                    }))
                  }
                />
              </div>
            </div>

            <div className="panel-section">
              <h4>افزودن سریع منبع</h4>
              <div className="field-row">
                <input
                  type="text"
                  placeholder="کلید (مثلاً ahmadi1403)"
                  value={refKey}
                  onChange={(e) => setRefKey(e.target.value)}
                />
                <input
                  type="text"
                  placeholder="سال"
                  value={refYear}
                  onChange={(e) => setRefYear(e.target.value)}
                />
              </div>
              <input
                type="text"
                placeholder="نویسنده"
                value={refAuthor}
                onChange={(e) => setRefAuthor(e.target.value)}
              />
              <input
                type="text"
                placeholder="عنوان کتاب یا مقاله"
                value={refTitle}
                onChange={(e) => setRefTitle(e.target.value)}
              />
              <input
                type="text"
                placeholder="ناشر یا ژورنال"
                value={refVenue}
                onChange={(e) => setRefVenue(e.target.value)}
              />
              <button type="button" className="btn btn-sm" onClick={handleAddQuickBib}>
                <Plus size={13} />
                <span>افزودن به منابع</span>
              </button>
            </div>

            <div className="panel-section">
              <h4>منابع ثبت‌شده ({bibEntries.length})</h4>
              {bibEntries.map((entry) => (
                <div key={entry.key} className="list-item-card">
                  <div>
                    <strong>@{entry.key}</strong>
                    <div style={{ fontSize: 11, color: '#64748b' }}>
                      {entry.author} ({entry.year})
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onInsertIntoEditor(`[@${entry.key}]`)}
                  >
                    استناد
                  </button>
                </div>
              ))}

              <div className="field">
                <label>ویرایش مستقیم BibTeX</label>
                <textarea
                  rows={7}
                  dir="ltr"
                  value={project.bibtex}
                  onChange={(e) => onUpdateBibtex(e.target.value)}
                />
              </div>
            </div>
          </>
        )}

        {tab === 'preflight' && (
          <div className="panel-section">
            <h4>چک‌لیست پیش از خروجی Word</h4>
            {preflightIssues.length === 0 ? (
              <p className="preset-card-desc" style={{ color: '#15803d' }}>
                همه‌چیز مرتب است! هیچ خطا یا هشداری در سند پیدا نشد.
              </p>
            ) : (
              preflightIssues.map((issue) => (
                <div key={issue.id} className={`issue-card issue-${issue.severity}`}>
                  {issue.message}
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
