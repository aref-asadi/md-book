import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  BookOpen,
  Download,
  FolderGit2,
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
import {
  listWorkspaceDocuments,
  loadWorkspaceDocument,
  type WorkspaceDocEntry,
} from './services/workspaceLoader';
import type { LoadedGitHubProject } from './services/githubWorkspace';
import { createDefaultProject } from './data/defaultProject';
import { compileProjectToDocx } from './engine/docxCompiler';
import { importDocxToMarkdown } from './engine/docxImporter';
import {
  applyReferenceDocxToStyle,
  type DocxStyleInspectionReport,
} from './engine/referenceDocxParser';
import { buildPresetJsonBlob, parsePresetJson } from './services/presetTransfer';
import { exportProjectZip, importProjectZip } from './services/projectArchive';
import { parseExtendedFrontmatter } from './engine/markdownDocumentParser';
import { BUILTIN_PRESETS, getPresetById } from './presets';
import { EditorToolbar } from './components/EditorToolbar';
import { MarkdownEditor, type MarkdownEditorHandle } from './components/MarkdownEditor';
import { DocumentOutline, type OutlineItem } from './components/DocumentOutline';
import { InspectorSidebar } from './components/InspectorSidebar';
import { WorkspaceStudioModal } from './components/WorkspaceStudioModal';
import './styles/studio-lite.css';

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
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 900 : false
  );
  const [showOutline, setShowOutline] = useState(false);
  const [studioModalOpen, setStudioModalOpen] = useState(false);
  const [uploadedFonts, setUploadedFonts] = useState<FontAsset[]>([]);
  const [mediaAssets, setMediaAssets] = useState<MediaAsset[]>([]);
  const [customPresets, setCustomPresets] = useState<TypographyPreset[]>([]);
  const [referenceTemplate, setReferenceTemplate] = useState<ReferenceTemplateAsset | null>(null);
  const [referenceInspectionReport, setReferenceInspectionReport] =
    useState<DocxStyleInspectionReport | null>(null);
  const [exporting, setExporting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string>('');

  const workspaceDocs = useMemo(() => listWorkspaceDocuments(), []);
  const editorRef = useRef<MarkdownEditorHandle>(null);
  const zipInputRef = useRef<HTMLInputElement>(null);

  const openMergedProjectInEditor = async (opts: {
    id: string;
    label: string;
    markdown: string;
    bibtex: string;
    images: Array<{ file: File; path: string }>;
    fileCount: number;
    sourceLabel: string;
  }) => {
    for (const img of opts.images) {
      await uploadMediaFile(img.file, img.path);
    }
    if (opts.images.length > 0) {
      setMediaAssets(await listMediaAssets());
    }

    const { meta } = parseExtendedFrontmatter(opts.markdown);
    const matchedPreset = meta.preset
      ? BUILTIN_PRESETS.find((pr) => pr.id === meta.preset)
      : undefined;
    const basePreset = matchedPreset ?? getPresetById(project.activePresetId);
    const docTitle = meta.title || opts.label;

    const nextProject: BookProject = {
      ...createDefaultProject(),
      id: opts.id,
      name: docTitle,
      updatedAt: new Date().toISOString(),
      markdown: opts.markdown,
      bibtex: opts.bibtex,
      activePresetId: basePreset.id,
      style: structuredClone(basePreset.config),
      cover: {
        enabled: true,
        title: docTitle,
        author: meta.author ?? '',
        year: meta.year ?? '',
      },
    };

    await saveProject(nextProject);
    setProjects((prev) => {
      const exists = prev.some((p) => p.id === opts.id);
      return exists
        ? prev.map((p) => (p.id === opts.id ? nextProject : p))
        : [nextProject, ...prev];
    });
    setProject(nextProject);

    const extras: string[] = [];
    if (opts.fileCount > 1) extras.push(`${opts.fileCount} بخش`);
    if (opts.images.length > 0) extras.push(`${opts.images.length} تصویر`);
    if (opts.bibtex.trim()) extras.push('منابع');
    setStatusMsg(
      `«${docTitle}» از ${opts.sourceLabel} بارگذاری شد${extras.length > 0 ? ` (${extras.join('، ')})` : ''}.`
    );
  };

  const handleLoadWorkspaceDoc = async (entry: WorkspaceDocEntry) => {
    try {
      setStatusMsg(`در حال بارگذاری «${entry.label}»...`);
      const loaded = await loadWorkspaceDocument(entry);
      await openMergedProjectInEditor({
        id: `ws:${entry.id}`,
        label: entry.label,
        markdown: loaded.markdown,
        bibtex: loaded.bibtex,
        images: loaded.images,
        fileCount: entry.fileCount,
        sourceLabel: 'workspace',
      });
    } catch (err) {
      console.error(err);
      setStatusMsg(
        err instanceof Error ? err.message : 'خطا در بارگذاری فایل از دایرکتوری workspace.'
      );
    }
  };

  const handleLoadGitHubProject = async (loaded: LoadedGitHubProject) => {
    await openMergedProjectInEditor({
      id: `gh:${loaded.project.slug}`,
      label: loaded.project.slug,
      markdown: loaded.markdown,
      bibtex: loaded.bibtex,
      images: loaded.images,
      fileCount: loaded.project.outputMdPaths.length,
      sourceLabel: 'گیت‌هاب (زنده)',
    });
  };

  useEffect(() => {
    (async () => {
      let [fonts, media, presets, savedProjects, refTpl] = await Promise.all([
        hydrateFontVault(),
        listMediaAssets(),
        listCustomPresets(),
        listProjects(),
        getReferenceTemplate(),
      ]);

      // One-time migration (v18): clear stale IndexedDB override for PubLab so "(ویرایش‌شده)"
      // disappears and the updated right-aligned H3/H4 PubLab preset takes effect immediately.
      const publabMigrationKey = 'mdbook_publab_v18_clean';
      if (!localStorage.getItem(publabMigrationKey)) {
        if (presets.some((pr) => pr.id === 'book-startuplab-editorial')) {
          await deleteCustomPreset('book-startuplab-editorial');
          presets = presets.filter((pr) => pr.id !== 'book-startuplab-editorial');
        }
        localStorage.setItem(publabMigrationKey, '1');
      }

      setUploadedFonts(fonts);
      setMediaAssets(media);
      setCustomPresets(presets);
      setReferenceTemplate(refTpl ?? null);

      let activeProj: BookProject;
      if (savedProjects.length > 0) {
        const freshPublab = getPresetById('book-startuplab-editorial');
        savedProjects = savedProjects.map((sp) =>
          sp.activePresetId === 'book-startuplab-editorial' &&
          !presets.some((pr) => pr.id === 'book-startuplab-editorial')
            ? { ...sp, style: structuredClone(freshPublab.config) }
            : sp
        );
        setProjects(savedProjects);
        activeProj = savedProjects[0];
        setProject(activeProj);
      } else {
        activeProj = createDefaultProject();
        await saveProject(activeProj);
        setProjects([activeProj]);
        setProject(activeProj);
      }

      // Optional deep-link support: `?doc=<slug>` opens that workspace document automatically
      const docParam = new URLSearchParams(window.location.search).get('doc');
      if (docParam) {
        const targetWs = listWorkspaceDocuments().find((d) => d.id === docParam);
        if (targetWs) {
          await handleLoadWorkspaceDoc(targetWs);
        }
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

  const handleInsertFootnote = () => {
    if (editorRef.current) {
      editorRef.current.insertFootnote();
    }
  };

  const handleJumpToOutlineItem = (item: OutlineItem) => {
    editorRef.current?.scrollToLine(item.lineNumber);
  };

  const handleCreateNewProject = async () => {
    const base = createDefaultProject();
    const fresh: BookProject = {
      ...base,
      id: `book-${Date.now()}`,
      name: `سند جدید ${projects.length + 1}`,
      markdown: `---\npreset: ${project.activePresetId}\ntitle: سند جدید ${projects.length + 1}\nauthor: نام نویسنده\nyear: ۱۴۰۵\ntoc: true\n---\n\n# فصل اول: مقدمه\n\nشروع نوشتن...\n`,
      cover: { ...base.cover, title: `سند جدید ${projects.length + 1}` },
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
    const { meta } = parseExtendedFrontmatter(content);
    const matchedPreset = meta.preset
      ? BUILTIN_PRESETS.find((pr) => pr.id === meta.preset)
      : undefined;

    setProject((p) => ({
      ...p,
      name: meta.title || fileName.replace(/\.(md|markdown|txt)$/i, ''),
      markdown: content,
      activePresetId: matchedPreset ? matchedPreset.id : p.activePresetId,
      style: matchedPreset ? structuredClone(matchedPreset.config) : p.style,
    }));
    setStatusMsg(`فایل «${fileName}» با موفقیت وارد شد.`);
  };

  const handleImportDocx = async (file: File) => {
    try {
      setStatusMsg('در حال تبدیل متن، ساختار، تصاویر و فرمول‌های Word به Markdown...');
      const { markdown, images, stats } = await importDocxToMarkdown(file);

      for (const img of images) {
        const imgFile = new File([img.buffer], img.fileName, { type: img.mimeType });
        await uploadMediaFile(imgFile, img.path);
      }
      if (images.length > 0) {
        setMediaAssets(await listMediaAssets());
      }

      const cleanName = file.name.replace(/\.docx$/i, '');
      const hasStructuredFrontmatter = /^---\r?\n/.test(markdown);

      if (hasStructuredFrontmatter) {
        const { meta } = parseExtendedFrontmatter(markdown);
        const matchedPreset = meta.preset
          ? BUILTIN_PRESETS.find((pr) => pr.id === meta.preset)
          : undefined;
        setProject((p) => ({
          ...p,
          name: meta.title || cleanName,
          markdown,
          activePresetId: matchedPreset ? matchedPreset.id : p.activePresetId,
          style: matchedPreset ? structuredClone(matchedPreset.config) : p.style,
        }));
      } else {
        setProject((p) => ({
          ...p,
          name: cleanName,
          markdown: `---\npreset: ${p.activePresetId}\ntitle: ${cleanName}\ntoc: true\n---\n\n${markdown}`,
        }));
      }

      setStatusMsg(
        `«${file.name}» وارد شد (${stats.headings} تیتر، ${stats.tables} جدول، ${stats.images} تصویر، ${stats.equations} فرمول، ${stats.footnotes} پانوشت).`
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
      const { meta } = parseExtendedFrontmatter(project.markdown);
      const safeTitle = (meta.title || project.cover.title || project.name || 'book').replace(
        /[/\\?%*:|"<>]/g,
        '-'
      );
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
            title={sidebarCollapsed ? 'باز کردن پنل' : 'جمع کردن پنل (حالت تمرکز)'}
            onClick={() => setSidebarCollapsed((c) => !c)}
          >
            {sidebarCollapsed ? <PanelRightOpen size={15} /> : <PanelRightClose size={15} />}
          </button>
          <BookOpen size={20} color="#2563eb" />
          <span>md-book</span>

          <button
            type="button"
            className="btn btn-sm"
            style={{ background: '#eff6ff', borderColor: '#bfdbfe', color: '#1d4ed8', fontWeight: 600 }}
            onClick={() => setStudioModalOpen(true)}
            title="ساخت پروژه کتاب/تحقیق، آپلود فصل‌ها و بارگذاری زنده خروجی ایجنت از گیت‌هاب"
          >
            <FolderGit2 size={15} />
            <span>پروژه‌های گیت‌هاب</span>
          </button>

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
            title="سند جدید محلی"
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

          {workspaceDocs.length > 0 && (
            <select
              className="project-select"
              value=""
              onChange={(e) => {
                const target = workspaceDocs.find((d) => d.id === e.target.value);
                if (target) handleLoadWorkspaceDoc(target);
              }}
              aria-label="باز کردن از دایرکتوری workspace"
              title="اسناد موجود در بیلد فعلی"
            >
              <option value="">
                📂 workspace محلی ({workspaceDocs.length.toLocaleString('fa-IR')})
              </option>
              {workspaceDocs.map((doc) => {
                const details: string[] = [];
                if (doc.fileCount > 1) details.push(`${doc.fileCount} بخش`);
                if (doc.imageCount > 0) details.push(`${doc.imageCount} تصویر`);
                return (
                  <option key={doc.id} value={doc.id}>
                    {doc.label}
                    {details.length > 0 ? ` (${details.join('، ')})` : ''}
                  </option>
                );
              })}
            </select>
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
            onApplyPreset={(preset) =>
              setProject((p) => ({
                ...p,
                activePresetId: preset.id,
                style: structuredClone(preset.config),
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
            onUploadMedia={async (file) => {
              const asset = await uploadMediaFile(file);
              setMediaAssets(await listMediaAssets());
              setStatusMsg(`تصویر «${asset.fileName}» (${asset.path}) اضافه شد.`);
            }}
            onDeleteMedia={async (path) => {
              await deleteMediaAsset(path);
              setMediaAssets(await listMediaAssets());
            }}
            onImportMarkdown={handleImportMarkdown}
            onImportDocx={handleImportDocx}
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
                  localizedName: cleanName,
                  category: merged.editorial.autoNumberHeadings ? 'academic' : 'book',
                  description: `استخراج‌شده از ${referenceTemplate.fileName} (${merged.page.widthMm}×${merged.page.heightMm}mm، ${merged.fonts.body} ${merged.body.fontSizePt}pt)`,
                  config: structuredClone(merged),
                };
                await saveCustomPreset(preset);
                setCustomPresets(await listCustomPresets());
                setProject((p) => ({ ...p, activePresetId: preset.id, style: merged }));
                setStatusMsg(`پریست «${preset.localizedName}» ذخیره شد.`);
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
                  description: `استخراج‌شده از ${referenceTemplate.fileName}`,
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
            onNotify={(msg) => setStatusMsg(msg)}
          />
        )}

        <section className="editor-pane">
          <EditorToolbar
            showOutline={showOutline}
            onToggleOutline={() => setShowOutline((v) => !v)}
            onInsertSnippet={insertSnippetAtCursor}
            onInsertFootnote={handleInsertFootnote}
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
      </main>

      <WorkspaceStudioModal
        open={studioModalOpen}
        onClose={() => setStudioModalOpen(false)}
        onLoadProject={handleLoadGitHubProject}
        onNotify={(msg) => setStatusMsg(msg)}
      />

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
            ⚠ {docStats.missingFonts} فونت مورد نیاز پریست بارگذاری نشده (تنظیمات ← فونت‌ها)
          </span>
        )}
      </footer>
    </div>
  );
};
