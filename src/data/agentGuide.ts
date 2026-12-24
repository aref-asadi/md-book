export function buildAgentPromptForPreset(presetId: string, presetName: string): string {
  const isThesis = presetId === 'academic-alborz-thesis' || presetId === 'academic-persian-thesis';

  if (isThesis) {
    return `# دستورالعمل تولید Markdown استاندارد برای md-book (${presetName})

خروجی را دقیقاً در قالب یک فایل Markdown یکپارچه و منطبق بر دستورالعمل دی ۱۴۰۲ دانشگاه علوم پزشکی البرز تولید کن:

## ۱. متادیتای جلد و پایان‌نامه (YAML Frontmatter در ابتدای فایل)
\`\`\`yaml
---
preset: ${presetId}
title: عنوان کامل پایان‌نامه
author: نام و نام خانوادگی نگارنده
year: بهمن ۱۴۰۵
university: دانشگاه علوم پزشکی البرز
faculty: دانشکده داروسازی
degree: پایان‌نامه برای دریافت درجه دکتری عمومی داروسازی
supervisor: دکتر ...
advisor: دکتر ...
register_number: ۷۷۶۴
bismillah: true                  # یا مسیر تصویر خطاطی assets/bismillah.png
# logo: assets/logo.png          # آرم دانشگاه (سایز ۲×۲ سم)
# signature: assets/signature.png
# blank_pages: false             # true = درج صفحه سفید A4 بعد از جلد و قبل از پشت جلد
# odd_page_chapters: false       # true = شروع هر فصل فقط از صفحه فرد (چاپ دورو)
declaration: default             # یا متن سفارشی در بلوک :::declaration
copyright: default               # یا متن سفارشی در بلوک :::copyright
en_declaration: default          # یا متن سفارشی در بلوک :::english-declaration
toc: true
lot: auto                        # فهرست جداول (auto = فقط در صورت وجود جدول)
lof: auto                        # فهرست شکل‌ها
loc: auto                        # فهرست نمودارها
en_title: Full English Title of the Thesis
en_university: Alborz University of Medical Sciences
en_faculty: Faculty of Pharmacy
en_degree: A thesis submitted as partial fulfillment of the requirements for Pharm.D. Degree
en_supervisor: Dr. ...
en_consultant: Dr. ...
en_author: Author Name
en_year: February 2026
---
\`\`\`

## ۲. صفحات مقدماتی (بلافاصله پس از Frontmatter)
- \`:::dedication\` ... \`:::\` (تقدیم‌نامه — اختیاری)
- \`:::acknowledgements\` ... \`:::\` (سپاسگزاری — اختیاری)
- \`:::abstract\` ... \`:::\` (چکیده فارسی ۲۵۰ تا ۳۰۰ کلمه؛ خط آخر \`کلمات کلیدی: واژه ۱؛ واژه ۲؛ واژه ۳\`)
- \`:::abbreviations\` ... \`:::\` (هر سطر: \`MIC | Minimum Inhibitory Concentration\` — خودکار A–Z مرتب و با TNR 14 بدون کادر چاپ می‌شود)
*(اگر متن اختصاصی برای اظهارنامه یا حق چاپ دارید، \`:::declaration\` و \`:::copyright\` بنویسید؛ در غیر این صورت با \`default\` در Frontmatter متن مصوب دانشگاه خودکار درج می‌شود.)*

## ۳. متن اصلی، جدول، شکل، نمودار، فرمول و پاورقی
- فصل‌ها با \`# فصل اول: عنوان فصل\` (در یک خط با دونقطه تا برچسب و عنوان فصل در یک صفحه مستقل با حاشیه ۱۰ سم و B Titr 18/22 قرار گیرند).
- تیترهای داخل فصل: \`##\` (B Titr 16)، \`###\` (B Titr 14)، \`####\` (B Titr 12).
- عنوان جدول بالای جدول: \`جدول: عنوان جدول {#tbl:id}\` و ارجاع در متن با \`[@tbl:id]\`.
- برای جداول پهن/ماتریسی یا انگلیسی (مثل چکربورد ۸×۸): \`جدول: ماتریس چکربورد {#tbl:cb ltr compact}\` (یا خودکار در جداول ۷ ستونه به بالا فونت کوچک‌تر می‌شود).
- پانویس اختصاصی جدول (درست زیر جدول): \`پانویس جدول: توضیح یا اختصارات جدول\`.
- شکل: \`![عنوان شکل {#fig:id}](assets/fig1.png)\` و ارجاع با \`[@fig:id]\`.
- نمودار (فهرست مجزا): \`![نمودار: عنوان نمودار {#cht:id}](assets/chart1.png)\` و ارجاع با \`[@cht:id]\`.
- فرمول ریاضی/شیمیایی: \`$$ ... $$\` (خودکار از سمت چپ صفحه شروع می‌شود).
- پاورقی معادل انگلیسی/توضیحی: در متن \`[^1]\` و در انتهای فایل \`[^1]: متن پاورقی\`.

## ۴. بخش‌های پس از منابع و بخش انگلیسی انتهایی
- \`:::appendix\` ... \`:::\` (پیوست‌ها — اختیاری)
- \`:::knowledge-translation\` ... \`:::\` (ترجمان دانش — اختیاری)
- \`:::defense-minutes\` ... \`:::\` (صورت‌جلسه دفاع — اختیاری)
- \`:::english-abstract\` ... \`:::\` (چکیده انگلیسی ساختارمند؛ خط آخر \`Keywords: ...\` — خودکار پس از Declaration و پیش از صفحه عنوان انگلیسی چاپ می‌شود)
- استناد درون‌متنی: \`[@key]\` و منابع (سبک Vancouver) به فرمت JSON در انتهای فایل:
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
- پاورقی‌های توضیحی (پشتیبانی از چند پاراگراف): در متن \`[^1]\` و در انتهای فایل \`[^1]: متن پانوشت\` (پاراگراف‌های بعدی با ۴ فاصله تورفتگی).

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
