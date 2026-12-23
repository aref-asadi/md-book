# AGENTS.md — Onboarding & Working Guide for md-book

Welcome to **md-book**: a 100% client-side Markdown-to-DOCX book & academic typesetting studio designed to run on free static hosting (GitHub Pages) with **zero backend limits**.

This file is the canonical entry point for both **AI coding agents** and **human contributors**.

---

## 1. Mission & Core Constraints

1. **Client-Side First (No Backend Dependency):** All parsing, image/font storage, citation formatting, math compilation, and `.docx` packaging MUST run inside the browser. The app deploys as a static site on GitHub Pages (`base: './'`).
2. **Unlimited Length:** Never impose artificial character/page limits. Use `IndexedDB` (`src/storage/db.ts`) rather than `localStorage` for manuscripts, images, fonts, custom presets, and reference `.docx` templates.
3. **Publication-Grade DOCX Output:** The exported `.docx` must open cleanly in Microsoft Word and LibreOffice with proper styles, dynamic `STYLEREF` chapter headers, real `PAGE` fields, real OpenXML footnotes (`footnotes.xml`), clickable hyperlinks, native OMML math (`<m:oMath>`), RTL/BiDi Latin-fallback run splitting, `<w:mirrorMargins/>`, odd-page chapter starts, and Persian Abjad front-matter numbering.
4. **Full Typographic Control Without External Templates:** Every visual and editorial rule (page size, margins, fonts, H1–H4 hierarchy, paragraph indentation, numbering, citations, front matter) is configurable in-app via `BookStyleConfig` and 5 bundled **Presets** (`book` & `academic`). Reference `.docx` upload is an optional override.
5. **Custom Font Vault:** Users upload `.ttf`/`.otf`/`.woff2` files once; they persist in `IndexedDB`, load immediately in CodeMirror & preview via the CSS Font Loading API (`FontFace`), map into OpenXML (`ascii`, `hAnsi`, `eastAsia`, `cs`), and `.ttf`/`.otf` fonts are obfuscated & embedded as `.odttf` via `src/engine/docxPostProcessor.ts`.

---

## 2. Repository Map

| Path | Purpose |
|---|---|
| `AGENTS.md` | This file — rules, constraints, and workflow for agents/devs |
| `docs/ARCHITECTURE.md` | System layers, `IndexedDB` stores, Font Vault, OpenXML post-processing |
| `docs/SPEC.md` | Markdown extensions (Frontmatter, Cover, Front Matter, Page Break, Footnotes, BibTeX/CSL-JSON, Preflight) |
| `docs/PRESETS_AND_TYPOGRAPHY.md` | Book & Academic typographic standards and editorial rules |
| `src/types/book.ts` | Core TypeScript data models (`BookStyleConfig`, `FrontMatterConfig`, `FontAsset`, `BookProject`) |
| `src/presets/index.ts` | 5 built-in standards-compliant Book & Academic presets |
| `src/storage/db.ts` | `IndexedDB` schema (`projects`, `media`, `fonts`, `custom_presets`, `templates`) |
| `src/services/fontVault.ts` | Custom font upload, persistence, and `FontFace` registration |
| `src/services/mediaVault.ts` | Image storage, dimension detection, and object URL caching |
| `src/services/projectArchive.ts` | Portable `.mdbook.zip` export/import (manuscript + media + fonts + config) |
| `src/engine/docxCompiler.ts` | Full Markdown → OpenXML DOCX compiler (`docx` v9) |
| `src/engine/docxPostProcessor.ts` | JSZip post-processor for `.odttf` font embedding, `<w:mirrorMargins/>`, and Reference `.docx` |
| `src/engine/mathToOmml.ts` | LaTeX → native Word OMML (`<m:oMath>`) converter |
| `src/engine/mathAndFrontmatter.ts` | KaTeX live preview math renderer & YAML frontmatter parser |
| `src/engine/citations.ts` | BibTeX & CSL-JSON parser, parenthetical/narrative citations, and Bibliography generator |
| `src/engine/orthography.ts` | Persian orthography normalizer (ی/ک, guillemets, punctuation spacing, numerals) |
| `src/engine/preflight.ts` | Pre-export validation checks |
| `src/components/MarkdownEditor.tsx` | CodeMirror 6 Markdown editor (syntax highlight, line numbers, search, RTL/LTR, Drag & Drop) |
| `src/components/EditorToolbar.tsx` | CMS-style formatting & insertion toolbar |
| `src/components/InspectorSidebar.tsx` | 6-tab settings inspector (Presets, Fonts, Cover/Front Matter, Media, Citations, Preflight) |
| `src/components/BookPreview.tsx` | Live paged book, cover, front matter & KaTeX preview |

---

## 3. Coding & Contribution Rules

- **TypeScript Strict Mode:** Keep all domain models strongly typed in `src/types/`. Run `npm run typecheck` before pushing.
- **Units Convention:**
  - Store user-facing page dimensions and margins in **millimeters (`mm`)** and font sizes in **points (`pt`)**.
  - Convert to OpenXML units (`twips`, `half-points`) strictly inside `src/engine/docxCompiler.ts` (`1 pt = 20 twips`, `1 mm ≈ 56.6929 twips`, `w:sz = pt * 2`).
- **RTL & Persian First-Class Support:**
  - Use `AlignmentType.START` / `AlignmentType.END` appropriately under `bidirectional: true`.
  - Populate `w:rFonts` across `ascii`, `hAnsi`, `eastAsia`, and `cs`.
  - Split embedded Latin segments into LTR runs with `latinFallback` when configured.
- **Documentation Sync:** Any change to Markdown syntax, preset schemas, or storage layout MUST update `AGENTS.md` and `docs/*.md` in the same PR.
