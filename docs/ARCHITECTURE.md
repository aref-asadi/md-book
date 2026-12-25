# معماری سیستم `md-book`

## نمای کلی
`md-book` یک اپلیکیشن React + TypeScript + Vite (۱۰۰٪ سمت کاربر) است که بدون نیاز به سرور بک‌اند، فایل‌های Markdown چندبخشی را از مرورگر یا مستقیم از **GitHub REST API** دریافت کرده و به فایل Word استاندارد (`.docx` / OpenXML) تبدیل می‌کند.

## ماژول‌های اصلی (`src/`)
- **`src/App.tsx` + `src/styles/studio-lite.css`:** پوسته سبک ۲ستونه (سایدبار تنظیمات + ادیتور تمام‌عرض CodeMirror 6) بدون بخش پیش‌نمایش و بهینه‌شده برای موبایل و دسکتاپ.
- **`src/components/WorkspaceStudioModal.tsx` + `src/services/githubWorkspace.ts`:**
  - اتصال مستقیم به GitHub API (خواندن زنده درخت `workspace/`، دریافت و تجمیع خودکار فایل‌های `.md` به ترتیب عددی، دانلود تصاویر `assets/` و `references.json`).
  - ویزارد ساخت پروژه کتاب (آپلود چندتایی فصل‌ها + مرتب‌سازی + جلد) و پروژه پایان‌نامه (پروپوزال + متریال‌ها بدون فرم دستی) و ثبت `00-meta.md` + `TASK.md` در گیت‌هاب.
- **`src/engine/docxCompiler.ts` + `src/engine/docxPostProcessor.ts`:**
  - کامپایلر Markdown به OpenXML (پشتیبانی کامل RTL/BiDi، تیترهای چندسطحی، `TOC`، فیلدهای `SEQ`، جداول سه‌خطی و شبکه‌ای، نقل‌قول‌های تحریریه‌ای، کپشن‌ها، پاورقی‌های چندپاراگرافی، فرمول‌های OMML از طریق `mathToOmml.ts`، منابع Vancouver/APA/Chicago و جاسازی فونت‌های `.odttf`).
- **`src/engine/docxImporter.ts` + `src/engine/referenceDocxParser.ts`:** ورود فایل‌های Word موجود به Markdown و استخراج استایل از قالب مرجع `.docx`.
- **`src/presets/index.ts`:** پریست‌های آماده از جمله `book-startuplab-editorial` (پاب‌لب) و `academic-alborz-thesis` (پایان‌نامه علوم پزشکی البرز).
- **`src/storage/db.ts` + `src/services/fontVault.ts` + `src/services/mediaVault.ts`:** ذخیره‌سازی محلی پروژه‌ها، فونت‌ها و تصاویر در IndexedDB مرورگر.
