import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  BookOpen,
  Download,
  FolderInput,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Trash2,
} from 'lucide-react';
import type {
  BookProject,
  BookStyleConfig,
  FontAsset,
  FrontMatterConfig,
  ThesisConfig,
  TypographyPreset,
} from './types/book';
import {
  deleteCustomPreset,
  deleteProject,
  deleteReferenceTemplate,
  getReferenceTemplate,
  listCustomPresets,
  listProjects,
  saveCustomPreset,
  saveProject,
  saveReferenceTemplate,
  type MediaAsset,
  type ReferenceTemplateAsset,
} from './storage/db';
import {
  deleteCustomFont,
  getRequiredPresetFonts,
  hydrateFontVault,
  listCustomFonts,
  uploadCustomFont,
} from './services/fontVault';
import { deleteMediaAsset, listMediaAssets, uploadMediaFile } from './services/mediaVault';
import { createDefaultProject } from './data/defaultProject';
import { runPreflightChecks } from './engine/preflight';
import { compileProjectToDocx } from './engine/docxCompiler';
import { importDocxToMarkdown } from './engine/docxImporter';
import {
  applyReferenceDocxToStyle,
  type DocxStyleInspectionReport,
} from './engine/referenceDocxParser';
import { buildPresetJsonBlob, parsePresetJson } from './services/presetTransfer';
import { exportProjectZip, importProjectZip } from './services/projectArchive';
import { parseFrontmatter } from './engine/mathAndFrontmatter';
import { BUILTIN_PRESETS } from './presets';
import { EditorToolbar } from './components/EditorToolbar';
import { MarkdownEditor, type MarkdownEditorHandle } from './components/MarkdownEditor';
import { DocumentOutline, type OutlineItem } from './components/DocumentOutline';
import { BookPreview } from './components/BookPreview';
import { InspectorSidebar } from './components/InspectorSidebar';

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export const App: React.FC = () => {
  const [projects, setProjects] = useState<BookProject[]>([]);
  const [project, setProject] = useState<BookProject>(() => createDefaultProject());
  const [includeToc, setIncludeToc] = useState(true);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [showOutline, setShowOutline] = useState(false);
  const [uploadedFonts, setUploadedFonts] = useState<FontAsset[]>([]);
  const [mediaAssets, setMediaAssets] = useState<MediaAsset[]>([]);
  const [customPresets, setCustomPresets] = useState<TypographyPreset[]>([]);
  const [referenceTemplate, setReferenceTemplate] = useState<ReferenceTemplateAsset | null>(null);
  const [referenceInspectionReport, setReferenceInspectionReport] =
    useState<DocxStyleInspectionReport | null>(null);
  const [exporting, setExporting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string>('');

  const editorRef = useRef<MarkdownEditorHandle>(null);
  const zipInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    (async () => {
      const [fonts, media, presets, savedProjects, refTpl] = await Promise.all([
        hydrateFontVault(),
        listMediaAssets(),
        listCustomPresets(),
        listProjects(),
        getReferenceTemplate(),
      ]);
      setUploadedFonts(fonts);
      setMediaAssets(media);
      setCustomPresets(presets);
      setReferenceTemplate(refTpl ?? null);

      let activeProj: BookProject;
      if (savedProjects.length > 0) {
        setProjects(savedProjects);
        activeProj = savedProjects[0];
        setProject(activeProj);
      } else {
        activeProj = createDefaultProject();
        await saveProject(activeProj);
        setProjects([activeProj]);
        setProject(activeProj);
      }

      if (refTpl) {
        try {
          const { report } = await applyReferenceDocxToStyle(refTpl.buffer, activeProj.style);
          setReferenceInspectionReport(report);
        } catch {
          // ignore corrupted stored template
        }
      }
    })();
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      saveProject(project)
        .then(() => {
          setProjects((prev) => {
            const exists = prev.some((p) => p.id === project.id);
            return exists
              ? prev.map((p) => (p.id === project.id ? project : p))
              : [project, ...prev];
          });
        })
        .catch((err) => console.error('Autosave failed:', err));
    }, 500);
    return () => clearTimeout(timer);
  }, [project]);

  const preflightIssues = useMemo(
    () => runPreflightChecks(project, mediaAssets, uploadedFonts),
    [project, mediaAssets, uploadedFonts]
  );

  const docStats = useMemo(() => {
    const clean = project.markdown.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '').trim();
    const words = clean ? clean.split(/\s+/).length : 0;
    const chars = clean.length;
    const usableW = Math.max(
      60,
      project.style.page.widthMm -
        project.style.page.marginsMm.inner -
        project.style.page.marginsMm.outer
    );
    const usableH = Math.max(
      80,
      project.style.page.heightMm -
        project.style.page.marginsMm.top -
        project.style.page.marginsMm.bottom
    );
    const areaFactor = (usableW * usableH) / (122 * 185);
    const fontScale = Math.pow(12 / Math.max(8, project.style.body.fontSizePt), 1.6);
    const wordsPerPage = Math.max(120, Math.round(290 * areaFactor * fontScale));
    const estPages = Math.max(1, Math.ceil(words / wordsPerPage));
    const missingFonts = getRequiredPresetFonts(project.style, uploadedFonts).filter(
      (f) => !f.isUploaded && !f.isSystemOrWebDefault
    ).length;

    return { words, chars, estPages, missingFonts };
  }, [project.markdown, project.style, uploadedFonts]);

  const insertSnippetAtCursor = (before: string, after = '', placeholder = '') => {
    if (editorRef.current) {
      editorRef.current.insertSnippet(before, after, placeholder);
    } else {
      setProject((p) => ({ ...p, markdown: p.markdown + before + placeholder + after }));
    }
  };

  const handleJumpToOutlineItem = (item: OutlineItem) => {
    editorRef.current?.scrollToLine(item.lineNumber);
    if (item.previewHeadingIndex >= 0) {
      const headings = document.querySelectorAll('.preview-content h1, .preview-content h2, .preview-content h3, .preview-content h4');
      const target = headings[item.previewHeadingIndex];
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  };

  const handleCreateNewProject = async () => {
    const base = createDefaultProject();
    const fresh: BookProject = {
      ...base,
      id: `book-${Date.now()}`,
      name: `کتاب جدید ${projects.length + 1}`,
      markdown: '# فصل اول\n\nشروع نوشتن کتاب جدید...\n',
      cover: { ...base.cover, title: `کتاب جدید ${projects.length + 1}` },
    };
    await saveProject(fresh);
    setProjects((prev) => [fresh, ...prev]);
    setProject(fresh);
    setStatusMsg('پروژه جدید ایجاد شد.');
  };

  const handleDeleteCurrentProject = async () => {
    if (projects.length <= 1) {
      setStatusMsg('حداقل یک پروژه باید باقی بماند.');
      return;
    }
    await deleteProject(project.id);
    const remaining = projects.filter((p) => p.id !== project.id);
    setProjects(remaining);
    setProject(remaining[0]);
    setStatusMsg('پروژه حذف شد.');
  };

  const handleImportMarkdown = (content: string, fileName: string) => {
    const fm = parseFrontmatter(content);
    const matchedPreset = fm?.preset
      ? BUILTIN_PRESETS.find((pr) => pr.id === fm.preset)
      : undefined;

    setProject((p) => ({
      ...p,
      name: fm?.title || fileName.replace(/\.(md|markdown|txt)$/i, ''),
      markdown: content,
      activePresetId: matchedPreset ? matchedPreset.id : p.activePresetId,
      style: matchedPreset ? structuredClone(matchedPreset.config) : p.style,
      cover: {
        ...p.cover,
        title: fm?.title ?? p.cover.title,
        subtitle: fm?.subtitle ?? p.cover.subtitle,
        author: fm?.author ?? p.cover.author,
        publisher: fm?.publisher ?? p.cover.publisher,
        year: fm?.year ?? p.cover.year,
      },
    }));
    setStatusMsg(`فایل «${fileName}» با موفقیت وارد شد.`);
  };

  const handleImportDocx = async (file: File) => {
    try {
      setStatusMsg('در حال تبدیل متن فایل Word به Markdown...');
      const { markdown, stats } = await importDocxToMarkdown(file);
      const cleanName = file.name.replace(/\.docx$/i, '');
      setProject((p) => ({
        ...p,
        name: cleanName,
        markdown,
        cover: { ...p.cover, title: cleanName },
      }));
      setStatusMsg(
        `فایل «${file.name}» وارد شد (${stats.headings} تیتر، ${stats.paragraphs} پاراگراف، ${stats.tables} جدول، ${stats.footnotes} پانوشت).`
      );
    } catch (err) {
      console.error(err);
      alert(err instanceof Error ? err.message : 'خطا در تبدیل فایل Word به Markdown.');
      setStatusMsg('خطا در خواندن فایل Word (.docx).');
    }
  };

  const handleExportDocx = async () => {
    try {
      setExporting(true);
      setStatusMsg('در حال ساخت فایل Word و جاسازی فونت‌ها...');
      const blob = await compileProjectToDocx(project, mediaAssets, {
        includeToc,
        uploadedFonts,
        referenceTemplate,
      });
      const safeTitle = (project.cover.title || project.name || 'book').replace(/[/\\?%*:|"<>]/g, '-');
      downloadBlob(blob, `${safeTitle}.docx`);
      setStatusMsg('فایل DOCX با موفقیت ساخته و دانلود شد.');
    } catch (err) {
      console.error(err);
      setStatusMsg('خطا در ساخت فایل Word. جزئیات در کنسول ثبت شد.');
    } finally {
      setExporting(false);
    }
  };

  const handleExportZip = async () => {
    const blob = await exportProjectZip(project);
    downloadBlob(blob, `${project.name || 'md-book'}.mdbook.zip`);
    setStatusMsg('بکاپ کامل پروژه (شامل تصاویر و فونت‌ها) ذخیره شد.');
  };

  const handleImportZip = async (file: File) => {
    try {
      const imported = await importProjectZip(file);
      setProject(imported);
      const [fonts, media, allProjs] = await Promise.all([
        listCustomFonts(),
        listMediaAssets(),
        listProjects(),
      ]);
      setUploadedFonts(fonts);
      setMediaAssets(media);
      setProjects(allProjs);
      setStatusMsg('پروژه با موفقیت بازیابی شد.');
    } catch (err) {
      alert(err instanceof Error ? err.message : 'خطا در خواندن فایل ZIP');
    }
  };

  const extractAndApplyReference = async (tpl: ReferenceTemplateAsset) => {
    const { mergedStyle, extractedSummary, report } = await applyReferenceDocxToStyle(
      tpl.buffer,
      project.style
    );
    setProject((p) => ({ ...p, style: mergedStyle }));
    setReferenceInspectionReport(report);
    setStatusMsg(
      extractedSummary.length > 0
        ? `استایل «${tpl.fileName}» استخراج و اعمال شد (${extractedSummary.slice(0, 3).join('، ')}).`
        : `قالب مرجع «${tpl.fileName}» فعال شد.`
    );
    return mergedStyle;
  };

  const handleExportPresetJson = (preset: TypographyPreset) => {
    const blob = buildPresetJsonBlob(preset);
    const safeName = (preset.localizedName || preset.name || 'preset').replace(
      /[/\\?%*:|"<>]/g,
      '-'
    );
    downloadBlob(blob, `${safeName}.mdbook-preset.json`);
    setStatusMsg(`پریست «${preset.localizedName}» به فرمت JSON دانلود شد.`);
  };

  const handleImportPresetJson = async (file: File) => {
    try {
      const text = await file.text();
      const importedPreset = parsePresetJson(text, file.name);
      await saveCustomPreset(importedPreset);
      setCustomPresets(await listCustomPresets());
      setProject((p) => ({
        ...p,
        activePresetId: importedPreset.id,
        style: structuredClone(importedPreset.config),
      }));
      setStatusMsg(`پریست «${importedPreset.localizedName}» وارد و فعال شد.`);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'خطا در خواندن فایل JSON پریست');
    }
  };

  return (
    <div className="studio-shell">
      <header className="topbar">
        <div className="topbar-brand">
          <button
            type="button"
            className="btn btn-sm"
            title={sidebarCollapsed ? 'باز کردن پنل تنظیمات' : 'جمع کردن پنل تنظیمات (حالت تمرکز)'}
            onClick={() => setSidebarCollapsed((c) => !c)}
          >
            {sidebarCollapsed ? <PanelRightOpen size={15} /> : <PanelRightClose size={15} />}
          </button>
          <BookOpen size={20} color="#2563eb" />
          <span>md-book</span>

          <select
            className="project-select"
            value={project.id}
            onChange={(e) => {
              const found = projects.find((p) => p.id === e.target.value);
              if (found) setProject(found);
            }}
            aria-label="انتخاب پروژه"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            className="btn btn-sm"
            title="پروژه کتاب جدید"
            onClick={handleCreateNewProject}
          >
            <Plus size={14} />
          </button>

          {projects.length > 1 && (
            <button
              type="button"
              className="btn btn-sm btn-danger"
              title="حذف پروژه فعلی"
              onClick={handleDeleteCurrentProject}
            >
              <Trash2 size={14} />
            </button>
          )}

          <input
            type="text"
            value={project.name}
            onChange={(e) => setProject((p) => ({ ...p, name: e.target.value }))}
            aria-label="نام پروژه"
          />
          {statusMsg && (
            <span style={{ fontSize: 12, color: '#64748b', fontWeight: 400 }}>{statusMsg}</span>
          )}
        </div>

        <div className="topbar-actions">
          <button
            type="button"
            className="btn"
            onClick={() => zipInputRef.current?.click()}
            title="بازیابی بکاپ .mdbook.zip"
          >
            <FolderInput size={15} />
            <span>ورود ZIP</span>
          </button>
          <input
            ref={zipInputRef}
            type="file"
            accept=".zip"
            style={{ display: 'none' }}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleImportZip(file);
              e.target.value = '';
            }}
          />

          <button type="button" className="btn" onClick={handleExportZip}>
            <Archive size={15} />
            <span>بکاپ ZIP</span>
          </button>

          <button
            type="button"
            className="btn btn-primary"
            disabled={exporting}
            onClick={handleExportDocx}
          >
            <Download size={15} />
            <span>{exporting ? 'در حال ساخت...' : 'خروجی Word (.docx)'}</span>
          </button>
        </div>
      </header>

      <main className={`workspace ${sidebarCollapsed ? 'sidebar-collapsed' : ''}`}>
        {!sidebarCollapsed && (
          <InspectorSidebar
            project={project}
            includeToc={includeToc}
            onToggleToc={setIncludeToc}
            customPresets={customPresets}
            uploadedFonts={uploadedFonts}
            mediaAssets={mediaAssets}
            referenceTemplate={referenceTemplate}
            referenceInspectionReport={referenceInspectionReport}
            preflightIssues={preflightIssues}
            onApplyPreset={(preset) =>
              setProject((p) => ({
                ...p,
                activePresetId: preset.id,
                style: structuredClone(preset.config),
                thesis:
                  preset.id === 'academic-alborz-thesis'
                    ? {
                        enabled: true,
                        includeBismillah: true,
                        includeListOfTables: true,
                        includeListOfFigures: true,
                        ...(p.thesis ?? {}),
                      }
                    : p.thesis,
              }))
            }
            onUpdateActivePreset={async (updatedPreset) => {
              await saveCustomPreset(updatedPreset);
              setCustomPresets(await listCustomPresets());
              setStatusMsg(`تغییرات روی پریست «${updatedPreset.localizedName}» ذخیره شد.`);
            }}
            onResetBuiltinPreset={async (id) => {
              await deleteCustomPreset(id);
              setCustomPresets(await listCustomPresets());
              const original = BUILTIN_PRESETS.find((b) => b.id === id);
              if (original && project.activePresetId === id) {
                setProject((p) => ({ ...p, style: structuredClone(original.config) }));
              }
              setStatusMsg('پریست به تنظیمات پیش‌فرض بازنشانی شد.');
            }}
            onSaveCustomPreset={async (name) => {
              const preset: TypographyPreset = {
                id: `custom-${Date.now()}`,
                name,
                localizedName: name,
                category: project.style.editorial.autoNumberHeadings ? 'academic' : 'book',
                description: 'پریست سفارشی ذخیره‌شده توسط کاربر',
                config: structuredClone(project.style),
              };
              await saveCustomPreset(preset);
              setCustomPresets(await listCustomPresets());
              setProject((p) => ({ ...p, activePresetId: preset.id }));
              setStatusMsg(`پریست جدید «${name}» ذخیره و فعال شد.`);
            }}
            onDeleteCustomPreset={async (id) => {
              await deleteCustomPreset(id);
              setCustomPresets(await listCustomPresets());
              setStatusMsg('پریست شخصی حذف شد.');
            }}
            onExportActivePresetJson={handleExportPresetJson}
            onImportPresetJson={handleImportPresetJson}
            onUpdateStyle={(updater: (prev: BookStyleConfig) => BookStyleConfig) =>
              setProject((p) => ({ ...p, style: updater(p.style) }))
            }
            onUpdateCover={(patch) =>
              setProject((p) => ({ ...p, cover: { ...p.cover, ...patch } }))
            }
            onUpdateFrontMatter={(patch: Partial<FrontMatterConfig>) =>
              setProject((p) => ({ ...p, frontMatter: { ...(p.frontMatter ?? {}), ...patch } }))
            }
            onUpdateThesis={(patch: Partial<ThesisConfig>) =>
              setProject((p) => ({
                ...p,
                thesis: { enabled: false, ...(p.thesis ?? {}), ...patch },
              }))
            }
            onUpdateBibtex={(bibtex) => setProject((p) => ({ ...p, bibtex }))}
            onUploadFont={async (file, familyOverride) => {
              const asset = await uploadCustomFont(file, { family: familyOverride });
              setUploadedFonts(await listCustomFonts());
              setStatusMsg(`فونت «${asset.family}» در مرورگر ذخیره و فعال شد.`);
            }}
            onDeleteFont={async (id) => {
              await deleteCustomFont(id);
              setUploadedFonts(await listCustomFonts());
            }}
            onUploadMedia={async (file, asCover) => {
              const asset = await uploadMediaFile(file);
              setMediaAssets(await listMediaAssets());
              if (asCover) {
                setProject((p) => ({ ...p, cover: { ...p.cover, coverImagePath: asset.path } }));
              } else {
                insertSnippetAtCursor(`\n![${asset.fileName}](${asset.path})\n`);
              }
            }}
            onUploadThesisAsset={async (file, target) => {
              const asset = await uploadMediaFile(file);
              setMediaAssets(await listMediaAssets());
              setProject((p) => ({
                ...p,
                thesis: {
                  enabled: true,
                  ...(p.thesis ?? {}),
                  ...(target === 'bismillah'
                    ? { bismillahImagePath: asset.path }
                    : { signatureImagePath: asset.path }),
                },
              }));
              setStatusMsg(
                target === 'bismillah'
                  ? 'تصویر خطاطی «بسم‌الله» ذخیره و فعال شد.'
                  : 'تصویر «امضای دانشجو» ذخیره و فعال شد.'
              );
            }}
            onDeleteMedia={async (path) => {
              await deleteMediaAsset(path);
              setMediaAssets(await listMediaAssets());
            }}
            onUploadReferenceTemplate={async (file) => {
              try {
                const tpl = await saveReferenceTemplate(file);
                setReferenceTemplate(tpl);
                await extractAndApplyReference(tpl);
              } catch (err) {
                console.error(err);
                setStatusMsg('خطا در خواندن ساختار فایل Word (.docx).');
              }
            }}
            onReapplyReferenceTemplate={async () => {
              if (!referenceTemplate) return;
              try {
                await extractAndApplyReference(referenceTemplate);
              } catch (err) {
                console.error(err);
                setStatusMsg('خطا در استخراج استایل از فایل Word.');
              }
            }}
            onCreatePresetFromReference={async () => {
              if (!referenceTemplate) return;
              try {
                const merged = await extractAndApplyReference(referenceTemplate);
                const cleanName = referenceTemplate.fileName.replace(/\.docx$/i, '');
                const preset: TypographyPreset = {
                  id: `custom-docx-${Date.now()}`,
                  name: cleanName,
                  localizedName: `قالب Word: ${cleanName}`,
                  category: merged.editorial.autoNumberHeadings ? 'academic' : 'book',
                  description: `استخراج‌شده از فایل ${referenceTemplate.fileName} (${merged.page.widthMm}×${merged.page.heightMm}mm، ${merged.fonts.body} ${merged.body.fontSizePt}pt)`,
                  config: structuredClone(merged),
                };
                await saveCustomPreset(preset);
                setCustomPresets(await listCustomPresets());
                setProject((p) => ({ ...p, activePresetId: preset.id, style: merged }));
                setStatusMsg(`پریست «${preset.localizedName}» از فایل Word ساخته و ذخیره شد.`);
              } catch (err) {
                console.error(err);
                setStatusMsg('خطا در ساخت پریست از فایل Word.');
              }
            }}
            onExportReferenceStyleJson={async () => {
              if (!referenceTemplate) return;
              try {
                const { mergedStyle, report } = await applyReferenceDocxToStyle(
                  referenceTemplate.buffer,
                  project.style
                );
                setReferenceInspectionReport(report);
                const cleanName = referenceTemplate.fileName.replace(/\.docx$/i, '');
                const preset: TypographyPreset = {
                  id: `docx-export-${Date.now()}`,
                  name: cleanName,
                  localizedName: cleanName,
                  category: mergedStyle.editorial.autoNumberHeadings ? 'academic' : 'book',
                  description: `استخراج‌شده از ${referenceTemplate.fileName} (${report.widthMm}×${report.heightMm}mm، ${report.bodyFont} ${report.bodySizePt}pt)`,
                  config: structuredClone(mergedStyle),
                };
                handleExportPresetJson(preset);
              } catch (err) {
                console.error(err);
                setStatusMsg('خطا در خروجی گرفتن JSON از فایل Word.');
              }
            }}
            onDeleteReferenceTemplate={async () => {
              await deleteReferenceTemplate();
              setReferenceTemplate(null);
              setReferenceInspectionReport(null);
              setStatusMsg('قالب مرجع حذف شد.');
            }}
            onInsertIntoEditor={(snippet) => insertSnippetAtCursor(snippet)}
          />
        )}

        <section className="editor-pane">
          <EditorToolbar
            showOutline={showOutline}
            onToggleOutline={() => setShowOutline((v) => !v)}
            onInsertSnippet={insertSnippetAtCursor}
            onImportMarkdown={handleImportMarkdown}
            onImportDocx={handleImportDocx}
            onQuickUploadImage={async (file) => {
              const asset = await uploadMediaFile(file);
              setMediaAssets(await listMediaAssets());
              insertSnippetAtCursor(`\n![${asset.fileName}](${asset.path})\n`);
            }}
          />
          <div className="editor-body">
            {showOutline && (
              <DocumentOutline
                markdown={project.markdown}
                onJumpToItem={handleJumpToOutlineItem}
                onClose={() => setShowOutline(false)}
              />
            )}
            <MarkdownEditor
              ref={editorRef}
              value={project.markdown}
              direction={project.style.direction}
              fontFamily={project.style.fonts.body}
              onChange={(next) => setProject((p) => ({ ...p, markdown: next }))}
              onDropImage={async (file) => {
                const asset = await uploadMediaFile(file);
                setMediaAssets(await listMediaAssets());
                insertSnippetAtCursor(`\n![${asset.fileName}](${asset.path})\n`);
                setStatusMsg(`تصویر «${asset.fileName}» ذخیره و درج شد.`);
              }}
            />
          </div>
        </section>

        <BookPreview project={project} mediaAssets={mediaAssets} />
      </main>

      <footer className="statusbar">
        <span>کلمات: {docStats.words.toLocaleString('fa-IR')}</span>
        <span>کاراکتر: {docStats.chars.toLocaleString('fa-IR')}</span>
        <span>تخمین صفحات: ~{docStats.estPages.toLocaleString('fa-IR')} صفحه</span>
        <span>
          قطع فعال: {project.style.page.presetName} ({project.style.page.widthMm}×
          {project.style.page.heightMm} mm)
        </span>
        {docStats.missingFonts > 0 && (
          <span style={{ color: '#dc2626', fontWeight: 600 }}>
            ⚠ {docStats.missingFonts} فونت مورد نیاز پریست بارگذاری نشده (تب فونت)
          </span>
        )}
      </footer>
    </div>
  );
};
