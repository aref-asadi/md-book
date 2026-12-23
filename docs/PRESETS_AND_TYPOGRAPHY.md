# Presets & Typographic Standards — md-book

Every preset in **md-book** is a complete, self-contained `TypographyPreset` bundle. Selecting a preset configures **page geometry, margins, fonts, sizes, line spacing, paragraph indents, heading hierarchy, headers/footers, numbering, tables/figures, citations, and editorial rules** according to publishing and academic standards—while still allowing the user to customize any individual setting or swap in an uploaded custom font.

---

## 1. Universal Typographic Principles Enforced

1. **Margins & Binding (Gutter):**
   - Print books use **Mirror Margins** (`mirrorMargins: true`) with a wider inner (spine/gutter) margin so text does not disappear into the binding.
   - The bottom (foot) margin is larger than the top (head) margin so the text block feels visually anchored rather than slipping down the page.
2. **Widow/Orphan & Heading Control:**
   - `widowControl: true` on body paragraphs (no single line stranded at top/bottom of a page).
   - `keepNext: true` and `keepLines: true` on all headings (`H1`–`H6`) so a heading never sits alone at the bottom of a page.
3. **First-Line Indentation vs. Paragraph Spacing:**
   - **Book Mode:** Classic continuous prose uses **first-line indent** (`7–10 mm`) with `0 pt` space between paragraphs (and `0 mm` indent on the very first paragraph after a heading).
   - **Academic Mode:** Uses either clean paragraph spacing (`6 pt` after) or standard `12.7 mm` (`0.5 in`) first-line indent with `1.5×` or `2×` line spacing depending on style.
4. **Hierarchy & Contrast:**
   - Captions, table contents, abstracts, and footnotes are consistently **1–2 pt smaller** than body text.
   - Headings are never mixed arbitrarily between centered and flush-aligned unless intentionally designed (e.g., centered chapter title `H1` + flush-start `H2`/`H3` in print books).

---

## 2. Built-In Book Presets (حالت کتابی)

### A. `book-persian-vaziri` — کتاب وزیری فارسی (Standard Persian Book)
- **Trim Size:** `170 × 240 mm` (وزیری استاندارد)
- **Direction & Language:** `rtl`, `fa`, Persian numerals (`۰-۹`)
- **Margins (Mirror):** Top `22 mm`, Bottom `26 mm`, Inner (Gutter) `25 mm`, Outer `20 mm`
- **Fonts:** Body `Vazirmatn` (or user-uploaded `B Nazanin` / `Zar`), Headings `Vazirmatn` Bold, Mono `Vazirmatn` / `Consolas`
- **Sizes & Leading:**
  - Body: `11.5 pt`, line spacing `1.55`, justified (`both`), first-line indent `8 mm`, `spaceAfter: 0 pt`
  - `H1` (فصل): `18 pt` Bold, centered, starts on new page (`pageBreakBefore: true`), `spaceBefore: 36 pt`, `spaceAfter: 18 pt`
  - `H2`: `14 pt` Bold, right-aligned, `spaceBefore: 16 pt`, `spaceAfter: 8 pt`
  - `H3`: `12.5 pt` Bold, right-aligned, `spaceBefore: 12 pt`, `spaceAfter: 4 pt`
  - Footnotes: `9.5 pt`, line spacing `1.25`
  - Captions & Tables: `10 pt`
- **Headers/Footers:** Mirror running headers (even: book title, odd: chapter title), suppressed on cover & chapter openings; page number centered in footer.
- **Citation Style:** `persian-book` (پانوشت‌محور یا فهرست منابع انتهای کتاب).

### B. `book-persian-roghi` — کتاب رقعی فارسی (Novel / General Trade)
- **Trim Size:** `145 × 215 mm` (رقعی استاندارد)
- **Margins (Mirror):** Top `18 mm`, Bottom `22 mm`, Inner `22 mm`, Outer `17 mm`
- **Body:** `11 pt`, line spacing `1.5`, justified, first-line indent `7 mm`, `spaceAfter: 0 pt`
- **H1:** `16 pt` Bold, centered, new page per chapter.

### C. `book-english-trade` — English Trade Book (A5 / 6×9")
- **Trim Size:** `148 × 210 mm` (A5)
- **Direction & Language:** `ltr`, `en`, Latin numerals
- **Margins (Mirror):** Top `18 mm`, Bottom `24 mm`, Inner `22 mm`, Outer `16 mm`
- **Fonts:** Serif body (`Georgia` / `Libertinus Serif`), `10.5 pt`, line spacing `1.35`, justified, first-line indent `6 mm`.
- **H1:** `18 pt` Bold, new page per chapter; `H2`: `13 pt` Bold; `H3`: `11 pt` Italic.

---

## 3. Built-In Academic Presets (حالت علمی و دانشگاهی)

### A. `academic-persian-thesis` — مقاله / پایان‌نامه علمی فارسی (A4)
- **Trim Size:** `210 × 297 mm` (A4)
- **Direction & Language:** `rtl`, `fa`, Persian numerals (`۰-۹`)
- **Margins:** Top `25 mm`, Bottom `25 mm`, Right (Binding/Inner) `30 mm`, Left (Outer) `25 mm`
- **Fonts:** Body `B Nazanin` / `Vazirmatn` (`13 pt` for Nazanin-class or `11.5 pt` for Vazirmatn-class), Headings `B Titr` / `Vazirmatn` Bold, Latin inline `Times New Roman` (`11 pt`), Mono `Consolas` (`9.5 pt`)
- **Typography & Rules:**
  - Body: line spacing `1.5`, justified, first-line indent `10 mm`, `spaceAfter: 6 pt`
  - **Auto-Numbered Headings:** `1.` (`H1`), `1-1.` (`H2`), `1-1-1.` (`H3`)
  - `H1`: `16 pt` Bold, starts on new page (configurable for short articles vs. theses)
  - `H2`: `14 pt` Bold; `H3`: `12.5 pt` Bold
  - Abstract & Keywords: `1 pt` smaller than body, single/1.25 spacing
  - Tables: `10 pt`, caption **above** (`جدول ۱: ...`), repeating header row (`tblHeader: true`)
  - Figures: caption **below** (`شکل ۱: ...`), `10 pt`
  - Footnotes: `9.5 pt`, line spacing `1.15`
  - Bibliography: APA / Persian Academic style with `10 mm` hanging indent.

### B. `academic-english-apa` — Academic Paper / Report (APA 7th, A4)
- **Trim Size:** `210 × 297 mm` (A4)
- **Direction & Language:** `ltr`, `en`, Latin numerals
- **Margins:** `25.4 mm` (1 inch) on all four sides
- **Fonts:** `Times New Roman` (`12 pt`) or `Georgia` (`11 pt`), Mono `Consolas` (`10 pt`)
- **Typography & Rules:**
  - Body: line spacing `2.0` (double-spaced) or `1.5` toggle, left-aligned (`left`), first-line indent `12.7 mm` (`0.5 in`), `spaceAfter: 0 pt`
  - APA 7th Heading Hierarchy:
    - `H1`: Centered, Bold, Title Case
    - `H2`: Flush Left, Bold, Title Case
    - `H3`: Flush Left, Bold Italic, Title Case
  - Running header (short title + page number at top-right).
  - Bibliography: APA 7th with `12.7 mm` (`0.5 in`) hanging indent.
