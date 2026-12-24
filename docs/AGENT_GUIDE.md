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
lot: auto                        # فهرست جداول (auto = فقط در صورت وجود جدول)
lof: auto                        # فهرست شکل‌ها
loc: auto                        # فهرست نمودارها

# اختصاصی کتاب:
# cover_image: assets/cover.jpg
# cover_full_image: true

# اختصاصی پایان‌نامه (دانشگاه علوم پزشکی البرز — دی ۱۴۰۲):
university: دانشگاه علوم پزشکی البرز
faculty: دانشکده داروسازی
degree: پایان‌نامه برای دریافت درجه دکتری عمومی داروسازی
supervisor: دکتر ...
advisor: دکتر ...
register_number: ۷۷۶۴
bismillah: true                  # یا مسیر تصویر assets/bismillah.png
# logo: assets/logo.png          # آرم دانشگاه (سایز ۲×۲ سم)
# signature: assets/signature.png
# blank_pages: true              # درج صفحه سفید A4 بعد از جلد و قبل از پشت جلد
declaration: default             # درج خودکار متن رسمی پیوست ۵ دانشگاه
copyright: default               # درج خودکار متن رسمی پیوست ۶ دانشگاه
en_declaration: default          # درج خودکار متن رسمی پیوست ۱۳ دانشگاه

# بخش انگلیسی انتهای پایان‌نامه (ترتیب خودکار: Declaration -> Abstract -> Title Page):
en_title: Full English Title
en_university: Alborz University of Medical Sciences
en_faculty: Faculty of Pharmacy
en_degree: A thesis submitted as partial fulfillment of the requirements for Pharm.D. Degree
en_supervisor: Dr. ...
en_consultant: Dr. ...
en_author: Author Name
en_year: February 2026
---
```

---

## ۲. بلوک‌های ساختاری (صفحات مقدماتی و پایانی)

هر بلوک که نیاز نبود را کافی است حذف کنید:

| بلوک | کاربرد |
|---|---|
| `:::declaration` … `:::` | اظهارنامه دانشجو (در صورت خالی گذاشتن یا `declaration: default` متن مصوب پیوست ۵ البرز درج می‌شود) |
| `:::copyright` … `:::` | حق چاپ و مالکیت معنوی (پایان‌نامه؛ با `copyright: default` متن مصوب پیوست ۶) یا شناسنامه کتاب |
| `:::dedication` … `:::` | تقدیم‌نامه |
| `:::acknowledgements` … `:::` | سپاسگزاری |
| `:::abstract` … `:::` | چکیده فارسی (خط آخر می‌تواند `کلمات کلیدی: ...` باشد) |
| `:::abbreviations` … `:::` | فهرست علائم و اختصارات (`MIC \| Minimum Inhibitory Concentration` — خودکار A–Z مرتب و با TNR 14 بدون کادر چاپ می‌شود) |
| `:::colophon` … `:::` | شناسنامه تیم تهیه/ویراست در انتهای فهرست مطالب |
| `:::appendix` … `:::` | پیوست‌ها (پس از فهرست منابع) |
| `:::knowledge-translation` … `:::` | ترجمان دانش (پس از پیوست‌ها) |
| `:::defense-minutes` … `:::` | صورت‌جلسه دفاع از پایان‌نامه |
| `:::english-declaration` … `:::` | اظهارنامه انگلیسی (با `en_declaration: default` متن مصوب پیوست ۱۳) |
| `:::english-abstract` … `:::` | چکیده انگلیسی (خط آخر `Keywords: ...` — تورفتگی ۰.۵ سم، TNR 14/12) |

---

## ۳. بلوک‌های نگارشی عمومی داخل متن

* **جداکننده بخش:** `:::part بخش اول` (خط بعد عنوان بخش، سپس `:::`)
* **نقل‌قول برجسته / آغاز فصل:** `:::quote` … `:::` (خط آخر نام گوینده)
* **کادر توضیح / خلاصه:** `:::callout عنوان کادر` … `:::`
* **جداکننده تزئینی:** `***`
* **شکست صفحه دستی:** `<!-- pagebreak -->`

---

## ۴. جدول، پانویس جدول، شکل، نمودار، ارجاع متقابل، پانوشت و منابع

* **جدول + عنوان + پانویس مستقل جدول:**
  ```markdown
  جدول: مقایسه نتایج {#tbl:res1}
  | ستون ۱ | ستون ۲ |
  |---|---|
  | مقدار ۱ | مقدار ۲ |
  پانویس جدول: مقادیر بر حسب میانگین ± انحراف معیار گزارش شده‌اند.
  ```
* **شکل + شناسه:** `![تصویر میکروسکوپی {#fig:micro}](assets/micro.png)`
* **نمودار + شناسه (فهرست مجزا):** `![نمودار: درصد تفکیک پایان‌نامه‌ها {#cht:dist}](assets/dist.png)`
* **ارجاع متقابل در متن:** `[@tbl:res1]`، `[@fig:micro]` و `[@cht:dist]`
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
