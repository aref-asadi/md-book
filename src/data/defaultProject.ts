import { BUILTIN_PRESETS } from '../presets';
import type { BookProject } from '../types/book';

export const DEFAULT_BIBTEX = `@book{rezai1402,
  author = {رضایی، محمد و کریمی، سارا},
  title = {اصول صفحه‌آرایی و نشر الکترونیک کتاب فارسی},
  publisher = {انتشارات علمی و فرهنگی},
  year = {1402}
}

@article{smith2024,
  author = {Smith, John and Doe, Jane},
  title = {Client-Side Document Typesetting in Modern Web Browsers},
  journal = {Journal of Digital Publishing},
  volume = {18},
  pages = {42-59},
  year = {2024},
  doi = {10.1000/jdp.2024.018}
}`;

export const DEFAULT_MARKDOWN = `# فصل اول: درآمدی بر صفحه‌آرایی مدرن

نوشتن کتاب یا مقاله علمی با **Markdown** به شما اجازه می‌دهد بدون درگیر شدن با پیچیدگی‌های ظاهری، تمام تمرکز خود را روی محتوا بگذارید[^1]. سپس موتور صفحه‌آرایی **md-book** متن شما را با تمام استانداردهای نشر به فایل Word آماده چاپ تبدیل می‌کند [@rezai1402].

پاراگراف دوم به صورت خودکار در حالت کتابی دارای **تورفتگی سرخط** است تا جریان خوانش چشم روی صفحه طبیعی و حرفه‌ای باشد. همچنین تمام قواعد نگارشی فارسی مانند یکسان‌سازی «ی» و «ک» و فاصله‌گذاری علائم سجاوندی قابل فعال‌سازی است.

## ویژگی‌های کلیدی این استودیو

در حالت علمی و دانشگاهی، تیترها به صورت خودکار شماره‌گذاری می‌شوند و استنادها در انتهای سند فهرست می‌گردند [@smith2024].

> صفحه‌آرایی خوب دیده نمی‌شود؛ تنها خواندن را لذت‌بخش‌تر و بی‌وقفه می‌کند.

### مقایسه حالت کتابی و علمی

| ویژگی | حالت کتابی (وزیری/رقعی) | حالت علمی (A4 دانشگاهی) |
|---|---|---|
| حاشیه‌ها | آینه‌ای (عطف بزرگ‌تر) | استاندارد دانشگاهی (راست ۳ سم) |
| پاراگراف | تورفتگی سرخط بدون فاصله | فاصله پاراگراف و خط ۱.۵ |
| تیترها | فصل در صفحه جدید | شماره‌گذاری خودکار سلسله‌مراتبی |

<!-- pagebreak -->

# فصل دوم: کار با کد، رفرنس و صفحه‌بندی

با استفاده از دکمه «شکست صفحه» در نوار ابزار، دقیقاً مانند Word می‌توانید هرجا خواستید صفحه جدید شروع کنید.

\`\`\`ts
// نمونه بلوک کد با فونت تک‌عرض و کادر استاندارد
export function greetAuthor(name: string): string {
  return \`سلام \${name}، کتاب شما آماده چاپ است!\`;
}
\`\`\`

[^1]: این یک پانوشت واقعی در ساختار OpenXML است که در فایل خروجی Word دقیقاً در پایین همان صفحه قرار می‌گیرد.
`;

export function createDefaultProject(): BookProject {
  const defaultPreset = BUILTIN_PRESETS[0];
  return {
    id: 'default-book-project',
    name: 'کتاب نمونه md-book',
    updatedAt: new Date().toISOString(),
    markdown: DEFAULT_MARKDOWN,
    bibtex: DEFAULT_BIBTEX,
    cover: {
      enabled: true,
      title: 'راهنمای عملی صفحه‌آرایی با md-book',
      subtitle: 'تبدیل بی‌محدودیت Markdown به فایل Word استاندارد',
      author: 'نویسنده نمونه',
      publisher: 'نشر دیجیتال',
      year: '۱۴۰۵',
    },
    activePresetId: defaultPreset.id,
    style: structuredClone(defaultPreset.config),
  };
}
