# AGENTS.md — Onboarding & Working Guide for md-book

Welcome to **md-book**: a 100% client-side Markdown-to-DOCX & PDF book and academic typesetting studio designed to run on free static hosting (GitHub Pages) with **zero backend limits**.

This file is the canonical entry point for both **AI coding agents** and **human contributors**.

---

## 1. Mission & Core Constraints

1. **Client-Side First (No Backend Dependency):** All parsing, image/font storage, citation formatting, math compilation, `.docx` packaging, and vector PDF export MUST run inside the browser (`base: './'`).
2. **Unlimited Length:** Never impose artificial character/page limits. Use `IndexedDB` (`src/storage/db.ts`) for manuscripts, images, fonts, custom presets, and reference `.docx` templates.
3. **Publication-Grade DOCX & Vector PDF Output:**
   - `.docx`: dynamic `STYLEREF` chapter headers, real `PAGE` fields, native OpenXML footnotes, clickable hyperlinks, native OMML math (`<m:oMath>`), RTL/BiDi Latin-fallback run splitting, `<w:mirrorMargins/>`, odd-page chapter starts, Persian Abjad front-matter numbering, and real `.odttf` font embedding.
   - `.pdf`: vector browser-native print engine (`src/engine/pdfExporter.ts`) with exact `@page` trim size, `:left`/`:right` mirror margins, KaTeX math, and `@font-face` Blob injection for all uploaded custom fonts.
4. **Standards-Compliant & Custom Presets:** 7 built-in presets in `src/presets/index.ts`, including Iranian publishing standards (Vaziri, Roghi, General Thesis), international standards (English Trade A5, APA 7th), and 2 custom user templates (**Alborz Medical Thesis Dey 1402** and **StartupLab Editorial Book**).

---

## 2. Repository Map

| Path | Purpose |
|---|---|
| `AGENTS.md` | This file — rules, constraints, and workflow for agents/devs |
| `docs/ARCHITECTURE.md` | System layers, `IndexedDB` stores, Font Vault, OpenXML post-processing |
| `docs/SPEC.md` | Markdown extensions (Frontmatter, Cover, Front Matter, Page Break, Footnotes, BibTeX/CSL-JSON, Preflight) |
| `docs/PRESETS_AND_TYPOGRAPHY.md` | Iranian & international typographic standards + custom templates |
| `src/types/book.ts` | Core TypeScript data models (`BookStyleConfig`, `FrontMatterConfig`, `FontAsset`, `BookProject`) |
| `src/types/modules.d.ts` | Ambient TypeScript module declarations (`markdown-it-footnote`) |
| `src/presets/index.ts` | 7 built-in standards-compliant & custom Book/Academic presets |
| `src/storage/db.ts` | `IndexedDB` schema (`projects`, `media`, `fonts`, `custom_presets`, `templates`) |
| `src/services/fontVault.ts` | Custom font upload, persistence, and `FontFace` registration |
| `src/services/mediaVault.ts` | Image storage, dimension detection, and object URL caching |
| `src/services/projectArchive.ts` | Portable `.mdbook.zip` export/import |
| `src/engine/docxCompiler.ts` | Full Markdown → OpenXML DOCX compiler (`docx` v9) |
| `src/engine/docxPostProcessor.ts` | JSZip post-processor for `.odttf` font embedding, `<w:mirrorMargins/>`, and Reference `.docx` |
| `src/engine/pdfExporter.ts` | Vector PDF exporter with `@page` geometry & uploaded `@font-face` injection |
| `src/engine/mathToOmml.ts` | LaTeX → native Word OMML (`<m:oMath>`) converter |
| `src/engine/mathAndFrontmatter.ts` | KaTeX live preview math renderer & YAML frontmatter parser |
| `src/engine/citations.ts` | BibTeX & CSL-JSON parser, parenthetical/narrative citations, and Bibliography generator |
| `src/engine/orthography.ts` | Persian orthography normalizer |
| `src/engine/preflight.ts` | Pre-export validation checks |
| `src/components/MarkdownEditor.tsx` | CodeMirror 6 Markdown editor |
| `src/components/EditorToolbar.tsx` | CMS-style formatting & insertion toolbar |
| `src/components/InspectorSidebar.tsx` | 6-tab settings inspector |
| `src/components/BookPreview.tsx` | Live paged book, cover, front matter & KaTeX preview |
