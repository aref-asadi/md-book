# راهنمای سینتکس Markdown برای موتور `md-book`

این فایل مرجع قراردادهای Markdown پشتیبانی‌شده توسط موتور `docxCompiler` در دو قالب اصلی **پاب‌لب (کتاب)** و **دانشگاه علوم پزشکی البرز (پایان‌نامه/پژوهش)** است.

## ۱. فایل `00-meta.md` (تنها فایل دارای YAML Frontmatter)

### قالب کتاب (پاب‌لب — `book-startuplab-editorial`)
```yaml
---
preset: book-startuplab-editorial
title: عنوان کتاب
subtitle: زیرعنوان (اختیاری)
author: نام نویسنده
publisher: پاب‌لب
year: ۱۴۰۵
cover_image: assets/cover.jpg
cover_full_image: true
toc: true
---
```
بلوک‌های مقدماتی کتاب: `:::colophon ... :::` (زیر فهرست مطالب) و `:::dedication ... :::`.

### قالب پایان‌نامه / پژوهش (`academic-alborz-thesis`)
```yaml
---
preset: academic-alborz-thesis
title: عنوان فارسی پایان‌نامه
author: نام دانشجو
year: مرداد ۱۴۰۵
university: دانشگاه علوم پزشکی البرز
faculty: دانشکده داروسازی
degree: پایان‌نامه جهت اخذ دکتری عمومی داروسازی
supervisor: استاد راهنما
advisor: استاد مشاور
register_number: شماره ثبت
bismillah: true
signature: assets/signature.png
en_title: English Title
en_university: Alborz University of Medical Sciences
en_faculty: Faculty of Pharmacy
en_degree: A thesis submitted as a partial fulfilment...
en_supervisor: Dr. ...
en_consultant: Dr. ...
en_author: English Name
en_year: July 2026
toc: true
lot: auto
lof: auto
loc: auto
---
```
بلوک‌های مقدماتی و انتهایی پایان‌نامه: `:::declaration`، `:::copyright`، `:::dedication`، `:::acknowledgements`، `:::abstract` (خط آخر `کلیدواژه‌ها: ...`)، `:::abbreviations` (`MIC | Minimum Inhibitory Concentration`)، `:::english-declaration` و `:::english-abstract` (خط آخر `Keywords: ...`).

## ۲. سلسله‌مراتب تیترها
- **کتاب (پاب‌لب):**
  - جداکننده بخش (وارد فهرست مطالب):
    ```markdown
    :::part بخش اول
    عنوان بخش اول
    :::
    ```
    (داخل `:::part` از `#` استفاده نکنید.)
  - پیشگفتار / مقدمه / پیوست: `# پیشگفتار`
  - فصل (وسط‌چین، شروع صفحه جدید، وارد فهرست مطالب): `## فصل اول` و خط بعد `عنوان فصل اول`
  - زیرعنوان داخل فصل (راست‌چین، بدون تورفتگی، **خارج از فهرست مطالب**): `### عنوان زیربخش`
- **پایان‌نامه (البرز):**
  - عنوان فصل (صفحه مستقل عنوان فصل): `# فصل اول: کلیات`
  - زیرتیترها: `##`، `###`، `####` **بدون شماره دستی** (شماره‌گذاری خودکار سلسله‌مراتبی انجام می‌شود).

## ۳. نقل‌قول، جداول، تصاویر، فرمول و پاورقی
- نقل‌قول آغاز فصل: `:::epigraph` (خط آخر نام گوینده) | باکس نکته کلیدی: `:::summary عنوان` | نقل‌قول داخل متن: `>` | جداکننده صحنه: `---`.
- جدول: یک خط قبل از جدول `جدول: عنوان جدول {#tbl:id}` (برای جدول انگلیسی یا پرستون: `{#tbl:id ltr compact}`؛ زیر جدول در صورت نیاز: `پانویس جدول: ...`). ارجاع در متن: `[@tbl:id]`.
- شکل و نمودار: `![توضیح](assets/fig1.png)` یا `![نمودار: توضیح](assets/chart1.png)` (شماره «شکل ۱» خودکار تولید می‌شود). تصویر بدون کپشن: `![](assets/img.png)`.
- فرمول مستقل: `$$ ... $$` در خط مجزا (به OMML بومی Word تبدیل می‌شود).
- پاورقی: در متن `[^c1-1]` (با پیشوند شماره فصل در پروژه‌های چندفایلی) و در انتهای همان فایل `[^c1-1]: متن پاورقی.` (پاراگراف‌های بعدی با ۴ فاصله تورفتگی).
- منابع علمی یکپارچه: در متن `[@authorYear]` و تعریف تمام منابع در فایل واحد `references.json` (آرایه JSON با فیلدهای `key, type, author, title, journal, year, volume, pages, doi`).
