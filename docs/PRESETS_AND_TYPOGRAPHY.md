# Presets & Typographic Standards — md-book

Every preset in **md-book** is a complete, self-contained `TypographyPreset` bundle. Selecting a preset configures **page geometry, margins, fonts, sizes, line spacing, paragraph indents, heading hierarchy, headers/footers, numbering, tables/figures, citations, and editorial rules**—applied consistently to both **DOCX** and **vector PDF** exports.

---

## 1. Iranian Book Publishing Standards (استانداردهای نشر ایران)

### A. `book-persian-vaziri` — کتاب وزیری فارسی (استاندارد نشر ایران)
- **Trim Size:** `170 × 240 mm` (قبل از برش؛ `165 × 235 mm` بعد از برش)
- **Margins (Mirror):** Top `25 mm`, Bottom `25 mm`, Inner (Gutter) `23 mm`, Outer `23 mm`
- **Typography:** Body `12 pt`, line spacing `1.5`, justified (`both`), first-line indent `5 mm`, `noIndentAfterHeading: true`
- **Headings:** `H1: 18 pt` centered on new page; `H2: 14 pt`; `H3: 13 pt`; `H4: 12 pt`
- **Footnotes / Tables / Captions:** Footnotes `9.5 pt`, Tables & Captions `10 pt`

### B. `book-persian-roghi` — کتاب رقعی فارسی (استاندارد رمان و عمومی)
- **Trim Size:** `148 × 210 mm` (A5 / رقعی استاندارد)
- **Margins (Mirror):** Top `26 mm`, Bottom `20 mm`, Inner `23 mm`, Outer `23 mm`
- **Typography:** Body `11.5 pt`, line spacing `1.35`, justified, first-line indent `5 mm`

---

## 2. Custom User-Calibrated Presets (پریست‌های شخصی‌سازی‌شده)

### A. `academic-alborz-thesis` — پایان‌نامه علوم پزشکی البرز (دستورالعمل دی ۱۴۰۲)
Calibrated directly from the official Alborz University of Medical Sciences thesis guideline (Dey 1402):
- **Trim Size & Print:** `A4 (210 × 297 mm)`, double-sided (`mirrorMargins: true`), chapters start on **odd pages** (`chapterStartsOnOddPage: true`)
- **Margins:** Top `20 mm`, Bottom `20 mm`, Inner/Binding `30 mm`, Outer `20 mm`
- **Fonts & Sizes:**
  - Body Persian: `B Nazanin 14 pt` | Inline Latin: `Times New Roman 12 pt`
  - Headings: `H1: B Titr 18 pt` (chapter title page), `H2: B Titr 16 pt`, `H3: B Titr 14 pt`, `H4: B Titr 12 pt`
  - Captions: `B Nazanin 12 pt Bold` (Tables **above**, Figures **below**)
  - Footnotes: `B Nazanin 10 pt`, line spacing `1.0`
- **Paragraphs & Numbering:** Line spacing `1.5`, first-line indent `10 mm`, hierarchical heading numbering (`1-1.`), Front Matter numbered with Persian Abjad (`persianAlpha`), Main Body decimal centered in footer, Bibliography in **Vancouver** style.

### B. `book-startuplab-editorial` — کتاب استارتاپ‌لب (الگوی پارادوکس رفاه)
Calibrated from the StartupLab translated management/non-fiction book template (*The Prosperity Paradox*):
- **Trim Size:** `170 × 240 mm` (وزیری مدرن), `mirrorMargins: true`
- **Margins:** Top `20 mm`, Bottom `22 mm`, Inner `23 mm`, Outer `18 mm`
- **Typography:** Body `Vazirmatn 10.5 pt` + Latin `Georgia`, line spacing `1.48`, justified, **zero first-line indent** (`0 mm`) with clean `5 pt` paragraph spacing
- **Footnotes & Numbering:** Rich analytical footnotes (`8.5 pt`, line spacing `1.15`), outer-corner page numbering (`footerOuter`), clean chapter breaks, full Persian orthography normalization.

---

## 3. Additional Built-In Presets
- `academic-persian-thesis` — قالب عمومی پایان‌نامه فارسی (A4، حاشیه صحافی ۳۰mm و سایر اطراف ۲۵mm، `B Nazanin 14pt`)
- `book-english-trade` — English Trade Book (`A5`, `Georgia 10.5 pt`, mirror margins, Chicago style)
- `academic-english-apa` — Academic Paper (`APA 7th`, `A4`, `25.4 mm` margins, `Times New Roman 12 pt`, double spacing)
