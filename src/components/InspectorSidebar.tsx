import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  BookText,
  CheckCircle2,
  Download,
  FileCode2,
  Image as ImageIcon,
  Layers,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Type,
  Upload,
} from 'lucide-react';
import type {
  BookProject,
  BookStyleConfig,
  CitationStyle,
  FontAsset,
  FrontMatterConfig,
  TableStyleVariant,
  ThesisConfig,
  TypographyPreset,
} from '../types/book';
import type { MediaAsset, ReferenceTemplateAsset } from '../storage/db';
import type { PreflightIssue } from '../engine/preflight';
import type { DocxStyleInspectionReport } from '../engine/referenceDocxParser';
import { BUILTIN_PRESETS } from '../presets';
import { cslJsonToBibTeX, parseBibTeX } from '../engine/citations';
import { getRequiredPresetFonts } from '../services/fontVault';

type TabKey = 'presets' | 'fonts' | 'cover' | 'media' | 'citations' | 'preflight';

interface InspectorSidebarProps {
  project: BookProject;
  includeToc: boolean;
  onToggleToc: (val: boolean) => void;
  customPresets: TypographyPreset[];
  uploadedFonts: FontAsset[];
  mediaAssets: MediaAsset[];
  referenceTemplate: ReferenceTemplateAsset | null;
  referenceInspectionReport: DocxStyleInspectionReport | null;
  preflightIssues: PreflightIssue[];
  onApplyPreset: (preset: TypographyPreset) => void;
  onUpdateActivePreset: (preset: TypographyPreset) => Promise<void>;
  onResetBuiltinPreset: (id: string) => Promise<void>;
  onSaveCustomPreset: (name: string) => void;
  onDeleteCustomPreset: (id: string) => Promise<void>;
  onExportActivePresetJson: (preset: TypographyPreset) => void;
  onImportPresetJson: (file: File) => Promise<void>;
  onUpdateStyle: (updater: (prev: BookStyleConfig) => BookStyleConfig) => void;
  onUpdateCover: (patch: Partial<BookProject['cover']>) => void;
  onUpdateFrontMatter: (patch: Partial<FrontMatterConfig>) => void;
  onUpdateThesis: (patch: Partial<ThesisConfig>) => void;
  onUpdateBibtex: (bibtex: string) => void;
  onUploadFont: (file: File, familyOverride?: string) => Promise<void>;
  onDeleteFont: (id: string) => Promise<void>;
  onUploadMedia: (file: File, asCover?: boolean) => Promise<void>;
  onUploadThesisAsset: (file: File, target: 'bismillah' | 'signature') => Promise<void>;
  onDeleteMedia: (path: string) => Promise<void>;
  onUploadReferenceTemplate: (file: File) => Promise<void>;
  onReapplyReferenceTemplate: () => Promise<void>;
  onCreatePresetFromReference: () => Promise<void>;
  onExportReferenceStyleJson: () => Promise<void>;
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
  referenceInspectionReport,
  preflightIssues,
  onApplyPreset,
  onUpdateActivePreset,
  onResetBuiltinPreset,
  onSaveCustomPreset,
  onDeleteCustomPreset,
  onExportActivePresetJson,
  onImportPresetJson,
  onUpdateStyle,
  onUpdateCover,
  onUpdateFrontMatter,
  onUpdateThesis,
  onUpdateBibtex,
  onUploadFont,
  onDeleteFont,
  onUploadMedia,
  onUploadThesisAsset,
  onDeleteMedia,
  onUploadReferenceTemplate,
  onReapplyReferenceTemplate,
  onCreatePresetFromReference,
  onExportReferenceStyleJson,
  onDeleteReferenceTemplate,
  onInsertIntoEditor,
}) => {
  const [tab, setTab] = useState<TabKey>('presets');
  const [customFontFamily, setCustomFontFamily] = useState('');
  const [quickUploadTargetFamily, setQuickUploadTargetFamily] = useState<string | undefined>(
    undefined
  );
  const [newPresetName, setNewPresetName] = useState('');

  const [refKey, setRefKey] = useState('');
  const [refAuthor, setRefAuthor] = useState('');
  const [refTitle, setRefTitle] = useState('');
  const [refVenue, setRefVenue] = useState('');
  const [refYear, setRefYear] = useState('1405');

  const fontInputRef = useRef<HTMLInputElement>(null);
  const quickFontInputRef = useRef<HTMLInputElement>(null);
  const mediaInputRef = useRef<HTMLInputElement>(null);
  const coverImgInputRef = useRef<HTMLInputElement>(null);
  const bismillahImgInputRef = useRef<HTMLInputElement>(null);
  const signatureImgInputRef = useRef<HTMLInputElement>(null);
  const refDocxInputRef = useRef<HTMLInputElement>(null);
  const presetJsonInputRef = useRef<HTMLInputElement>(null);
  const bibFileInputRef = useRef<HTMLInputElement>(null);

  const builtinIds = useMemo(() => new Set(BUILTIN_PRESETS.map((p) => p.id)), []);
  const overrideMap = useMemo(
    () => new Map(customPresets.map((p) => [p.id, p])),
    [customPresets]
  );

  const allPresets = useMemo(() => {
    const mergedBuiltins = BUILTIN_PRESETS.map((bp) => overrideMap.get(bp.id) ?? bp);
    const pureCustoms = customPresets.filter((cp) => !builtinIds.has(cp.id));
    return [...mergedBuiltins, ...pureCustoms];
  }, [customPresets, builtinIds, overrideMap]);

  const activePresetObj = useMemo(
    () => allPresets.find((p) => p.id === project.activePresetId) ?? allPresets[0],
    [allPresets, project.activePresetId]
  );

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
  const { style, cover, frontMatter, thesis } = project;

  const requiredFontStatuses = useMemo(
    () => getRequiredPresetFonts(style, uploadedFonts),
    [style, uploadedFonts]
  );
  const missingFontCount = requiredFontStatuses.filter(
    (f) => !f.isUploaded && !f.isSystemOrWebDefault
  ).length;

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

  const handleImportBibOrCsl = async (file: File) => {
    const text = await file.text();
    try {
      const converted = file.name.toLowerCase().endsWith('.json')
        ? cslJsonToBibTeX(text)
        : text.trim();
      onUpdateBibtex([project.bibtex.trim(), converted].filter(Boolean).join('\n\n'));
    } catch {
      alert('فرمت فایل منابع معتبر نیست (لطفاً .bib یا CSL-JSON معتبر انتخاب کنید).');
    }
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
          style={missingFontCount > 0 ? { color: '#dc2626' } : undefined}
          onClick={() => setTab('fonts')}
        >
          <Type size={15} />
          <span>{missingFontCount > 0 ? `فونت (${missingFontCount})` : 'فونت'}</span>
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
              <h4>پریست‌های استاندارد و شخصی‌سازی‌شده</h4>
              {allPresets.map((preset) => {
                const isBuiltin = builtinIds.has(preset.id);
                const isModifiedBuiltin = isBuiltin && overrideMap.has(preset.id);
                const isPureCustom = !isBuiltin;
                return (
                  <div
                    key={preset.id}
                    className={`preset-card ${project.activePresetId === preset.id ? 'active' : ''}`}
                    onClick={() => onApplyPreset(preset)}
                  >
                    <div className="preset-card-title">
                      <span>{preset.localizedName}</span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        {isModifiedBuiltin && (
                          <span
                            className="preset-badge"
                            style={{ background: '#dbeafe', color: '#1d4ed8' }}
                          >
                            ویرایش‌شده
                          </span>
                        )}
                        <span className="preset-badge">
                          {preset.category === 'book' ? 'کتابی' : 'علمی'}
                        </span>
                        {isModifiedBuiltin && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            title="بازنشانی این پریست به حالت پیش‌فرض"
                            onClick={(e) => {
                              e.stopPropagation();
                              onResetBuiltinPreset(preset.id);
                            }}
                          >
                            <RotateCcw size={12} />
                          </button>
                        )}
                        {isPureCustom && (
                          <button
                            type="button"
                            className="btn btn-sm btn-danger"
                            title="حذف پریست شخصی"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteCustomPreset(preset.id);
                            }}
                          >
                            <Trash2 size={12} />
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="preset-card-desc">{preset.description}</p>
                  </div>
                );
              })}

              <button
                type="button"
                className="btn btn-primary"
                onClick={() =>
                  onUpdateActivePreset({
                    ...activePresetObj,
                    config: structuredClone(style),
                  })
                }
              >
                <Save size={14} />
                <span>ذخیره تغییرات روی پریست فعلی ({activePresetObj.localizedName})</span>
              </button>

              <div className="field-row">
                <button
                  type="button"
                  className="btn btn-sm"
                  title="دانلود تنظیمات پریست فعلی به صورت فایل JSON قابل انتقال"
                  onClick={() =>
                    onExportActivePresetJson({
                      ...activePresetObj,
                      config: structuredClone(style),
                    })
                  }
                >
                  <Download size={12} />
                  <span>خروجی پریست (.json)</span>
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  title="وارد کردن فایل پریست .mdbook-preset.json"
                  onClick={() => presetJsonInputRef.current?.click()}
                >
                  <Upload size={12} />
                  <span>ورود پریست (.json)</span>
                </button>
              </div>
              <input
                ref={presetJsonInputRef}
                type="file"
                accept=".json"
                style={{ display: 'none' }}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (file) await onImportPresetJson(file);
                  e.target.value = '';
                }}
              />
            </div>

            <div className="panel-section">
              <h4>استخراج‌گر استایل از فایل Word (.docx)</h4>
              <p className="preset-card-desc">
                هر فایل Word (پایان‌نامه، کتاب یا قالب ناشر) را آپلود کنید تا تمام ابعاد، حاشیه‌ها، فونت‌ها، رنگ‌ها و فاصله‌های آن استخراج، گزارش و به صورت JSON یا پریست ذخیره شود.
              </p>
              {referenceTemplate ? (
                <>
                  <div className="list-item-card">
                    <div style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      <FileCode2 size={14} style={{ verticalAlign: 'middle', marginInlineEnd: 4 }} />
                      <strong>{referenceTemplate.fileName}</strong>
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm btn-danger"
                      title="حذف فایل قالب"
                      onClick={onDeleteReferenceTemplate}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>

                  <div className="field-row">
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      onClick={onReapplyReferenceTemplate}
                    >
                      <RefreshCw size={12} />
                      <span>اعمال روی پروژه</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={onCreatePresetFromReference}
                    >
                      <Sparkles size={12} />
                      <span>ذخیره به پریست</span>
                    </button>
                  </div>

                  <div className="field-row">
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={onExportReferenceStyleJson}
                    >
                      <Download size={12} />
                      <span>خروجی JSON استایل</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => refDocxInputRef.current?.click()}
                    >
                      <Upload size={12} />
                      <span>تعویض فایل Word</span>
                    </button>
                  </div>

                  {referenceInspectionReport && (
                    <div className="style-inspector-card">
                      <div className="style-inspector-title">گزارش استایل‌های استخراج‌شده</div>
                      <div className="style-inspector-grid">
                        <span>قطع صفحه:</span>
                        <strong>
                          {referenceInspectionReport.widthMm} × {referenceInspectionReport.heightMm} mm
                          {referenceInspectionReport.mirrorMargins ? ' (آینه‌ای)' : ''}
                        </strong>

                        <span>حاشیه‌ها:</span>
                        <strong>
                          بالا {referenceInspectionReport.margins.top} • پایین{' '}
                          {referenceInspectionReport.margins.bottom} • داخلی{' '}
                          {referenceInspectionReport.margins.inner} • خارجی{' '}
                          {referenceInspectionReport.margins.outer} mm
                        </strong>

                        <span>متن اصلی:</span>
                        <strong>
                          {referenceInspectionReport.bodyFont} ({referenceInspectionReport.bodySizePt}pt)
                        </strong>

                        {referenceInspectionReport.latinFallback && (
                          <>
                            <span>فونت لاتین:</span>
                            <strong>{referenceInspectionReport.latinFallback}</strong>
                          </>
                        )}

                        <span>تیترها (H1–H4):</span>
                        <strong>
                          {referenceInspectionReport.headingFont} (
                          {referenceInspectionReport.headingSizesPt.h1}/
                          {referenceInspectionReport.headingSizesPt.h2}/
                          {referenceInspectionReport.headingSizesPt.h3}/
                          {referenceInspectionReport.headingSizesPt.h4} pt)
                          {referenceInspectionReport.headingColorHex && (
                            <span
                              className="color-swatch"
                              style={{
                                background: `#${referenceInspectionReport.headingColorHex}`,
                              }}
                              title={`#${referenceInspectionReport.headingColorHex}`}
                            />
                          )}
                        </strong>

                        <span>پاراگراف:</span>
                        <strong>
                          فاصله خط {referenceInspectionReport.lineSpacing} • تورفتگی{' '}
                          {referenceInspectionReport.firstLineIndentMm}mm • فاصله بعد{' '}
                          {referenceInspectionReport.spaceAfterPt}pt
                        </strong>

                        <span>پانوشت:</span>
                        <strong>
                          {referenceInspectionReport.footnoteFont} (
                          {referenceInspectionReport.footnoteSizePt}pt)
                        </strong>
                      </div>
                      {referenceInspectionReport.declaredFonts.length > 0 && (
                        <div className="style-inspector-fonts">
                          فونت‌های شناسایی‌شده در فایل:{' '}
                          {referenceInspectionReport.declaredFonts.slice(0, 8).join('، ')}
                          {referenceInspectionReport.declaredFonts.length > 8
                            ? ` و ${referenceInspectionReport.declaredFonts.length - 8} مورد دیگر`
                            : ''}
                        </div>
                      )}
                    </div>
                  )}
                </>
              ) : (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => refDocxInputRef.current?.click()}
                >
                  <Upload size={13} />
                  <span>آپلود و استخراج از فایل Word (.docx)</span>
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
                        page: {
                          ...s.page,
                          presetName: 'Custom',
                          widthMm: Number(e.target.value) || 170,
                        },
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
                        page: {
                          ...s.page,
                          presetName: 'Custom',
                          heightMm: Number(e.target.value) || 240,
                        },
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
              <h4>تایپوگرافی بدنه، تیترها (H1–H4) و اجزا (pt)</h4>
              <div className="field-row">
                <div className="field">
                  <label>متن اصلی</label>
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
                  <label>H1 (فصل)</label>
                  <input
                    type="number"
                    step="0.5"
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
                <div className="field">
                  <label>H2 (بخش)</label>
                  <input
                    type="number"
                    step="0.5"
                    value={style.headings.h2.fontSizePt}
                    onChange={(e) =>
                      onUpdateStyle((s) => ({
                        ...s,
                        headings: {
                          ...s.headings,
                          h2: { ...s.headings.h2, fontSizePt: Number(e.target.value) || 14 },
                        },
                      }))
                    }
                  />
                </div>
              </div>

              <div className="field-row">
                <div className="field">
                  <label>H3 (زیربخش)</label>
                  <input
                    type="number"
                    step="0.5"
                    value={style.headings.h3.fontSizePt}
                    onChange={(e) =>
                      onUpdateStyle((s) => ({
                        ...s,
                        headings: {
                          ...s.headings,
                          h3: { ...s.headings.h3, fontSizePt: Number(e.target.value) || 12.5 },
                        },
                      }))
                    }
                  />
                </div>
                <div className="field">
                  <label>H4</label>
                  <input
                    type="number"
                    step="0.5"
                    value={style.headings.h4.fontSizePt}
                    onChange={(e) =>
                      onUpdateStyle((s) => ({
                        ...s,
                        headings: {
                          ...s.headings,
                          h4: { ...s.headings.h4, fontSizePt: Number(e.target.value) || 11.5 },
                        },
                      }))
                    }
                  />
                </div>
              </div>

              <div className="field-row">
                <div className="field">
                  <label>پانوشت (pt)</label>
                  <input
                    type="number"
                    step="0.5"
                    value={style.citations.footnoteFontSizePt}
                    onChange={(e) =>
                      onUpdateStyle((s) => ({
                        ...s,
                        citations: {
                          ...s.citations,
                          footnoteFontSizePt: Number(e.target.value) || 9.5,
                        },
                      }))
                    }
                  />
                </div>
                <div className="field">
                  <label>کپشن و جدول (pt)</label>
                  <input
                    type="number"
                    step="0.5"
                    value={style.captionFontSizePt}
                    onChange={(e) => {
                      const val = Number(e.target.value) || 10;
                      onUpdateStyle((s) => ({
                        ...s,
                        captionFontSizePt: val,
                        tableFontSizePt: val,
                      }));
                    }}
                  />
                </div>
              </div>

              <div className="field">
                <label>سبک ظاهری جدول‌ها (Word و پیش‌نمایش)</label>
                <select
                  value={style.tableStyle ?? 'grid'}
                  onChange={(e) =>
                    onUpdateStyle((s) => ({
                      ...s,
                      tableStyle: e.target.value as TableStyleVariant,
                    }))
                  }
                >
                  <option value="grid">شبکه‌ای کامل (خطوط افقی و عمودی)</option>
                  <option value="academic">علمی سه‌خطی (بدون خط عمودی — استاندارد دانشگاهی)</option>
                  <option value="darkHeader">مدرن با سرستون تیره (الگوی استارتاپ‌لب)</option>
                </select>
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
                  <label>جهت / اعداد</label>
                  <select
                    value={`${style.direction}:${style.numerals}`}
                    onChange={(e) => {
                      const [dir, num] = e.target.value.split(':') as [
                        'rtl' | 'ltr',
                        'persian' | 'latin',
                      ];
                      onUpdateStyle((s) => ({ ...s, direction: dir, numerals: num }));
                    }}
                  >
                    <option value="rtl:persian">RTL + اعداد فارسی</option>
                    <option value="rtl:latin">RTL + اعداد لاتین</option>
                    <option value="ltr:latin">LTR + اعداد لاتین</option>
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
                  checked={Boolean(style.editorial.chapterTitleOnSeparatePage)}
                  onChange={(e) =>
                    onUpdateStyle((s) => ({
                      ...s,
                      editorial: { ...s.editorial, chapterTitleOnSeparatePage: e.target.checked },
                    }))
                  }
                />
                <span>صفحه مستقل عنوان فصل (استاندارد پایان‌نامه البرز)</span>
              </label>

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={Boolean(style.editorial.chapterPrefixedCaptions)}
                  onChange={(e) =>
                    onUpdateStyle((s) => ({
                      ...s,
                      editorial: { ...s.editorial, chapterPrefixedCaptions: e.target.checked },
                    }))
                  }
                />
                <span>شماره‌گذاری فصلی جداول و اشکال (جدول ۱-۱، شکل ۴-۱)</span>
              </label>

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={style.editorial.chapterStartsOnOddPage}
                  onChange={(e) =>
                    onUpdateStyle((s) => ({
                      ...s,
                      editorial: { ...s.editorial, chapterStartsOnOddPage: e.target.checked },
                    }))
                  }
                />
                <span>شروع فصل در صفحه فرد (چاپ دوطرفه صحافی)</span>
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
                <span>سرصفحه زوج و فرد (نام کتاب / نام فصل پویا)</span>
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
              <h4>ذخیره به عنوان پریست جدید</h4>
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
                  ذخیره کپی جدید
                </button>
              </div>
            </div>
          </>
        )}

        {tab === 'fonts' && (
          <>
            <div className="panel-section">
              <h4>وضعیت فونت‌های مورد نیاز این پریست</h4>
              {requiredFontStatuses.map((rf) => {
                const isMissing = !rf.isUploaded && !rf.isSystemOrWebDefault;
                const isWoffOnly = rf.isUploaded && !rf.hasTrueType;
                return (
                  <div
                    key={rf.family}
                    className={`issue-card ${
                      isMissing ? 'issue-error' : isWoffOnly ? 'issue-warning' : 'issue-info'
                    }`}
                    style={
                      !isMissing && !isWoffOnly && rf.isUploaded
                        ? { background: '#f0fdf4', borderColor: '#bbf7d0', color: '#166534' }
                        : undefined
                    }
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 8,
                      }}
                    >
                      <div>
                        <strong>{rf.family}</strong>{' '}
                        <span style={{ opacity: 0.85 }}>({rf.roles.join('، ')})</span>
                        <div style={{ fontSize: 11, marginTop: 2 }}>
                          {isMissing ? (
                            <>خطا: این فونت بارگذاری نشده است! لطفاً فایل TTF/OTF آن را بارگذاری کنید.</>
                          ) : isWoffOnly ? (
                            <>هشدار: فقط نسخه WOFF2 موجود است؛ برای جاسازی در Word فایل TTF بارگذاری کنید.</>
                          ) : rf.isUploaded ? (
                            <>
                              <CheckCircle2
                                size={12}
                                style={{ verticalAlign: 'middle', marginInlineEnd: 4 }}
                              />
                              بارگذاری شده و آماده جاسازی در فایل Word
                            </>
                          ) : (
                            <>فونت استاندارد سیستم (در صورت نیاز می‌توانید نسخه TTF آن را هم آپلود کنید)</>
                          )}
                        </div>
                      </div>
                      {(!rf.isUploaded || isWoffOnly) && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ flexShrink: 0 }}
                          onClick={() => {
                            setQuickUploadTargetFamily(rf.family);
                            quickFontInputRef.current?.click();
                          }}
                        >
                          <Upload size={12} />
                          <span>بارگذاری</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
              <input
                ref={quickFontInputRef}
                type="file"
                accept=".ttf,.otf,.woff2"
                style={{ display: 'none' }}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    await onUploadFont(file, quickUploadTargetFamily);
                  }
                  setQuickUploadTargetFamily(undefined);
                  e.target.value = '';
                }}
              />
            </div>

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
                <label>فونت کلمات لاتین درون متن فارسی (Latin Fallback)</label>
                <select
                  value={style.fonts.latinFallback || ''}
                  onChange={(e) =>
                    onUpdateStyle((s) => ({
                      ...s,
                      fonts: { ...s.fonts, latinFallback: e.target.value || undefined },
                    }))
                  }
                >
                  <option value="">همان فونت متن اصلی</option>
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
          <>
            <div className="panel-section">
              <h4>تنظیمات صفحه جلد</h4>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={cover.enabled}
                  onChange={(e) => onUpdateCover({ enabled: e.target.checked })}
                />
                <span>درج صفحه جلد مستقل در ابتدای سند</span>
              </label>

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={Boolean(cover.fullImageOnly)}
                  onChange={(e) => onUpdateCover({ fullImageOnly: e.target.checked })}
                />
                <span>جلد تمام‌تصویر بدون متن اضافه (الگوی کتاب استارتاپ‌لب)</span>
              </label>

              <div className="field">
                <label>عنوان کتاب / پایان‌نامه</label>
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
                <label>نویسنده / نگارنده</label>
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
                  <label>سال / ماه دفاع</label>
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
                <span>{cover.coverImagePath ? 'تغییر تصویر جلد / لوگو' : 'آپلود تصویر جلد یا لوگو دانشگاه'}</span>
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

            <div className="panel-section">
              <h4>صفحات مقدماتی (Front Matter — اختیاری)</h4>
              <div className="field">
                <label>صفحه شناسنامه / کپی‌رایت</label>
                <textarea
                  rows={2}
                  placeholder="مثلاً: کلیه حقوق برای مؤلف محفوظ است. شابک: ..."
                  value={frontMatter?.copyrightText || ''}
                  onChange={(e) => onUpdateFrontMatter({ copyrightText: e.target.value })}
                />
              </div>
              <div className="field">
                <label>تقدیم‌نامه</label>
                <input
                  type="text"
                  placeholder="مثلاً: تقدیم به خانواده عزیزم..."
                  value={frontMatter?.dedication || ''}
                  onChange={(e) => onUpdateFrontMatter({ dedication: e.target.value })}
                />
              </div>
              <div className="field">
                <label>چکیده فارسی (Abstract)</label>
                <textarea
                  rows={3}
                  placeholder="خلاصه پژوهش یا کتاب..."
                  value={frontMatter?.abstract || ''}
                  onChange={(e) => onUpdateFrontMatter({ abstract: e.target.value })}
                />
              </div>
              <div className="field">
                <label>کلیدواژه‌ها (Keywords)</label>
                <input
                  type="text"
                  placeholder="صفحه‌آرایی؛ نشر الکترونیک؛ Markdown"
                  value={frontMatter?.keywords || ''}
                  onChange={(e) => onUpdateFrontMatter({ keywords: e.target.value })}
                />
              </div>
              <div className="field">
                <label>شناسنامه تیم ترجمه/ویراست در انتهای فهرست (استارتاپ‌لب)</label>
                <textarea
                  rows={2}
                  placeholder="تهیه، ویراست و صفحه‌آرایی: ...&#10;وب‌سایت: ..."
                  value={frontMatter?.tocColophon || ''}
                  onChange={(e) => onUpdateFrontMatter({ tocColophon: e.target.value })}
                />
              </div>
            </div>

            <div className="panel-section">
              <h4>صفحات رسمی پایان‌نامه (الگوی علوم پزشکی البرز)</h4>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={Boolean(thesis?.enabled)}
                  onChange={(e) => onUpdateThesis({ enabled: e.target.checked })}
                />
                <span>فعال‌سازی ساختار رسمی پایان‌نامه دانشگاهی</span>
              </label>

              {thesis?.enabled && (
                <>
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={Boolean(thesis.includeBismillah)}
                      onChange={(e) => onUpdateThesis({ includeBismillah: e.target.checked })}
                    />
                    <span>درج صفحه «بسم الله الرحمن الرحیم»</span>
                  </label>

                  <div className="field-row">
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => bismillahImgInputRef.current?.click()}
                    >
                      <Upload size={12} />
                      <span>
                        {thesis.bismillahImagePath ? 'تغییر خطاطی بسم‌الله' : 'آپلود خطاطی بسم‌الله'}
                      </span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => signatureImgInputRef.current?.click()}
                    >
                      <Upload size={12} />
                      <span>
                        {thesis.signatureImagePath ? 'تغییر تصویر امضا' : 'آپلود امضای دانشجو'}
                      </span>
                    </button>
                  </div>
                  {(thesis.bismillahImagePath || thesis.signatureImagePath) && (
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', fontSize: 11 }}>
                      {thesis.bismillahImagePath && (
                        <span className="preset-badge" style={{ background: '#f0fdf4', color: '#166534' }}>
                          ✓ بسم‌الله آپلود شد
                          <button
                            type="button"
                            style={{ marginInlineStart: 4, border: 'none', background: 'none', cursor: 'pointer', color: '#dc2626' }}
                            onClick={() => onUpdateThesis({ bismillahImagePath: undefined })}
                          >
                            ×
                          </button>
                        </span>
                      )}
                      {thesis.signatureImagePath && (
                        <span className="preset-badge" style={{ background: '#f0fdf4', color: '#166534' }}>
                          ✓ امضا آپلود شد
                          <button
                            type="button"
                            style={{ marginInlineStart: 4, border: 'none', background: 'none', cursor: 'pointer', color: '#dc2626' }}
                            onClick={() => onUpdateThesis({ signatureImagePath: undefined })}
                          >
                            ×
                          </button>
                        </span>
                      )}
                    </div>
                  )}
                  <input
                    ref={bismillahImgInputRef}
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (file) await onUploadThesisAsset(file, 'bismillah');
                      e.target.value = '';
                    }}
                  />
                  <input
                    ref={signatureImgInputRef}
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (file) await onUploadThesisAsset(file, 'signature');
                      e.target.value = '';
                    }}
                  />

                  <div className="field-row">
                    <div className="field">
                      <label>نام دانشگاه</label>
                      <input
                        type="text"
                        placeholder="دانشگاه علوم پزشکی البرز"
                        value={thesis.university || ''}
                        onChange={(e) => onUpdateThesis({ university: e.target.value })}
                      />
                    </div>
                    <div className="field">
                      <label>دانشکده</label>
                      <input
                        type="text"
                        placeholder="دانشکده داروسازی"
                        value={thesis.faculty || ''}
                        onChange={(e) => onUpdateThesis({ faculty: e.target.value })}
                      />
                    </div>
                  </div>

                  <div className="field-row">
                    <div className="field">
                      <label>مقطع / رشته</label>
                      <input
                        type="text"
                        placeholder="پایان‌نامه جهت اخذ دکتری عمومی..."
                        value={thesis.degree || ''}
                        onChange={(e) => onUpdateThesis({ degree: e.target.value })}
                      />
                    </div>
                    <div className="field">
                      <label>شماره ثبت پایان‌نامه</label>
                      <input
                        type="text"
                        placeholder="۷۷۶۴"
                        value={thesis.registerNumber || ''}
                        onChange={(e) => onUpdateThesis({ registerNumber: e.target.value })}
                      />
                    </div>
                  </div>

                  <div className="field-row">
                    <div className="field">
                      <label>استاد راهنما</label>
                      <input
                        type="text"
                        value={thesis.supervisor || ''}
                        onChange={(e) => onUpdateThesis({ supervisor: e.target.value })}
                      />
                    </div>
                    <div className="field">
                      <label>استاد مشاور</label>
                      <input
                        type="text"
                        value={thesis.advisor || ''}
                        onChange={(e) => onUpdateThesis({ advisor: e.target.value })}
                      />
                    </div>
                  </div>

                  <div className="field">
                    <label>اظهارنامه دانشجو</label>
                    <textarea
                      rows={2}
                      value={thesis.declarationText || ''}
                      onChange={(e) => onUpdateThesis({ declarationText: e.target.value })}
                    />
                  </div>

                  <div className="field">
                    <label>حق چاپ و مالکیت معنوی</label>
                    <textarea
                      rows={2}
                      value={thesis.copyrightRulesText || ''}
                      onChange={(e) => onUpdateThesis({ copyrightRulesText: e.target.value })}
                    />
                  </div>

                  <div className="field">
                    <label>سپاسگزاری</label>
                    <textarea
                      rows={2}
                      value={thesis.acknowledgements || ''}
                      onChange={(e) => onUpdateThesis({ acknowledgements: e.target.value })}
                    />
                  </div>

                  <div className="field">
                    <label>جدول اختصارات (هر سطر: نماد | توضیح)</label>
                    <textarea
                      rows={3}
                      dir="ltr"
                      placeholder="MIC | Minimum Inhibitory Concentration&#10;MBC | Minimum Bactericidal Concentration"
                      value={thesis.abbreviations || ''}
                      onChange={(e) => onUpdateThesis({ abbreviations: e.target.value })}
                    />
                  </div>

                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={Boolean(thesis.includeListOfTables)}
                      onChange={(e) => onUpdateThesis({ includeListOfTables: e.target.checked })}
                    />
                    <span>درج خودکار فهرست جداول (LOT)</span>
                  </label>

                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={Boolean(thesis.includeListOfFigures)}
                      onChange={(e) => onUpdateThesis({ includeListOfFigures: e.target.checked })}
                    />
                    <span>درج خودکار فهرست شکل‌ها (LOF)</span>
                  </label>

                  <div className="field">
                    <label>چکیده انگلیسی انتهای پایان‌نامه (English Abstract)</label>
                    <textarea
                      rows={3}
                      dir="ltr"
                      value={thesis.englishAbstract || ''}
                      onChange={(e) => onUpdateThesis({ englishAbstract: e.target.value })}
                    />
                  </div>

                  <div className="field">
                    <label>English Keywords</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={thesis.englishKeywords || ''}
                      onChange={(e) => onUpdateThesis({ englishKeywords: e.target.value })}
                    />
                  </div>

                  <div className="field">
                    <label>English Declaration</label>
                    <textarea
                      rows={2}
                      dir="ltr"
                      value={thesis.englishDeclaration || ''}
                      onChange={(e) => onUpdateThesis({ englishDeclaration: e.target.value })}
                    />
                  </div>

                  <div className="field">
                    <label>English Title (صفحه عنوان انگلیسی)</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={thesis.englishTitle || ''}
                      onChange={(e) => onUpdateThesis({ englishTitle: e.target.value })}
                    />
                  </div>

                  <div className="field-row">
                    <div className="field">
                      <label>English University</label>
                      <input
                        type="text"
                        dir="ltr"
                        value={thesis.englishUniversity || ''}
                        onChange={(e) => onUpdateThesis({ englishUniversity: e.target.value })}
                      />
                    </div>
                    <div className="field">
                      <label>English Author</label>
                      <input
                        type="text"
                        dir="ltr"
                        value={thesis.englishAuthor || ''}
                        onChange={(e) => onUpdateThesis({ englishAuthor: e.target.value })}
                      />
                    </div>
                  </div>
                </>
              )}
            </div>
          </>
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
                  <option value="vancouver">Vancouver (1)</option>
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
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => bibFileInputRef.current?.click()}
              >
                <Upload size={13} />
                <span>ورود فایل منابع (.bib یا CSL-JSON)</span>
              </button>
              <input
                ref={bibFileInputRef}
                type="file"
                accept=".bib,.json"
                style={{ display: 'none' }}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (file) await handleImportBibOrCsl(file);
                  e.target.value = '';
                }}
              />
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
                  <div style={{ display: 'flex', gap: 4 }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      title="استناد درون‌متنی [@key]"
                      onClick={() => onInsertIntoEditor(`[@${entry.key}]`)}
                    >
                      پرانتزی
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      title="استناد روایی @key"
                      onClick={() => onInsertIntoEditor(`@${entry.key}`)}
                    >
                      روایی
                    </button>
                  </div>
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
