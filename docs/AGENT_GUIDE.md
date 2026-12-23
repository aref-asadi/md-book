# راهنمای ایجنت برای تولید Markdown استاندارد `md-book`

این سند قرارداد رسمی و یکپارچه برای تولید فایل‌های Markdown آماده صفحه‌آرایی در **md-book** است. بدون نیاز به پر کردن هیچ فرم یا تبی در رابط کاربری، تمام ساختار سند (جلد، صفحات رسمی پایان‌نامه، چکیده، اختصارات، فهرست‌ها، بلوک‌های نگارشی و منابع) مستقیماً در یک فایل Markdown تعریف می‌شود.

---

## ۱. متادیتای ابتدای فایل (YAML Frontmatter)

```yaml
---
preset: academic-alborz-thesis   # یا book-startuplab-editorial (پاب‌لب) / book-persian-vaziri / book-persian-roghi
title: عنوان کامل سند
subtitle: زیرعنوان (اختیاری)
author: نام و نام خانوادگی
publisher: نام ناشر (برای کتاب)
year: ۱۴۰۵
toc: true
lot: auto                        # auto = فقط در صورت وجود جدول درج می‌شود
lof: auto                        # auto = فقط در صورت وجود شکل درج می‌شود

# اختصاصی کتاب:
# cover_image: assets/cover.jpg
# cover_full_image: true

# اختصاصی پایان‌نامه (دانشگاه علوم پزشکی البرز):
university: دانشگاه علوم پزشکی البرز
faculty: دانشکده داروسازی
degree: پایان‌نامه جهت اخذ دکتری عمومی داروسازی
supervisor: دکتر ...
advisor: دکتر ...
register_number: ۷۷۶۴
bismillah: true                  # یا مسیر تصویر assets/bismillah.png
# logo: assets/logo.png
# signature: assets/signature.png

# بخش انگلیسی انتهای پایان‌نامه (اختیاری):
en_title: Full English Title
en_university: Alborz University of Medical Sciences
en_faculty: Faculty of Pharmacy
en_degree: Thesis Submitted for the Degree of Pharm.D.
en_supervisor: Dr. ...
en_author: Author Name
en_year: 2026
---
```

---

## ۲. بلوک‌های ساختاری (صفحات مقدماتی و پایانی)

هر بلوک که نیاز نبود را کافی است حذف کنید:

| بلوک | کاربرد |
|---|---|
| `:::declaration` … `:::` | اظهارنامه دانشجو (امضا خودکار از `signature` درج می‌شود) |
| `:::copyright` … `:::` | صفحه حق چاپ و مالکیت معنوی (پایان‌نامه) یا شناسنامه کتاب |
| `:::dedication` … `:::` | تقدیم‌نامه |
| `:::acknowledgements` … `:::` | سپاسگزاری |
| `:::abstract` … `:::` | چکیده فارسی (خط آخر می‌تواند `کلیدواژه‌ها: ...` باشد) |
| `:::abbreviations` … `:::` | جدول اختصارات (هر سطر به فرمت `MIC \| Minimum Inhibitory Concentration`) |
| `:::colophon` … `:::` | شناسنامه تیم تهیه/ویراست در انتهای فهرست مطالب |
| `:::english-abstract` … `:::` | چکیده انگلیسی انتهای پایان‌نامه (خط آخر `Keywords: ...`) |
| `:::english-declaration` … `:::` | اظهارنامه انگلیسی انتهای پایان‌نامه |

---

## ۳. بلوک‌های نگارشی عمومی داخل متن

* **جداکننده بخش:** `:::part بخش اول` (خط بعد عنوان بخش، سپس `:::`)
* **نقل‌قول برجسته / آغاز فصل:** `:::quote` … `:::` (خط آخر نام گوینده)
* **کادر توضیح / خلاصه:** `:::callout عنوان کادر` … `:::`
* **جداکننده تزئینی:** `***`
* **شکست صفحه دستی:** `<!-- pagebreak -->`

---

## ۴. جدول، شکل، ارجاع متقابل، پانوشت و منابع

* **جدول + عنوان + شناسه:**
  ```markdown
  جدول: مقایسه نتایج {#tbl:res1}
  | ستون ۱ | ستون ۲ |
  |---|---|
  | مقدار ۱ | مقدار ۲ |
  ```
* **شکل + شناسه:** `![نمودار رشد {#fig:curve}](assets/curve.png)`
* **ارجاع متقابل در متن:** `[@tbl:res1]` و `[@fig:curve]`
* **پانوشت چندپاراگرافی:** در متن `[^1]` و در انتهای فایل:
  ```markdown
  [^1]: پاراگراف اول پانوشت.

      پاراگراف دوم پانوشت (با ۴ فاصله تورفتگی).
  ```
* **منابع JSON (مستقیماً در انتهای فایل یا در تب منابع):**
  ````markdown
  ```references
  [
    {
      "key": "smith2024",
      "type": "article",
      "author": "Smith, John and Doe, Jane",
      "title": "Sample Study",
      "journal": "Nature",
      "volume": "12",
      "pages": "10-20",
      "year": "2024"
    }
  ]
  ```
  ````
