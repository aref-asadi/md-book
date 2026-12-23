# Specification & Markdown Extensions — md-book

This document defines all Markdown syntax extensions and structural rules supported by **md-book** across the live preview and the OpenXML (`.docx`) compiler.

---

## 1. YAML Frontmatter
Optional metadata block at the very top of a `.md` file that automatically syncs with Cover & Preset settings on import:

```yaml
---
title: عنوان کتاب
subtitle: زیرعنوان
author: نام نویسنده
publisher: نام ناشر
year: ۱۴۰۵
preset: book-persian-vaziri
---
```

---

## 2. Explicit Page Break
Insert a manual page break anywhere using `Ctrl+Enter` (`Cmd+Enter` on macOS) or:
```markdown
<!-- pagebreak -->
```
or `\pagebreak`.

---

## 3. Editorial Container Blocks (StartupLab Book Style)

* **Part Divider (`:::part`):** Dedicated centered divider page before major book parts.
  ```markdown
  :::part بخش اول
  پارادوکس رفاه
  :::
  ```
* **Chapter Epigraph (`:::epigraph`):** Centered italic opening quote; the last line is styled as attribution.
  ```markdown
  :::epigraph
  نوآوری واقعی بازار جدید می‌سازد.
  — کلیتون کریستنسن
  :::
  ```
* **Key Idea Summary Box (`:::summary`):** Shaded callout box with accent border.
  ```markdown
  :::summary خلاصه ایده
  چکیده کلیدی این فصل برای خواننده...
  :::
  ```
* **Ornamental Divider:** Standard Markdown `***` renders as centered `*   *   *`.

---

## 4. Table Captions, Native `SEQ` Fields & Cross-References

* **Table Caption + ID:** Place immediately above or below a GFM table:
  ```markdown
  جدول: مقایسه مکانیسم‌ها {#tbl:mech}
  | روش | کارایی |
  |---|---|
  | الف | بالا |
  ```
  (English `Table: Comparison {#tbl:mech}` is also supported.)
* **Figure Caption + ID:** Put `{#fig:id}` at the end of the image alt text:
  ```markdown
  ![نمودار رشد {#fig:curve}](assets/curve.png)
  ```
* **Cross-References in Prose:** Use `[@tbl:mech]` or `[@fig:curve]`. They automatically resolve to `جدول ۱-۱` / `شکل ۱-۱` (when chapter-prefixed captions are enabled) or `جدول ۱` / `شکل ۱`, and are excluded from missing-BibTeX warnings.
* **Native Word `SEQ` Fields:** Captions emit real `SEQ جدول \* ARABIC` / `SEQ شکل \* ARABIC` fields so Word's **List of Tables (`LOT`)** and **List of Figures (`LOF`)** auto-update with exact page numbers.

---

## 5. Multi-Paragraph Footnotes
Standard single-line and multi-paragraph footnotes are compiled to native Word `word/footnotes.xml`:

```markdown
متن اصلی همراه با پانوشت[^1].

[^1]: پاراگراف اول پانوشت تحلیلی.
    ادامه همین پاراگراف در خط بعد.

    پاراگراف دوم از همان پانوشت (با تورفتگی ۲ تا ۴ فاصله یا Tab).
```

---

## 6. Citations & Bibliography (BibTeX + CSL-JSON)
* **Parenthetical:** `[@rezai1402]` or `[@rezai1402, ص ۲۴; @smith2024]`
* **Narrative:** `@rezai1402`
* **Styles:** `persian-book`, `persian-academic`, `vancouver`, `apa`, `chicago`, `ieee`.
* **Mixed-Language Support:** English/Latin bibliography entries automatically render LTR with Latin numerals and `latinFallback` font (`Times New Roman` / `Georgia`) even inside RTL Persian documents.

---

## 7. Math Equations (LaTeX → KaTeX & Word OMML)
* **Inline:** `$E = mc^2$`
* **Display Block:**
  ```markdown
  $$
  \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}
  $$
  ```
Compiled to native editable Word OMML (`<m:oMath>`) in `.docx` and rendered via KaTeX in live preview.
