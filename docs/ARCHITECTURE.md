# Architecture — md-book

**md-book** is a static web application hosted on GitHub Pages that transforms Markdown manuscripts (plus local images, custom fonts, and BibTeX/CSL references) into fully typeset `.docx` files directly in the user's browser.

---

## 1. High-Level Pipeline

```
[Markdown Editor + Frontmatter]
        │
        ▼
[AST Parser (remark / markdown-it + GFM + Footnotes + Math + Directives)]
        │
        ├──► [Editorial Normalizer] (Optional Persian ZWNJ/punctuation/numerals)
        ├──► [Citation Engine (citeproc-js / BibTeX)] ──► Inline Citations + Bibliography
        ├──► [Preflight Validator] (Missing images, undefined refs, empty headings)
        │
        ▼
[DOCX Compiler (docx.js + OpenXML post-processor)]
        │  ▲
        │  ├── [BookStyleConfig / Active Preset]
        │  ├── [Font Vault (IndexedDB)] ──► w:rFonts (ascii/hAnsi/cs) + optional .odttf embed
        │  └── [Media Vault (IndexedDB)] ──► word/media/*
        ▼
[Downloadable .docx]  &  [Portable Project .zip Backup]
```

---

## 2. Storage Layer (100% Client-Side Persistence)

`localStorage` has a ~5MB limit and blocks the main thread. **md-book** uses **IndexedDB** (e.g., via `idb` or `Dexie`) with separate object stores:

| Store | Contents | Why |
|---|---|---|
| `projects` | Manuscript Markdown, YAML frontmatter, cover metadata, active `BookStyleConfig`, bibliography (`refs.bib` / CSL-JSON) | Supports multi-hundred-page books with instant autosave |
| `media` | Uploaded images (`Blob`, MIME type, width/height, virtual path like `assets/fig1.png`) | Drag-and-drop into editor; resolved during preview & DOCX export |
| `fonts` | Custom uploaded fonts (`FontAsset`: family name, weight, style, format, `ArrayBuffer`) | Persists across reloads so users upload their fonts once and reuse them across books |
| `custom_presets` | User-saved clones/tweaks of built-in presets | Lets authors reuse their own house style |

---

## 3. Custom Font Vault (Upload, Persist, Preview, Export)

### 3.1 Upload & Persistence
- Users upload `.ttf`, `.otf`, or `.woff2` files and assign/auto-detect:
  - `family` (e.g., `"Vazirmatn"`, `"B Nazanin"`, `"IRANSansX"`, `"Libertinus Serif"`)
  - `weight` (`400` Regular, `700` Bold, etc.)
  - `style` (`normal` | `italic`)
  - `role` hint (`body` | `heading` | `mono` | `footnote`)
- Files are saved as `ArrayBuffer` blobs in the `fonts` IndexedDB store.

### 3.2 Live Browser Registration (Editor & Preview)
- On app startup (and immediately after upload), `FontVaultService` iterates over stored fonts and registers each with the **CSS Font Loading API**:
  ```ts
  const face = new FontFace(asset.family, asset.buffer, {
    weight: String(asset.weight),
    style: asset.style,
  });
  await face.load();
  document.fonts.add(face);
  ```
- Both the Markdown editor and the live paged preview immediately render with the exact uploaded font—offline and without external CDNs.

### 3.3 DOCX Export Strategy for Custom Fonts
1. **Always (Phase 1):** Map the chosen font family name into every OpenXML style (`Normal`, `Heading1`–`Heading6`, `FootnoteText`, `Caption`, `CodeBlock`) across all four OpenXML script slots:
   - `ascii`
   - `hAnsi`
   - `eastAsia`
   - `cs` (Complex Script — critical for Persian/Arabic in Microsoft Word)
2. **Optional TrueType Embedding (Phase 2 — OpenXML `.odttf`):**
   - Because `.docx` is a ZIP archive, a post-processing step (using `JSZip`) can embed uploaded `.ttf` files into `word/fonts/fontN.odttf` using standard OpenXML GUID-key XOR obfuscation (first 32 bytes), register them in `word/fontTable.xml` (`w:embedRegular`, `w:embedBold`, `w:embedItalic`, `w:embedBoldItalic`), and set `<w:embedTrueTypeFonts/>` in `word/settings.xml`.
   - Note: Word only supports embedding `.ttf`/`.otf` with permissible `fsType` flags; `.woff2` is used for web preview and should prompt a preflight notice if no `.ttf` counterpart is provided for Word embedding.

---

## 4. Editor & Media Experience

- **Rich/Source Markdown Editor:** Built on `CodeMirror 6` (or `Milkdown`/`TipTap` with Markdown round-trip), featuring a CMS-like toolbar (inspired by Sveltia CMS): headings, bold/italic, callouts, tables, footnotes, citations, image insertion, and explicit **Insert Page Break**.
- **Media Drawer:** Drag-and-drop images into the editor to store them in `IndexedDB` and insert `![Caption](assets/filename.png)`. During DOCX export, images are automatically scaled to fit within `contentWidth = pageWidth - marginInner - marginOuter`.

---

## 5. Portable Project Backup (`.zip`)

Users can export/import a complete project bundle:
```
my-book.mdbook.zip
├── manuscript.md
├── book.config.json       # BookStyleConfig + CoverConfig + CitationConfig
├── references.bib         # Optional BibTeX / CSL-JSON
├── assets/                # All referenced images + cover image
└── fonts/                 # Custom fonts used by this project (for cross-device portability)
```
