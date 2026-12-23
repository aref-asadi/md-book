# AGENTS.md — Onboarding & Working Guide for md-book

Welcome to **md-book**: a 100% client-side Markdown-to-DOCX book and academic typesetting studio designed to run on free static hosting (GitHub Pages) with **zero backend limits**.

This file is the canonical entry point for both **AI coding agents** and **human contributors**.

---

## 1. Mission & Core Constraints

1. **Client-Side First (No Backend Dependency):** All parsing, image/font storage, citation formatting, math compilation, `.docx` import/export, and style extraction MUST run inside the browser (`base: './'`).
2. **Unlimited Length:** Never impose artificial character/page limits. Use `IndexedDB` (`src/storage/db.ts`) for manuscripts, images, fonts, custom presets, and reference `.docx` templates.
3. **100% Publication-Grade DOCX Focus:**
   - Dynamic `STYLEREF` chapter headers, real `PAGE` and `SEQ` fields (for auto-updating `TOC`, `LOT`, `LOF`), multi-paragraph native OpenXML footnotes, clickable hyperlinks, native OMML math (`<m:oMath>`), RTL/BiDi Latin-fallback run splitting (zero visible LRI/PDI glyphs), `<w:mirrorMargins/>`, odd-page chapter starts, Persian Abjad front-matter numbering, 3 table styles (`grid`, `academic`, `darkHeader`), and real `.odttf` font embedding.
4. **Standards-Compliant & Custom Presets:** 9 built-in presets in `src/presets/index.ts`, including Iranian publishing standards (Vaziri, Roghi, Rahli, Jibi, General Thesis), international standards (English Trade A5, APA 7th), and 2 custom templates (**Alborz Medical Thesis Dey 1402** with `ThesisConfig` + Bismillah/Signature images, and **StartupLab Editorial Book** with `:::part`, `:::epigraph`, `:::summary`, full-image cover, and TOC colophon).
5. **Deep Reference `.docx` Style Extractor, Portable Preset JSON & DOCX Content Import:**
   - `src/engine/referenceDocxParser.ts` scans `theme1.xml`, `fontTable.xml`, `settings.xml`, `styles.xml`, AND `document.xml` to build a `DocxStyleInspectionReport` with one-click Apply, Save as Preset, and portable `.mdbook-preset.json` Export/Import (`src/services/presetTransfer.ts`).
   - `src/engine/docxImporter.ts` converts existing `.docx` manuscripts into clean Markdown (headings, emphasis, lists, quotes, GFM tables, page breaks, and multi-paragraph footnotes).
6. **Automated Regression Tests (`Vitest`):** Run `npm test` (`vitest run`) and `npm run typecheck` before merging any engine changes.

---

## 2. Repository Map

| Path | Purpose |
|---|---|
| `AGENTS.md` | This file — rules, constraints, and workflow for agents/devs |
| `docs/ARCHITECTURE.md` | System layers, `IndexedDB` stores, Font Vault, OpenXML post-processing |
| `docs/SPEC.md` | Markdown extensions (Frontmatter, Editorial Blocks, Table Captions & Cross-Refs, Multi-paragraph Footnotes, Thesis Pages, BibTeX/CSL-JSON, Preflight) |
| `docs/PRESETS_AND_TYPOGRAPHY.md` | Iranian & international typographic standards + custom templates |
| `src/types/book.ts` | Core TypeScript data models (`BookStyleConfig`, `TableStyleVariant`, `FrontMatterConfig`, `ThesisConfig`, `FontAsset`, `BookProject`) |
| `src/types/modules.d.ts` | Ambient TypeScript module declarations (`markdown-it-footnote`) |
| `src/presets/index.ts` | 9 built-in standards-compliant & custom Book/Academic presets |
| `src/storage/db.ts` | `IndexedDB` schema (`projects`, `media`, `fonts`, `custom_presets`, `templates`) |
| `src/services/fontVault.ts` | Custom font upload, persistence, `FontFace` registration, and missing-font diagnostics |
| `src/services/mediaVault.ts` | Image storage, dimension detection, and object URL caching |
| `src/services/presetTransfer.ts` | Portable `.mdbook-preset.json` export & import |
| `src/services/projectArchive.ts` | Portable `.mdbook.zip` export/import |
| `src/engine/editorialBlocks.ts` | Extractor for `:::part`, `:::epigraph`, `:::summary` blocks & abbreviations parser |
| `src/engine/crossRefs.ts` | Multi-paragraph footnote parser, table caption extractor & `[@tbl:...]` / `[@fig:...]` cross-reference resolver |
| `src/engine/docxCompiler.ts` | Full Markdown → OpenXML DOCX compiler (`docx` v9) with `SEQ` fields & 3 table styles |
| `src/engine/docxPostProcessor.ts` | JSZip post-processor for `.odttf` font embedding, `<w:mirrorMargins/>`, and Reference `.docx` |
| `src/engine/docxImporter.ts` | Client-side `.docx` → Markdown converter |
| `src/engine/referenceDocxParser.ts` | Deep `.docx` style/geometry/theme/fontTable extractor & inspector report |
| `src/engine/mathToOmml.ts` | LaTeX → native Word OMML (`<m:oMath>`) converter |
| `src/engine/mathAndFrontmatter.ts` | KaTeX live preview math renderer & YAML frontmatter parser |
| `src/engine/citations.ts` | BibTeX & CSL-JSON parser, parenthetical/narrative citations, and LTR/RTL Bibliography generator |
| `src/engine/orthography.ts` | Persian orthography normalizer |
| `src/engine/preflight.ts` | Pre-export validation checks |
| `src/engine/__tests__/*.test.ts` | Vitest unit & OpenXML integration tests |
| `src/components/MarkdownEditor.tsx` | CodeMirror 6 Markdown editor with `scrollToLine` API |
| `src/components/DocumentOutline.tsx` | Navigable `H1..H4` + `:::part` outline rail synced to editor & preview |
| `src/components/EditorToolbar.tsx` | CMS-style formatting, editorial blocks, Outline toggle, MD & Word import toolbar |
| `src/components/InspectorSidebar.tsx` | 6-tab settings inspector (Presets, Style Inspector, Fonts, Cover/Thesis, Media, Citations, Preflight) |
| `src/components/BookPreview.tsx` | Live proportional-width paged book, thesis, cover & KaTeX preview |
