import type { BookProject } from '../types/book';
import { getPresetById } from '../presets';

const DEFAULT_MARKDOWN = `---
preset: academic-alborz-thesis
title: راهنمای عملی صفحه‌آرایی با md-book
author: نویسنده نمونه
year: ۱۴۰۵
university: دانشگاه علوم پزشکی البرز
faculty: دانشکده داروسازی
degree: پایان‌نامه جهت اخذ دکتری عمومی داروسازی
supervisor: دکتر راهنما
bismillah: true
toc: true
lot: auto
lof: auto
---

:::abstract
این سند نمونه نشان می‌دهد که چگونه کل ساختار یک پایان‌نامه یا کتاب — از صفحه جلد و چکیده تا جداول، پانوشت‌های چندپاراگرافی و منابع — صرفاً از طریق Markdown استاندارد مدیریت و به فایل Word آماده چاپ تبدیل می‌شود.
کلیدواژه‌ها: صفحه‌آرایی؛ Markdown؛ OpenXML؛ نشر دانشگاهی
:::

# فصل اول: درآمدی بر صفحه‌آرایی مدرن

نوشتن کتاب یا پایان‌نامه با Markdown به شما اجازه می‌دهد تمام تمرکز خود را روی محتوا بگذارید. سپس موتور صفحه‌آرایی **md-book** متن شما را با تمام استانداردهای نشر به فایل Word آماده چاپ تبدیل می‌کند[^1]. مطابق پژوهش انجام‌شده، رعایت اصول تایپوگرافی فارسی خوانایی را به شکل محسوسی افزایش می‌دهد [@rezai1402].

پاراگراف دوم به صورت خودکار دارای تورفتگی سرخط است تا جریان خوانش چشم روی صفحه طبیعی و حرفه‌ای باشد. همچنین ارجاع به جداول مانند [@tbl:compare] و منابع بین‌المللی مانند [@smith2024] به صورت خودکار شماره‌گذاری و مرتب می‌شود.

## ویژگی‌های کلیدی این استودیو

در حالت علمی و دانشگاهی، تیترها به صورت خودکار شماره‌گذاری می‌شوند و استنادها در انتهای سند فهرست می‌گردند.

> صفحه‌آرایی خوب دیده نمی‌شود؛ تنها خواندن را لذت‌بخش‌تر و بی‌وقفه می‌کند.

### مقایسه حالت کتابی و علمی

جدول: مقایسه ویژگی‌های حالت کتابی و علمی {#tbl:compare}
| ویژگی | حالت کتابی (وزیری / پاب‌لب) | حالت علمی (A4 دانشگاهی) |
|---|---|---|
| حاشیه‌ها | متناسب با قطع چاپ | آینه‌ای (عطف ۳ سم) |
| پاراگراف | تورفتگی سرخط استاندارد | فاصله خطوط ۱.۵ |
| تیترها | فصل در صفحه جدید | شماره‌گذاری خودکار سلسله‌مراتبی |

# فصل دوم: کار با کد، رفرنس و صفحه‌بندی

با استفاده از دکمه شکست صفحه در نوار ابزار (یا کلید میانبر \`Ctrl+Enter\`) می‌توانید هرجا خواستید صفحه جدید شروع کنید.

\`\`\`ts
export function greetAuthor(name: string): string {
  // نمونه بلوک کد با پشتیبانی صحیح از کامنت فارسی
  return \`سلام \${name}، فایل شما آماده چاپ است!\`;
}
\`\`\`

[^1]: این یک پانوشت واقعی در ساختار OpenXML است که در فایل خروجی Word دقیقاً در پایین همان صفحه قرار می‌گیرد.

    پانوشت‌ها حتی از چندین پاراگراف (با ۴ فاصله تورفتگی) نیز پشتیبانی می‌کنند.
`;

const DEFAULT_REFERENCES_JSON = `[
  {
    "key": "rezai1402",
    "type": "book",
    "author": "رضایی، محمد و کریمی، سارا",
    "title": "اصول صفحه‌آرایی و نشر الکترونیک کتاب فارسی",
    "publisher": "انتشارات علمی و فرهنگی",
    "year": "1402"
  },
  {
    "key": "smith2024",
    "type": "article",
    "author": "Smith, John and Doe, Jane",
    "title": "Client-Side Document Typesetting in Modern Web Browsers",
    "journal": "Journal of Digital Publishing",
    "volume": "18",
    "pages": "42-59",
    "year": "2024"
  }
]`;

export function createDefaultProject(): BookProject {
  const defaultPreset = getPresetById('academic-alborz-thesis');
  return {
    id: 'default-book',
    name: 'راهنمای عملی صفحه‌آرایی با md-book',
    updatedAt: new Date().toISOString(),
    markdown: DEFAULT_MARKDOWN,
    bibtex: DEFAULT_REFERENCES_JSON,
    cover: {
      enabled: true,
      title: 'راهنمای عملی صفحه‌آرایی با md-book',
      author: 'نویسنده نمونه',
      year: '۱۴۰۵',
    },
    activePresetId: defaultPreset.id,
    style: structuredClone(defaultPreset.config),
  };
}
