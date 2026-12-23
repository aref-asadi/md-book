# Presets & Typographic Standards — md-book

Every preset in **md-book** is a complete, self-contained `TypographyPreset` bundle applied consistently to **live preview**, **DOCX**, and **vector PDF** exports.

---

## 1. Iranian Book Publishing Standards (استانداردهای نشر ایران)

| Preset ID | Trim Size (mm) | Margins: Top / Bottom / Inner / Outer (mm) | Body Font & Leading | Notes |
|---|---|---|---|---|
| `book-persian-vaziri` | `170 × 240` (وزیری) | `30 / 25 / 24 / 24` (Mirror) | `13 pt`, `1.5×`, indent `5 mm` | Standard Iranian trade/academic book |
| `book-persian-roghi` | `148 × 210` (رقعی) | `25 / 20 / 23 / 23` (Mirror) | `11.5 pt`, `1.38×`, indent `5 mm` | Novels & general non-fiction |
| `book-persian-rahli` | `210 × 280` (رحلی) | `30 / 25 / 25 / 30` (Mirror) | `12.5 pt`, `1.5×`, indent `5 mm` | Illustrated, educational & reports |
| `book-persian-jibi` | `110 × 150` (جیبی) | `20 / 20 / 20 / 25` (Mirror) | `10 pt`, `1.3×`, indent `4 mm` | Pocket editions & essays |

---

## 2. Custom User-Calibrated Presets (پریست‌های شخصی‌سازی‌شده)

### A. `academic-alborz-thesis` — پایان‌نامه علوم پزشکی البرز (دستورالعمل دی ۱۴۰۲)
- **Trim Size & Margins:** `A4 (210 × 297 mm)`, Mirror Margins: Top `20 mm`, Bottom `20 mm`, Inner/Binding `30 mm`, Outer `20 mm`.
- **Fonts & Sizes:** Persian `B Nazanin 14 pt`, inline Latin `Times New Roman 12 pt`, Headings `B Titr` (`18/16/14/12 pt`), Captions `B Nazanin 12 pt Bold`, Footnotes `10 pt`.
- **Structural Pages (`ThesisConfig`):** Bismillah page, Official University Title Page (logo, university, faculty, degree, supervisor, advisor, author, year, register number), Student Declaration, Copyright Rules, Dedication & Acknowledgements, Persian Abstract & Keywords, 2-column Abbreviations table, TOC, Auto List of Tables (`LOT`), Auto List of Figures (`LOF`), dedicated Chapter Title Page (`18/22 pt`), chapter-prefixed table/figure captions (`جدول ۱-۱`, `شکل ۴-۱`), Vancouver references, and LTR English Back-Matter (Abstract, Declaration, English Title Page).

### B. `book-startuplab-editorial` — کتاب استارتاپ‌لب (الگوی پارادوکس رفاه)
- **Trim Size & Margins:** `170 × 240 mm` (وزیری مدرن), Mirror Margins: `20 / 22 / 23 / 18 mm`.
- **Typography:** `Vazirmatn 10.5 pt` + `Georgia` Latin, `1.48×` leading, zero first-line indent with `5 pt` paragraph spacing, outer-corner page numbers, analytical footnotes (`8.5 pt`).
- **Editorial Features:** Full-bleed cover image option (`fullImageOnly`), translation/editorial colophon at the bottom of TOC (`tocColophon`), and custom Markdown containers: `:::part`, `:::epigraph`, `:::summary`, plus ornamental `***` dividers.

---

## 3. Additional Built-In Presets
- `academic-persian-thesis` — قالب عمومی پایان‌نامه فارسی (`A4`, `25/25/30/25 mm`, `B Nazanin 14 pt`)
- `book-english-trade` — English Trade Book (`A5`, `Georgia 10.5 pt`, mirror margins, Chicago style)
- `academic-english-apa` — Academic Paper (`APA 7th`, `A4`, `25.4 mm` margins, `Times New Roman 12 pt`, double spacing)
