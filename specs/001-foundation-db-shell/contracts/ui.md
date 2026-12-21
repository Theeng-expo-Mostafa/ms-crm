# App Shell and Localization Contract

## Layout and reference

Serve a same-origin sign-in view and application shell. Use the palette and visual vocabulary from [project reference](../../../reference-ui.html/index.html): #0A0A0F background, #111118 panels, #8B5CF6 accent and #F59E0B highlight, translucent glass panels, soft ambient shapes, TheYearofTheCamel headings when the project has usable assets, and IBM Plex Sans Arabic, Cairo, Inter and system fallbacks. Use GSAP for brief optional transitions and respect prefers-reduced-motion. Reserve Canvas for the later graph workspace. Use local licensed assets and fallback fonts when an asset is absent. The reference portfolio's content stays out of the CRM views.

## Main navigation and views

| Path | العربية | English | Visible outcome |
| --- | --- | --- | --- |
| /login | تسجيل الدخول | Sign in | Organization, email and password. Generic localized failure and pending state. |
| /inbox | المحادثات | Inbox | Conversation list, selected thread and contact summary; live refresh preserves the selection when it still exists. |
| /pipeline | خط البيع | Pipeline | Ordered stage columns and lead cards; stage moves work by keyboard-accessible control and reflect committed state. |
| /contacts | جهات الاتصال | Contacts | Searchable list with contact name, phone and email. |
| /bookings | المواعيد | Bookings | Date-filtered booking list grouped by local calendar day; localized status, time and title. |
| /results | النتائج | Results | Date-filtered counts from the Results contract. |
| /whatsapp/:section | بوابة الواتساب ▾ | WhatsApp Gateway | Navigable shell destination with a localized upcoming-module state. |
| /memory/:section | الذاكرة والمعرفة ▾ | Memory & Knowledge | Navigable shell destination with a localized upcoming-module state. |

The portal destinations use these exact slugs and are limited to the defined entries.

| Menu | Slug | العربية | English |
| --- | --- | --- | --- |
| WhatsApp | dashboard | لوحة التحكم | Dashboard |
| WhatsApp | sessions | الجلسات | Sessions |
| WhatsApp | chats | المحادثات | Chats |
| WhatsApp | number-checker | فاحص الأرقام | Number Checker |
| WhatsApp | webhooks | الويب هوك | Webhooks |
| WhatsApp | templates | القوالب | Templates |
| WhatsApp | api-keys | مفاتيح API | API Keys |
| WhatsApp | message-test | اختبار الرسائل | Message Test |
| WhatsApp | infrastructure | البنية التحتية | Infrastructure |
| WhatsApp | add-ons | الإضافات | Add-ons |
| WhatsApp | audit-logs | السجلات | Logs |
| Memory | overview | نظرة عامة | Overview |
| Memory | datasets | قواعد المعرفة | Datasets |
| Memory | sessions | الجلسات | Sessions |
| Memory | skills | المهارات | Skills |
| Memory | graph | الرسم البياني | Graph |
| Memory | search | البحث | Search |
| Memory | integrations | التكاملات ومفاتيح API | Integrations & API Keys |

## Locale, accessibility and states

- Only ar and en exist. Missing/invalid preference defaults to ar. Set html lang and dir before rendering; Arabic is RTL and English is LTR. Use matching dictionaries in src/web/i18n/ar.js and src/web/i18n/en.js and Intl for dates/numbers. Keep business record contents verbatim.
- Store ms_crm_locale for one year with Path=/, SameSite=Lax and Secure on HTTPS. Server reads and validates it. Change it via the API, then preserve current route and restore focus when showing the updated locale.
- Use CSS logical properties. At 375px show a compact toggle for the navigation drawer and stack Inbox panels. At 1440px show the persistent sidebar and side-by-side Inbox panels. Test both sizes and languages for unintended horizontal page scrolling and readable focus.
- Use native buttons with aria-expanded/aria-controls for the two menus. Enter/Space toggles; Tab reaches open links, Escape closes and returns focus to the button. The active link uses aria-current. Include translated loading, empty, reconnecting, expired-session and failure states. Announce live refresh unobtrusively.

