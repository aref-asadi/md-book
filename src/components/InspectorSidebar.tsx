import React, { useMemo, useRef, useState } from 'react';
import {
  BookText,
  CheckCircle2,
  ClipboardCopy,
  Download,
  FileCode2,
  FileText,
  FileUp,
  Image as ImageIcon,
  RefreshCw,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  BookProject,
  BookStyleConfig,
  CitationStyle,
  FontAsset,
  PageNumberFormat,
  TableStyleVariant,
  TypographyPreset,
} from '../types/book';
import type { MediaAsset, ReferenceTemplateAsset } from '../storage/db';
import type { DocxStyleInspectionReport } from '../engine/referenceDocxParser';
import { BUILTIN_PRESETS } from '../presets';
import { cslJsonToBibTeX, parseReferencesSource } from '../engine/citations';
import { getRequiredPresetFonts } from '../services/fontVault';
import { buildAgentPromptForPreset } from '../data/agentGuide';

type TabKey = 'settings' | 'media' | 'citations';

interface InspectorSidebarProps {
  project: BookProject;
  includeToc: boolean;
  onToggleToc: (val: boolean) => void;
  customPresets: TypographyPreset[];
  uploadedFonts: FontAsset[];
  mediaAssets: MediaAsset[];
  referenceTemplate: ReferenceTemplateAsset | null;
  referenceInspectionReport: DocxStyleInspectionReport | null;
  onApplyPreset: (preset: TypographyPreset) => void;
  onUpdateActivePreset: (preset: TypographyPreset) => Promise<void>;
  onResetBuiltinPreset: (id: string) => Promise<void>;
  onSaveCustomPreset: (name: string) => void;
  onDeleteCustomPreset: (id: string) => Promise<void>;
  onExportActivePresetJson: (preset: TypographyPreset) => void;
  onImportPresetJson: (file: File) => Promise<void>;
  onUpdateStyle: (updater: (prev: BookStyleConfig) => BookStyleConfig) => void;
  onUpdateBibtex: (bibtex: string) => void;
  onUploadFont: (file: File, familyOverride?: string) => Promise<void>;
  onDeleteFont: (id: string) => Promise<void>;
  onUploadMedia: (file: File) => Promise<void>;
  onDeleteMedia: (path: string) => Promise<void>;
  onImportMarkdown: (content: string, fileName: string) => void;
  onImportDocx: (file: File) => Promise<void>;
  onUploadReferenceTemplate: (file: File) => Promise<void>;
  onReapplyReferenceTemplate: () => Promise<void>;
  onCreatePresetFromReference: () => Promise<void>;
  onExportReferenceStyleJson: () => Promise<void>;
  onDeleteReferenceTemplate: () => Promise<void>;
  onInsertIntoEditor: (snippet: string) => void;
  onNotify: (msg: string) => void;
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
  onApplyPreset,
  onUpdateActivePreset,
  onResetBuiltinPreset,
  onSaveCustomPreset,
  onDeleteCustomPreset,
  onExportActivePresetJson,
  onImportPresetJson,
  onUpdateStyle,
  onUpdateBibtex,
  onUploadFont,
  onDeleteFont,
  onUploadMedia,
  onDeleteMedia,
  onImportMarkdown,
  onImportDocx,
  onUploadReferenceTemplate,
  onReapplyReferenceTemplate,
  onCreatePresetFromReference,
  onExportReferenceStyleJson,
  onDeleteReferenceTemplate,
  onInsertIntoEditor,
  onNotify,
}) => {
  const [tab, setTab] = useState<TabKey>('settings');
  const [customFontFamily, setCustomFontFamily] = useState('');
  const [quickUploadTargetFamily, setQuickUploadTargetFamily] = useState<string | undefined>(
    undefined
  );
  const [newPresetName, setNewPresetName] = useState('');

  const fontInputRef = useRef<HTMLInputElement>(null);
  const quickFontInputRef = useRef<HTMLInputElement>(null);
  const mediaInputRef = useRef<HTMLInputElement>(null);
  const mdInputRef = useRef<HTMLInputElement>(null);
  const docxImportInputRef = useRef<HTMLInputElement>(null);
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

  const isActiveBuiltin = builtinIds.has(activePresetObj.id);
  const isActiveModifiedBuiltin = isActiveBuiltin && overrideMap.has(activePresetObj.id);
  const isActivePureCustom = !isActiveBuiltin;

  const distinctFontFamilies = Array.from(
    new Set([
      ...uploadedFonts.map((f) => f.family),
      'B Nazanin',
      'B Mitra',
      'B Titr',
      'B Zar',
      'Vazirmatn',
      'Times New Roman',
      'Aptos',
      'Georgia',
      'Consolas',
    ])
  );

  const bibEntries = useMemo(() => parseReferencesSource(project.bibtex), [project.bibtex]);
  const { style } = project;

  const requiredFontStatuses = useMemo(
    () => getRequiredPresetFonts(style, uploadedFonts),
    [style, uploadedFonts]
  );
  const missingFontCount = requiredFontStatuses.filter(
    (f) => !f.isUploaded && !f.isSystemOrWebDefault
  ).length;

  const handleImportBibOrCsl = async (file: File) => {
    const text = await file.text();
    try {
      if (file.name.toLowerCase().endsWith('.json')) {
        // Validate JSON before storing; store clean pretty JSON directly
        const parsed = JSON.parse(text);
        cslJsonToBibTeX(text);
        onUpdateBibtex(JSON.stringify(parsed, null, 2));
        onNotify(`فایل منابع «${file.name}» بارگذاری شد.`);
      } else {
        onUpdateBibtex([project.bibtex.trim(), text.trim()].filter(Boolean).join('\n\n'));
        onNotify(`فایل BibTeX «${file.name}» اضافه شد.`);
      }
    } catch {
      alert('فرمت فایل منابع معتبر نیست (لطفاً فایل JSON یا BibTeX معتبر انتخاب کنید).');
    }
  };

  const handleCopyAgentGuide = async () => {
    const promptText = buildAgentPromptForPreset(
      activePresetObj.id,
      activePresetObj.localizedName
    );
    try {
      await navigator.clipboard.writeText(promptText);
      onNotify(`دستورالعمل ایجنت برای «${activePresetObj.localizedName}» کپی شد.`);
    } catch {
      onNotify('امکان دسترسی به کلیپ‌بورد نبود.');
    }
  };

  const handleCopyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onNotify(`«${label}» کپی شد.`);
    } catch {
      onInsertIntoEditor(text);
    }
  };

  return (
    <aside className="inspector">
      <nav className="inspector-rail" aria-label="پنل ابزارها">
        <button
          type="button"
          className={`rail-tab ${tab === 'settings' ? 'active' : ''}`}
          title="پریست، فونت و فایل‌ها"
          onClick={() => setTab('settings')}
        >
          <SlidersHorizontal size={17} />
          <span>تنظیمات</span>
          {missingFontCount > 0 && <span className="rail-dot" title="فونت بارگذاری‌نشده" />}
        </button>

        <button
          type="button"
          className={`rail-tab ${tab === 'media' ? 'active' : ''}`}
          title="کتابخانه تصاویر (جلد، لوگو، امضا، شکل‌ها)"
          onClick={() => setTab('media')}
        >
          <ImageIcon size={17} />
          <span>تصاویر</span>
        </button>

        <button
          type="button"
          className={`rail-tab ${tab === 'citations' ? 'active' : ''}`}
          title="مدیریت منابع (JSON / BibTeX)"
          onClick={() => setTab('citations')}
        >
          <BookText size={17} />
          <span>منابع</span>
        </button>
      </nav>

      <div className="inspector-body">
        {tab === 'settings' && (
          <>
            {/* 1. Compact Preset Selector */}
            <div className="panel-section">
              <div className="section-header-row">
                <h4>پریست صفحه‌آرایی</h4>
                <span className="preset-badge">
                  {activePresetObj.category === 'book' ? 'کتابی' : 'علمی'}
                </span>
              </div>

              <select
                className="preset-select"
                value={activePresetObj.id}
                onChange={(e) => {
                  const found = allPresets.find((p) => p.id === e.target.value);
                  if (found) onApplyPreset(found);
                }}
              >
                {allPresets.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.localizedName}
                    {overrideMap.has(p.id) && builtinIds.has(p.id) ? ' (ویرایش‌شده)' : ''}
                  </option>
                ))}
              </select>

              <p className="preset-card-desc">{activePresetObj.description}</p>

              <button
                type="button"
                className="btn btn-primary"
                onClick={handleCopyAgentGuide}
                title="کپی دستورالعمل کامل تولید Markdown استاندارد برای هوش مصنوعی / ایجنت"
              >
                <ClipboardCopy size={14} />
                <span>کپی دستورالعمل ایجنت برای این پریست</span>
              </button>

              <div className="field-row">
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() =>
                    onUpdateActivePreset({
                      ...activePresetObj,
                      config: structuredClone(style),
                    })
                  }
                >
                  <Save size={12} />
                  <span>ذخیره روی پریست</span>
                </button>
                {isActiveModifiedBuiltin ? (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onResetBuiltinPreset(activePresetObj.id)}
                  >
                    <RotateCcw size={12} />
                    <span>بازنشانی پیش‌فرض</span>
                  </button>
                ) : isActivePureCustom ? (
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={() => onDeleteCustomPreset(activePresetObj.id)}
                  >
                    <Trash2 size={12} />
                    <span>حذف پریست</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() =>
                      onExportActivePresetJson({
                        ...activePresetObj,
                        config: structuredClone(style),
                      })
                    }
                  >
                    <Download size={12} />
                    <span>خروجی JSON</span>
                  </button>
                )}
              </div>

              <div className="field-row">
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => presetJsonInputRef.current?.click()}
                >
                  <Upload size={12} />
                  <span>ورود پریست JSON</span>
                </button>
                {(isActiveModifiedBuiltin || isActivePureCustom) && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() =>
                      onExportActivePresetJson({
                        ...activePresetObj,
                        config: structuredClone(style),
                      })
                    }
                  >
                    <Download size={12} />
                    <span>خروجی JSON</span>
                  </button>
                )}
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

            {/* 2. Import Content Files (MD & Word moved here from toolbar) */}
            <div className="panel-section">
              <h4>ورود متن (Markdown / Word)</h4>
              <div className="field-row">
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => mdInputRef.current?.click()}
                >
                  <FileUp size={13} />
                  <span>ورود فایل MD</span>
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => docxImportInputRef.current?.click()}
                >
                  <FileText size={13} />
                  <span>ورود فایل Word</span>
                </button>
              </div>
              <input
                ref={mdInputRef}
                type="file"
                accept=".md,.markdown,.txt"
                style={{ display: 'none' }}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    const text = await file.text();
                    onImportMarkdown(text, file.name);
                  }
                  e.target.value = '';
                }}
              />
              <input
                ref={docxImportInputRef}
                type="file"
                accept=".docx"
                style={{ display: 'none' }}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (file) await onImportDocx(file);
                  e.target.value = '';
                }}
              />
            </div>

            {/* 3. Merged Fonts Section (Collapsible, auto-open if fonts missing) */}
            <details className="panel-details" open={missingFontCount > 0}>
              <summary>
                <span>
                  فونت‌ها و جاسازی در Word
                  {missingFontCount > 0 && (
                    <span className="summary-alert"> ({missingFontCount} مفقود)</span>
                  )}
                </span>
              </summary>
              <div className="details-body">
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
                          gap: 6,
                        }}
                      >
                        <div>
                          <strong>{rf.family}</strong>{' '}
                          <span style={{ opacity: 0.8, fontSize: 10.5 }}>
                            ({rf.roles.join('، ')})
                          </span>
                          {rf.isUploaded && !isWoffOnly && (
                            <div style={{ fontSize: 10.5 }}>
                              <CheckCircle2
                                size={11}
                                style={{ verticalAlign: 'middle', marginInlineEnd: 3 }}
                              />
                              آماده جاسازی
                            </div>
                          )}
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
                            <Upload size={11} />
                            <span>آپلود</span>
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
                    if (file) await onUploadFont(file, quickUploadTargetFamily);
                    setQuickUploadTargetFamily(undefined);
                    e.target.value = '';
                  }}
                />

                <div className="field-row">
                  <div className="field">
                    <label>متن اصلی</label>
                    <select
                      value={style.fonts.body}
                      onChange={(e) =>
                        onUpdateStyle((s) => ({
                          ...s,
                          fonts: { ...s.fonts, body: e.target.value },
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
                  <div className="field">
                    <label>تیترها</label>
                    <select
                      value={style.fonts.heading}
                      onChange={(e) =>
                        onUpdateStyle((s) => ({
                          ...s,
                          fonts: { ...s.fonts, heading: e.target.value },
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

                <div className="field-row">
                  <div className="field">
                    <label>لاتین درون متن</label>
                    <select
                      value={style.fonts.latinFallback || ''}
                      onChange={(e) =>
                        onUpdateStyle((s) => ({
                          ...s,
                          fonts: { ...s.fonts, latinFallback: e.target.value || undefined },
                        }))
                      }
                    >
                      <option value="">همان متن اصلی</option>
                      {distinctFontFamilies.map((fam) => (
                        <option key={fam} value={fam}>
                          {fam}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label>پانوشت</label>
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

                <div className="field-row">
                  <input
                    type="text"
                    placeholder="نام فونت (اختیاری)"
                    value={customFontFamily}
                    onChange={(e) => setCustomFontFamily(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => fontInputRef.current?.click()}
                  >
                    <Upload size={12} />
                    <span>آپلود TTF/OTF</span>
                  </button>
                </div>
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

                {uploadedFonts.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {uploadedFonts.map((f) => (
                      <div key={f.id} className="list-item-card">
                        <span style={{ fontSize: 11.5 }}>
                          <strong>{f.family}</strong> ({f.format.toUpperCase()})
                        </span>
                        <button
                          type="button"
                          className="btn btn-sm btn-danger"
                          onClick={() => onDeleteFont(f.id)}
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </details>

            {/* 4. Page Numbering, Geometry & Typography (Collapsible) */}
            <details className="panel-details">
              <summary>
                <span>شماره‌گذاری صفحات، ابعاد و تایپوگرافی</span>
              </summary>
              <div className="details-body">
                <div className="field-row">
                  <div className="field">
                    <label>شماره‌گذاری مقدمات</label>
                    <select
                      value={style.headerFooter.frontMatterNumberFormat}
                      onChange={(e) =>
                        onUpdateStyle((s) => ({
                          ...s,
                          headerFooter: {
                            ...s.headerFooter,
                            frontMatterNumberFormat: e.target.value as PageNumberFormat,
                          },
                        }))
                      }
                    >
                      <option value="persianAlpha">حروفی فارسی (الف، ب، ج)</option>
                      <option value="lowerRoman">رومی (i, ii, iii)</option>
                      <option value="decimal">عددی (۱، ۲، ۳)</option>
                      <option value="none">بدون شماره</option>
                    </select>
                  </div>
                  <div className="field">
                    <label>محل شماره صفحه</label>
                    <select
                      value={style.headerFooter.pageNumberPosition}
                      onChange={(e) =>
                        onUpdateStyle((s) => ({
                          ...s,
                          headerFooter: {
                            ...s.headerFooter,
                            pageNumberPosition: e.target.value as
                              | 'footerCenter'
                              | 'footerOuter'
                              | 'headerOuter',
                          },
                        }))
                      }
                    >
                      <option value="footerCenter">پایین وسط</option>
                      <option value="footerOuter">پایین گوشه بیرونی</option>
                      <option value="headerOuter">بالا گوشه بیرونی</option>
                    </select>
                  </div>
                </div>

                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={style.headerFooter.showPageNumbers}
                    onChange={(e) =>
                      onUpdateStyle((s) => ({
                        ...s,
                        headerFooter: { ...s.headerFooter, showPageNumbers: e.target.checked },
                      }))
                    }
                  />
                  <span>نمایش شماره صفحه در متن اصلی (شروع از ۱)</span>
                </label>

                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={includeToc}
                    onChange={(e) => onToggleToc(e.target.checked)}
                  />
                  <span>درج فهرست مطالب خودکار (TOC)</span>
                </label>

                <div className="field-row">
                  <div className="field">
                    <label>عرض (mm)</label>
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
                    <label>ارتفاع (mm)</label>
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
                    <label>حاشیه بالا / پایین</label>
                    <div className="field-row">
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
                      <input
                        type="number"
                        value={style.page.marginsMm.bottom}
                        onChange={(e) =>
                          onUpdateStyle((s) => ({
                            ...s,
                            page: {
                              ...s.page,
                              marginsMm: {
                                ...s.page.marginsMm,
                                bottom: Number(e.target.value) || 20,
                              },
                            },
                          }))
                        }
                      />
                    </div>
                  </div>
                  <div className="field">
                    <label>داخلی / خارجی</label>
                    <div className="field-row">
                      <input
                        type="number"
                        value={style.page.marginsMm.inner}
                        onChange={(e) =>
                          onUpdateStyle((s) => ({
                            ...s,
                            page: {
                              ...s.page,
                              marginsMm: {
                                ...s.page.marginsMm,
                                inner: Number(e.target.value) || 25,
                              },
                            },
                          }))
                        }
                      />
                      <input
                        type="number"
                        value={style.page.marginsMm.outer}
                        onChange={(e) =>
                          onUpdateStyle((s) => ({
                            ...s,
                            page: {
                              ...s.page,
                              marginsMm: {
                                ...s.page.marginsMm,
                                outer: Number(e.target.value) || 20,
                              },
                            },
                          }))
                        }
                      />
                    </div>
                  </div>
                </div>

                <div className="field-row">
                  <div className="field">
                    <label>متن (pt)</label>
                    <input
                      type="number"
                      step="0.5"
                      value={style.body.fontSizePt}
                      onChange={(e) =>
                        onUpdateStyle((s) => ({
                          ...s,
                          body: { ...s.body, fontSizePt: Number(e.target.value) || 12 },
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
                      step="0.5"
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
                    <label>سبک جدول‌ها</label>
                    <select
                      value={style.tableStyle ?? 'grid'}
                      onChange={(e) =>
                        onUpdateStyle((s) => ({
                          ...s,
                          tableStyle: e.target.value as TableStyleVariant,
                        }))
                      }
                    >
                      <option value="grid">شبکه‌ای کامل</option>
                      <option value="academic">سه‌خطی (بدون خط عمودی)</option>
                      <option value="darkHeader">سرستون تیره</option>
                    </select>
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
                  <span>حاشیه آینه‌ای (Mirror Margins)</span>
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
                  <span>شماره‌گذاری خودکار تیترها</span>
                </label>

                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={Boolean(style.editorial.chapterTitleOnSeparatePage)}
                    onChange={(e) =>
                      onUpdateStyle((s) => ({
                        ...s,
                        editorial: {
                          ...s.editorial,
                          chapterTitleOnSeparatePage: e.target.checked,
                        },
                      }))
                    }
                  />
                  <span>صفحه مستقل عنوان فصل</span>
                </label>

                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={Boolean(style.editorial.chapterPrefixedCaptions)}
                    onChange={(e) =>
                      onUpdateStyle((s) => ({
                        ...s,
                        editorial: {
                          ...s.editorial,
                          chapterPrefixedCaptions: e.target.checked,
                        },
                      }))
                    }
                  />
                  <span>شماره‌گذاری فصلی جداول/اشکال (جدول ۱-۱)</span>
                </label>

                <div className="field-row" style={{ marginTop: 4 }}>
                  <input
                    type="text"
                    placeholder="ذخیره به عنوان پریست جدید..."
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
                    ذخیره کپی
                  </button>
                </div>
              </div>
            </details>

            {/* 5. Word Style Extractor (Collapsible) */}
            <details className="panel-details">
              <summary>
                <span>استخراج‌گر استایل از فایل Word (.docx)</span>
              </summary>
              <div className="details-body">
                {referenceTemplate ? (
                  <>
                    <div className="list-item-card">
                      <div style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        <FileCode2
                          size={13}
                          style={{ verticalAlign: 'middle', marginInlineEnd: 4 }}
                        />
                        <strong>{referenceTemplate.fileName}</strong>
                      </div>
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        onClick={onDeleteReferenceTemplate}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                    <div className="field-row">
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        onClick={onReapplyReferenceTemplate}
                      >
                        <RefreshCw size={12} />
                        <span>اعمال</span>
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={onCreatePresetFromReference}
                      >
                        <Sparkles size={12} />
                        <span>ساخت پریست</span>
                      </button>
                    </div>
                    <div className="field-row">
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={onExportReferenceStyleJson}
                      >
                        <Download size={12} />
                        <span>خروجی JSON</span>
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => refDocxInputRef.current?.click()}
                      >
                        <Upload size={12} />
                        <span>تعویض فایل</span>
                      </button>
                    </div>

                    {referenceInspectionReport && (
                      <div className="style-inspector-card">
                        <div className="style-inspector-title">استایل‌های استخراج‌شده</div>
                        <div className="style-inspector-grid">
                          <span>قطع:</span>
                          <strong>
                            {referenceInspectionReport.widthMm}×{referenceInspectionReport.heightMm}
                            mm
                          </strong>
                          <span>متن:</span>
                          <strong>
                            {referenceInspectionReport.bodyFont} (
                            {referenceInspectionReport.bodySizePt}pt)
                          </strong>
                          <span>تیترها:</span>
                          <strong>
                            {referenceInspectionReport.headingFont} (
                            {referenceInspectionReport.headingSizesPt.h1}/
                            {referenceInspectionReport.headingSizesPt.h2}/
                            {referenceInspectionReport.headingSizesPt.h3}pt)
                          </strong>
                        </div>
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
                    <span>آپلود فایل Word (.docx) برای استخراج استایل</span>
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
            </details>
          </>
        )}

        {tab === 'media' && (
          <div className="panel-section">
            <h4>کتابخانه تصاویر ({mediaAssets.length})</h4>
            <p className="preset-card-desc">
              تصاویر شکل‌ها، جلد، لوگو، خطاطی بسم‌الله یا امضا را اینجا آپلود کنید و مسیر آن را در Markdown یا YAML Frontmatter قرار دهید.
            </p>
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
                if (file) await onUploadMedia(file);
                e.target.value = '';
              }}
            />

            {mediaAssets.map((m) => (
              <div key={m.path} className="list-item-card">
                <div style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  <strong>{m.fileName}</strong>
                  <div style={{ fontSize: 10.5, color: '#64748b' }} dir="ltr">
                    {m.path} ({m.width}×{m.height})
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    title="کپی مسیر برای Frontmatter"
                    onClick={() => handleCopyText(m.path, m.path)}
                  >
                    مسیر
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    title="درج تصویر در متن Markdown"
                    onClick={() => onInsertIntoEditor(`\n![${m.fileName}](${m.path})\n`)}
                  >
                    درج
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={() => onDeleteMedia(m.path)}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === 'citations' && (
          <>
            <div className="panel-section">
              <h4>تنظیمات منابع (JSON / BibTeX)</h4>
              <div className="field-row">
                <div className="field">
                  <label>سبک استناد</label>
                  <select
                    value={style.citations.style}
                    onChange={(e) =>
                      onUpdateStyle((s) => ({
                        ...s,
                        citations: { ...s.citations, style: e.target.value as CitationStyle },
                      }))
                    }
                  >
                    <option value="vancouver">Vancouver (1)</option>
                    <option value="persian-book">کتابی فارسی</option>
                    <option value="persian-academic">علمی فارسی</option>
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

              <button
                type="button"
                className="btn btn-primary"
                onClick={() => bibFileInputRef.current?.click()}
              >
                <Upload size={14} />
                <span>آپلود فایل منابع (.json یا .bib)</span>
              </button>
              <input
                ref={bibFileInputRef}
                type="file"
                accept=".json,.bib"
                style={{ display: 'none' }}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (file) await handleImportBibOrCsl(file);
                  e.target.value = '';
                }}
              />

              <div className="field">
                <label>رشته JSON (یا BibTeX) منابع — همچنین می‌توانید بلوک ```references را مستقیم در Markdown قرار دهید</label>
                <textarea
                  rows={10}
                  dir="ltr"
                  placeholder={'[\n  {\n    "key": "smith2024",\n    "type": "article",\n    "author": "Smith, John",\n    "title": "Sample Study",\n    "journal": "Nature",\n    "year": "2024"\n  }\n]'}
                  value={project.bibtex}
                  onChange={(e) => onUpdateBibtex(e.target.value)}
                />
              </div>
            </div>

            {bibEntries.length > 0 && (
              <div className="panel-section">
                <h4>منابع شناسایی‌شده ({bibEntries.length})</h4>
                {bibEntries.map((entry) => (
                  <div key={entry.key} className="list-item-card">
                    <div style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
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
                      درج
                    </button>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </aside>
  );
};
