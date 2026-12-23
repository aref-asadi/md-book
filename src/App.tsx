import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Archive, BookOpen, Download, FolderInput } from 'lucide-react';
import type { BookProject, BookStyleConfig, FontAsset, TypographyPreset } from './types/book';
import {
  listCustomPresets,
  listProjects,
  saveCustomPreset,
  saveProject,
  type MediaAsset,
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
  const [project, setProject] = useState<BookProject>(() => createDefaultProject());
  const [uploadedFonts, setUploadedFonts] = useState<FontAsset[]>([]);
  const [mediaAssets, setMediaAssets] = useState<MediaAsset[]>([]);
  const [customPresets, setCustomPresets] = useState<TypographyPreset[]>([]);
  const [exporting, setExporting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string>('');

  const editorRef = useRef<HTMLTextAreaElement>(null);
  const zipInputRef = useRef<HTMLInputElement>(null);

  // Hydrate persisted project, fonts, media, and custom presets from IndexedDB
  useEffect(() => {
    (async () => {
      const [fonts, media, presets, projects] = await Promise.all([
        hydrateFontVault(),
        listMediaAssets(),
        listCustomPresets(),
        listProjects(),
      ]);
      setUploadedFonts(fonts);
      setMediaAssets(media);
      setCustomPresets(presets);
      if (projects.length > 0) {
        setProject(projects[0]);
      }
    })();
  }, []);

  // Debounced autosave to IndexedDB
  useEffect(() => {
    const timer = setTimeout(() => {
      saveProject(project).catch((err) => console.error('Autosave failed:', err));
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

  const handleExportDocx = async () => {
    try {
      setExporting(true);
      setStatusMsg('در حال ساخت فایل Word...');
      const blob = await compileProjectToDocx(project, mediaAssets, { includeToc: true });
      const safeTitle = (project.cover.title || project.name || 'book').replace(/[/\\?%*:|"<>]/g, '-');
      downloadBlob(blob, `${safeTitle}.docx`);
      setStatusMsg('فایل DOCX با موفقیت ساخته شد.');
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
      const [fonts, media] = await Promise.all([listCustomFonts(), listMediaAssets()]);
      setUploadedFonts(fonts);
      setMediaAssets(media);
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
          customPresets={customPresets}
          uploadedFonts={uploadedFonts}
          mediaAssets={mediaAssets}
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
          onInsertIntoEditor={(snippet) => insertSnippetAtCursor(snippet)}
        />

        <section className="editor-pane">
          <EditorToolbar
            onInsertSnippet={insertSnippetAtCursor}
            onImportMarkdown={(content, fileName) =>
              setProject((p) => ({
                ...p,
                name: fileName.replace(/\.(md|markdown|txt)$/i, ''),
                markdown: content,
              }))
            }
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
            placeholder="متن Markdown خود را اینجا بنویسید یا فایل .md وارد کنید..."
          />
        </section>

        <BookPreview project={project} mediaAssets={mediaAssets} />
      </main>
    </div>
  );
};
