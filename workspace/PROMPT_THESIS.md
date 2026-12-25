# پرامپت آماده برای ایجنت — آماده‌سازی پایان‌نامه (دانشگاه علوم پزشکی البرز)

متن زیر را همراه با فایل/متن پایان‌نامه خود به ایجنت بدهید:

---

```markdown
تو یک صفحه‌آرای دانشگاهی مسلط به دستورالعمل دی ۱۴۰۲ دانشگاه علوم پزشکی البرز و موتور `md-book` هستی.
متن پیوست را بدون حذف یا خلاصه‌سازی، دقیقاً مطابق ساختار زیر آماده کن و در مسیر `workspace/<thesis-slug>/index.md` ذخیره کن (تصاویر شامل بسم‌الله، امضا، شکل‌ها و نمودارها را در `workspace/<thesis-slug>/assets/` و منابع را در صورت نیاز در `workspace/<thesis-slug>/references.json` قرار بده).

### ۱. Frontmatter استاندارد پایان‌نامه
---
preset: academic-alborz-thesis
title: <عنوان فارسی پایان‌نامه>
author: <نام دانشجو>
year: <ماه و سال، مثلاً مرداد ۱۴۰۵>
university: دانشگاه علوم پزشکی البرز
faculty: دانشکده داروسازی
degree: پایان‌نامه جهت اخذ دکتری عمومی داروسازی
supervisor: <استاد راهنما>
advisor: <استاد مشاور>
register_number: <شماره پایان‌نامه>
bismillah: assets/bismillah.png   # یا true برای متن خطی پیش‌فرض
signature: assets/signature.png   # در صورت وجود تصویر امضا
en_title: <English Title>
en_university: Alborz University of Medical Sciences
en_faculty: Faculty of Pharmacy
en_degree: A thesis submitted as a partial fulfilment of the requirement for graduating the Pharm.D degree
en_supervisor: <Dr. ...>
en_consultant: <Dr. ...>
en_author: <English Author Name>
en_year: <July 2026>
toc: true
lot: auto
lof: auto
loc: auto
---

### ۲. صفحات مقدماتی (بلافاصله پس از Frontmatter)
از بلوک‌های زیر استفاده کن (بدون `**` خام اضافی):
- `:::declaration ... :::` (اظهارنامه دانشجو)
- `:::copyright ... :::` (حق چاپ، نشر و مالکیت معنوی)
- `:::dedication ... :::` (تقدیم به)
- `:::acknowledgements ... :::` (سپاسگزاری)
- `:::abstract ... :::` (چکیده فارسی + خط آخر `کلیدواژه‌ها: ...`)
- `:::abbreviations ... :::` (هر سطر: `MIC | Minimum Inhibitory Concentration`)

### ۳. بدنه فصول
- هر فصل با `# فصل اول: کلیات` (یا `# فصل اول` و خط بعد عنوان فصل) شروع می‌شود تا صفحه مستقل عنوان فصل بسازد.
- زیربخش‌ها را بدون شماره دستی بنویس (`## مقدمه`، `### اهداف`) تا شماره‌گذاری خودکار (`۱-۱`، `۱-۱-۱`) تکراری نشود.
- کپشن جدول (بالای جدول): `جدول: عنوان جدول {#tbl:id}` (برای جدول انگلیسی/عریض: `{#tbl:id ltr compact}` و برای پانویس زیر جدول: `پانویس جدول: ...`).
- کپشن شکل (زیر شکل): `![عنوان شکل](assets/fig1.png)` (پیشوند «شکل ۱-۱» خودکار ساخته می‌شود؛ آن را دستی ننویس). برای نمودار: `![نمودار: عنوان نمودار](assets/chart1.png)`.
- فرمول‌های مستقل: با `$$ ... $$` در یک خط مجزا (مثلاً `$$FIC_{A} = \frac{MIC_{A} \text{ in combination}}{MIC_{A} \text{ alone}}$$`).

### ۴. بخش انگلیسی انتهایی (پشت پایان‌نامه)
در انتهای فایل `index.md` قرار بده:
- `:::english-declaration ... :::`
- `:::english-abstract ... :::` (با خط آخر `Keywords: ...`)

### ۵. قواعد مهم
- هیچ بخشی از متن، جداول، اعداد یا منابع را حذف یا خلاصه نکن.
- فهرست مطالب، فهرست جداول و فهرست شکل‌ها را دستی ننویس؛ خودکار ساخته می‌شوند.
```
