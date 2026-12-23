# AGENTS.md — Onboarding & Working Guide for md-book

Welcome to **md-book**: a 100% client-side Markdown-to-DOCX book & academic typesetting studio designed to run on free static hosting (GitHub Pages) with **zero backend limits**.

This file is the canonical entry point for both **AI coding agents** and **human contributors**.

---

## 1. Mission & Core Constraints

1. **Client-Side First (No Backend Dependency):** All parsing, image/font storage, citation formatting, and `.docx` compilation MUST run inside the browser. The app must deploy cleanly as a static site on GitHub Pages.
2. **Unlimited Length:** Never impose artificial character/page limits. Use streaming/chunked parsing and `IndexedDB` (or `OPFS`) rather than `localStorage` for binary assets (images, fonts, large manuscripts).
3. **Publication-Grade DOCX Output:** The exported `.docx` must open cleanly in Microsoft Word and LibreOffice with proper styles, headers/footers, real `PAGE`/`NUMPAGES` fields, real OpenXML footnotes, RTL/BiDi support, and no orphaned headings.
4. **Full Typographic Control Without External Templates:** Every visual and editorial rule (page size, mirror margins, fonts, heading hierarchy, paragraph indentation, numbering, citations) must be configurable in-app via `BookStyleConfig` and bundled **Presets**. Reference `.docx` upload is an *optional* advanced override, never a requirement.
5. **Custom Font Vault:** Users can upload `.ttf`/`.otf`/`.woff2` font files once; they persist in `IndexedDB`, load immediately in the browser via the CSS Font Loading API (`FontFace`), and map into OpenXML (`ascii`, `hAnsi`, `eastAsia`, `cs`) on export.

---

## 2. Repository Map

| Path | Purpose |
|---|---|
| `AGENTS.md` | This file — rules, constraints, and workflow for agents/devs |
| `docs/ARCHITECTURE.md` | System layers, storage (`IndexedDB`), Font Vault, DOCX pipeline |
| `docs/SPEC.md` | Markdown syntax extensions (Frontmatter, Cover, Page Break, Footnotes, BibTeX, Preflight) |
| `docs/PRESETS_AND_TYPOGRAPHY.md` | Book & Academic typographic standards and editorial rules |
| `src/types/book.ts` | Core TypeScript data models (`BookStyleConfig`, `FontAsset`, `EditorialRules`, etc.) |
| `src/presets/index.ts` | Built-in standards-compliant Book & Academic presets |

---

## 3. Coding & Contribution Rules

- **TypeScript Strict Mode:** Keep all domain models strongly typed in `src/types/`.
- **Units Convention:**
  - Store user-facing page dimensions and margins in **millimeters (`mm`)** and font sizes in **points (`pt`)**.
  - Convert to OpenXML units (`twips`, `half-points`, `EMUs`) strictly inside the DOCX compiler layer (`1 pt = 20 twips`, `1 mm ≈ 56.6929 twips`, font size in `w:sz` = `pt * 2`).
- **RTL & Persian First-Class Support:**
  - Always set `bidi` on paragraphs/sections and `rtl` on runs when `direction === 'rtl'`.
  - Always populate `w:rFonts` across `ascii`, `hAnsi`, `eastAsia`, and `cs` (Complex Script) so Microsoft Word applies Persian/Arabic fonts reliably.
- **Documentation Sync:** Any change to Markdown syntax, preset schemas, or storage layout MUST update `docs/SPEC.md`, `docs/PRESETS_AND_TYPOGRAPHY.md`, or `docs/ARCHITECTURE.md` in the same PR.
- **Branching & PRs:** Work on feature branches off `main` in the fork (`contrarianist/md-book`) and keep commits atomic and well-scoped for clean PRs upstream.
