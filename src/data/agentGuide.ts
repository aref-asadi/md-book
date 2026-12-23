export function buildAgentPromptForPreset(presetId: string, presetName: string): string {
  const isThesis = presetId === 'academic-alborz-thesis' || presetId === 'academic-persian-thesis';

  if (isThesis) {
    return `# دستورالعمل تولید Markdown استاندارد برای md-book (${presetName})

خروجی را دقیقاً در قالب یک فایل Markdown یکپارچه و استاندارد تولید کن:

## ۱. متادیتای جلد و پایان‌نامه (YAML Frontmatter در ابتدای فایل)
\`\`\`yaml
---
preset: ${presetId}
title: عنوان کامل پایان‌نامه
author: نام و نام خانوادگی نگارنده
year: بهمن ۱۴۰۵
university: دانشگاه علوم پزشکی البرز
faculty: دانشکده ...
degree: پایان‌نامه جهت اخذ دکتری عمومی ...
supervisor: دکتر ...
advisor: دکتر ...
register_number: ۷۷۶۴
bismillah: true
# bismillah: assets/bismillah.png   # (اختیاری: مسیر تصویر خطاطی در تب تصاویر)
# logo: assets/logo.png             # (اختیاری: لوگوی دانشگاه)
# signature: assets/signature.png   # (اختیاری: امضای دانشجو)
toc: true
lot: auto
lof: auto
en_title: Full English Title of the Thesis
en_university: Alborz University of Medical Sciences
en_faculty: Faculty of ...
en_degree: Thesis Submitted for the Degree of ...
en_supervisor: Dr. ...
en_author: Author Name
en_year: 2026
---
\`\`\`

## ۲. صفحات مقدماتی (بلافاصله پس از Frontmatter)
از بلوک‌های زیر به ترتیب استفاده کن (هر کدام که لازم نبود را حذف کن):
- \`:::declaration\` ... \`:::\` (اظهارنامه دانشجو)
- \`:::copyright\` ... \`:::\` (حق چاپ، نشر و مالکیت معنوی)
- \`:::dedication\` ... \`:::\` (تقدیم‌نامه)
- \`:::acknowledgements\` ... \`:::\` (سپاسگزاری)
- \`:::abstract\` ... \`:::\` (چکیده فارسی؛ خط آخر می‌تواند \`کلیدواژه‌ها: ...\` باشد)
- \`:::abbreviations\` ... \`:::\` (هر سطر: \`MIC | Minimum Inhibitory Concentration\`)

## ۳. متن اصلی، جدول، شکل، پاورقی و ارجاع متقابل
- فصل‌ها با \`# فصل اول: عنوان فصل\` و زیربخش‌ها با \`##\` و \`###\`.
- عنوان جدول بالای جدول با شناسه: \`جدول: عنوان جدول {#tbl:id}\` و ارجاع در متن با \`[@tbl:id]\`.
- شکل با شناسه: \`![عنوان شکل {#fig:id}](assets/fig1.png)\` و ارجاع در متن با \`[@fig:id]\`.
- پاورقی (حتی چندپاراگرافی): در متن \`[^1]\` و در انتهای فایل \`[^1]: متن پاورقی\` (پاراگراف‌های بعدی با ۴ فاصله تورفتگی).
- شکست صفحه دستی: \`<!-- pagebreak -->\`.

## ۴. بخش انگلیسی انتهای پایان‌نامه و منابع
- چکیده انگلیسی: \`:::english-abstract\` ... \`:::\` (خط آخر \`Keywords: ...\`)
- اظهارنامه انگلیسی: \`:::english-declaration\` ... \`:::\`
- استناد درون‌متنی: \`[@key]\` و منابع را به فرمت JSON در انتهای فایل داخل بلوک زیر قرار بده:
\`\`\`references
[
  {
    "key": "smith2024",
    "type": "article",
    "author": "Smith, John and Doe, Jane",
    "title": "Article Title",
    "journal": "Journal Name",
    "volume": "12",
    "pages": "10-20",
    "year": "2024"
  }
]
\`\`\`
`;
  }

  return `# دستورالعمل تولید Markdown استاندارد برای md-book (${presetName})

خروجی را دقیقاً در قالب یک فایل Markdown یکپارچه و آماده صفحه‌آرایی تولید کن:

## ۱. متادیتای کتاب (YAML Frontmatter در ابتدای فایل)
\`\`\`yaml
---
preset: ${presetId}
title: عنوان کتاب
subtitle: زیرعنوان (اختیاری)
author: نام نویسنده یا مترجم
publisher: نام ناشر
year: ۱۴۰۵
# cover_image: assets/cover.jpg
# cover_full_image: true   # برای جلد تمام‌تصویر بدون متن اضافه
toc: true
---
\`\`\`

## ۲. صفحات مقدماتی (اختیاری)
- \`:::copyright\` ... \`:::\` (صفحه شناسنامه کتاب)
- \`:::dedication\` ... \`:::\` (تقدیم‌نامه)
- \`:::colophon\` ... \`:::\` (شناسنامه تیم تهیه/ویراست در انتهای فهرست مطالب)

## ۳. ساختار کتاب و بلوک‌های نگارشی
- جداکننده بخش‌های اصلی کتاب: \`:::part بخش اول\` (خط بعد عنوان بخش و سپس \`:::\`).
- عنوان فصل‌ها با \`# عنوان فصل\` و زیربخش‌ها با \`##\`، \`###\` و \`####\`.
- نقل‌قول برجسته / آغاز فصل: \`:::quote\` ... \`:::\` (خط آخر می‌تواند نام گوینده باشد).
- کادر توضیح / خلاصه: \`:::callout عنوان کادر\` ... \`:::\`.
- جداکننده تزئینی داخل فصل: \`***\` و شکست صفحه دستی: \`<!-- pagebreak -->\`.
- عنوان جدول: \`جدول: عنوان جدول {#tbl:id}\` و ارجاع در متن با \`[@tbl:id]\`.
- پاورقی‌های توضیحی (پشتیبانی از چند پاراگراف): در متن \`[^1]\` و در انتهای فایل \`[^1]: متن پاورقی\` (پاراگراف‌های بعدی با ۴ فاصله تورفتگی).

## ۴. منابع (اختیاری)
استناد در متن با \`[@key]\` و تعریف منابع به فرمت JSON در انتهای فایل داخل بلوک \`\`\`references\`\`\`:
\`\`\`references
[
  {
    "key": "christensen2019",
    "type": "book",
    "author": "کریستنسن، کلیتون",
    "title": "پارادوکس رفاه",
    "publisher": "پاب‌لب",
    "year": "۱۴۰۳"
  }
]
\`\`\`
`;
}
