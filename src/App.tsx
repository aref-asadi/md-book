import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Archive, BookOpen, Download, FolderInput, Plus, Trash2 } from 'lucide-react';
import type { BookProject, BookStyleConfig, FontAsset, TypographyPreset } from './types/book';
import {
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
  hydrateFontVault,
  listCustomFonts,
  uploadCustomFont,
} from './services/fontVault';
import { deleteMediaAsset, listMediaAssets, uploadMediaFile } from './services/mediaVault';
import { createDefaultProject } from './data/defaultProject';
import { runPreflightChecks } from './engine/preflight';
import { compileProjectToDocx } from './engine/docxCompiler';
import { exportProjectZip, importProjectZip } from './services/projectArchive';
import { parseFrontmatter } from './engine/mathAndFrontmatter';
import { BUILTIN_PRESETS } from './presets';
import { EditorToolbar } from './components/EditorToolbar';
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
  const [uploadedFonts, setUploadedFonts] = useState<FontAsset[]>([]);
  const [mediaAssets, setMediaAssets] = useState<MediaAsset[]>([]);
  const [customPresets, setCustomPresets] = useState<TypographyPreset[]>([]);
  const [referenceTemplate, setReferenceTemplate] = useState<ReferenceTemplateAsset | null>(null);
  const [exporting, setExporting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string>('');

  const editorRef = useRef<HTMLTextAreaElement>(null);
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
      if (savedProjects.length > 0) {
        setProjects(savedProjects);
        setProject(savedProjects[0]);
      } else {
        const initial = createDefaultProject();
        await saveProject(initial);
        setProjects([initial]);
        setProject(initial);
      }
    })();
  }, []);

  // Debounced autosave to IndexedDB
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

  const insertSnippetAtCursor = (before: string, after = '', placeholder = '') => {
    const el = editorRef.current;
    if (!el) {
      setProject((p) => ({ ...p, markdown: p.markdown + before + placeholder + after }));
      return;
    }
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = project.markdown.slice(start, end) || placeholder;
    const updated =
      project.markdown.slice(0, start) + before + selected + after + project.markdown.slice(end);
    setProject((p) => ({ ...p, markdown: updated }));
    requestAnimationFrame(() => {
      el.focus();
      const cursorPos = start + before.length + selected.length;
      el.setSelectionRange(cursorPos, cursorPos);
    });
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

  return (
    <div className="studio-shell">
      <header className="topbar">
        <div className="topbar-brand">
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

      <main className="workspace">
        <InspectorSidebar
          project={project}
          includeToc={includeToc}
          onToggleToc={setIncludeToc}
          customPresets={customPresets}
          uploadedFonts={uploadedFonts}
          mediaAssets={mediaAssets}
          referenceTemplate={referenceTemplate}
          preflightIssues={preflightIssues}
          onApplyPreset={(preset) =>
            setProject((p) => ({
              ...p,
              activePresetId: preset.id,
              style: structuredClone(preset.config),
            }))
          }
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
            setStatusMsg(`پریست «${name}» ذخیره شد.`);
          }}
          onUpdateStyle={(updater: (prev: BookStyleConfig) => BookStyleConfig) =>
            setProject((p) => ({ ...p, style: updater(p.style) }))
          }
          onUpdateCover={(patch) =>
            setProject((p) => ({ ...p, cover: { ...p.cover, ...patch } }))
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
          onDeleteMedia={async (path) => {
            await deleteMediaAsset(path);
            setMediaAssets(await listMediaAssets());
          }}
          onUploadReferenceTemplate={async (file) => {
            const tpl = await saveReferenceTemplate(file);
            setReferenceTemplate(tpl);
            setStatusMsg(`قالب مرجع «${tpl.fileName}» فعال شد.`);
          }}
          onDeleteReferenceTemplate={async () => {
            await deleteReferenceTemplate();
            setReferenceTemplate(null);
            setStatusMsg('قالب مرجع حذف شد.');
          }}
          onInsertIntoEditor={(snippet) => insertSnippetAtCursor(snippet)}
        />

        <section className="editor-pane">
          <EditorToolbar
            onInsertSnippet={insertSnippetAtCursor}
            onImportMarkdown={handleImportMarkdown}
            onQuickUploadImage={async (file) => {
              const asset = await uploadMediaFile(file);
              setMediaAssets(await listMediaAssets());
              insertSnippetAtCursor(`\n![${asset.fileName}](${asset.path})\n`);
            }}
          />
          <textarea
            ref={editorRef}
            className="editor-textarea"
            dir={project.style.direction}
            style={{ fontFamily: `"${project.style.fonts.body}", "Vazirmatn", monospace` }}
            value={project.markdown}
            onChange={(e) => setProject((p) => ({ ...p, markdown: e.target.value }))}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault();
                insertSnippetAtCursor('\n<!-- pagebreak -->\n', '');
              }
            }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={async (e) => {
              const file = e.dataTransfer.files?.[0];
              if (file && file.type.startsWith('image/')) {
                e.preventDefault();
                const asset = await uploadMediaFile(file);
                setMediaAssets(await listMediaAssets());
                insertSnippetAtCursor(`\n![${asset.fileName}](${asset.path})\n`);
                setStatusMsg(`تصویر «${asset.fileName}» ذخیره و درج شد.`);
              }
            }}
            placeholder="متن Markdown خود را اینجا بنویسید، فایل .md وارد کنید، یا تصویر را بکشید و رها کنید..."
          />
        </section>

        <BookPreview project={project} mediaAssets={mediaAssets} />
      </main>
    </div>
  );
};
