# Functional & Syntax Specification — md-book

This document defines the Markdown extensions, layout directives, citation system, and preflight checks supported by **md-book**.

---

## 1. Document Frontmatter (YAML)

Metadata can be edited via the UI or directly at the top of `manuscript.md`:

```yaml
---
title: "عنوان کتاب یا مقاله"
subtitle: "زیرعنوان اختیاری"
author: "نام نویسنده"
publisher: "نام ناشر یا دانشگاه"
year: "۱۴۰۵"
language: "fa" # "fa" | "en" | "ar"
direction: "rtl" # "rtl" | "ltr"
preset: "book-persian-vaziri"
---
```

---

## 2. Cover Page & Document Sections

The compiled `.docx` uses distinct OpenXML `<w:sectPr>` sections so headers, footers, and page numbering behave like a real published book:

1. **Section 1 — Cover Page (Optional):**
   - Dedicated form in UI: title, subtitle, author, publisher/institution, date, optional full-bleed or centered cover image.
   - No header, no footer, no page number. Ends with a Section Break (Next Page).
2. **Section 2 — Front Matter (Optional):**
   - Copyright/colophon page, dedication, abstract, and auto-generated **Table of Contents (`TOC` field)**.
   - Independent page numbering (e.g., Persian alphabetic `الف، ب، ج` or Roman `i, ii, iii`) or hidden.
3. **Section 3 — Main Body:**
   - Resets page counter to `1` (`start: 1`).
   - Uses real Word `PAGE` and `NUMPAGES` fields.
   - Supports `differentFirstPage` (suppressing headers on chapter-opening pages) and `evenAndOddHeaders` (mirror running headers: book title on even pages, chapter title on odd pages).
4. **Section 4 — Back Matter (Optional):**
   - Auto-generated **Bibliography / منابع** and Appendices.

---

## 3. Explicit & Automatic Page Breaks

- **Manual Page Break (Word-like):**
  - Syntax: `<!-- pagebreak -->` or `\pagebreak` on its own line (inserted via toolbar button or keyboard shortcut `Ctrl/Cmd + Enter`).
  - Compiles to `<w:br w:type="page"/>`.
- **Automatic Structural Breaks:**
  - Controlled by the active preset: e.g., `chapterStartsOnNewPage: true` automatically inserts a page break before every `H1` (and optionally starts on an odd/recto page for print books).

---

## 4. Systematic Referencing (Zero EndNote Needed)

### 4.1 Footnotes (پانوشت پایین صفحه)
- Standard Markdown footnote syntax:
  ```markdown
  این جمله دارای پانوشت است[^1].

  [^1]: متن کامل پانوشت که در پایین همان صفحه در فایل Word قرار می‌گیرد.
  ```
- Compiles to **native OpenXML footnotes** (`word/footnotes.xml`), NOT plain text appended at the end of a paragraph.
- Supports configurable footnote font, size, line spacing, and separator line per preset.

### 4.2 Academic & Book Citations (استناد و منابع)
- Users manage references in a built-in **References Panel** (import `.bib` BibTeX, CSL-JSON, or add entries via a clean form).
- Cite inline using Pandoc-style keys:
  - Parenthetical: `[@smith2024]` or `[@smith2024, p. 42]`
  - Narrative: `@smith2024`
  - Multiple: `[@smith2024; @rezai1402]`
- Formatted client-side using CSL styles (`APA 7th`, `Chicago`, `IEEE`, `Vancouver`, `Persian Academic / کتابی فارسی`).
- Automatically generates the sorted **References / منابع** section at the end of the document with proper **hanging indent**.

---

## 5. Tables, Figures, Code & Math

- **Figures:** `![توضیح تصویر](assets/chart.png)` renders centered with auto-numbered caption (`شکل ۱: ...` or `Figure 1: ...`) placed **below** the image; `keepWithNext` binds image and caption together.
- **Tables:** Auto-numbered caption placed **above** the table (`جدول ۱: ...` or `Table 1: ...`); `tblHeader` enabled so header rows repeat cleanly across page breaks; `cantSplit` prevents rows from tearing mid-line.
- **Code Blocks:** Monospace font, subtle background shading, left/right border, `keepLines` where practical.
- **Math:** Inline `$...$` and display `$$...$$` parsed and converted to OpenXML Math (OMML) or high-DPI vector/image fallback.

---

## 6. Editorial Normalization & Preflight Checks

Before exporting `.docx`, the **Preflight Engine** checks and reports:
1. **Missing Assets:** Image paths referenced in Markdown that do not exist in `IndexedDB`.
2. **Undefined Citations / Footnotes:** `[@missingKey]` or `[^99]` with no matching definition.
3. **Orphan / Empty Headings:** Consecutive headings with no body content, or skipped heading levels (`H1` -> `H3`).
4. **Font Availability Notice:** Alerts if a preset uses a font not uploaded to the Font Vault (or if a `.woff2`-only font cannot be TrueType-embedded in Word).
5. **Optional Persian Orthography Pass (ویراستار خودکار):**
   - Standardizes Persian `ی` and `ک` (replaces Arabic `ي` and `ك`).
   - Fixes spacing around punctuation (no space before `، . ؛ : ! ؟`, single space after).
   - Converts straight quotes to Persian guillemets `«...»` when enabled.
   - Normalizes numerals to Persian (`۰-۹`) or Latin (`0-9`) according to preset rules.
   - Collapses accidental double spaces.
