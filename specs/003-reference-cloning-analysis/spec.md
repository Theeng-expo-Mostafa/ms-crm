# Spec 003 — الاستنساخ المرجعي الكامل والتحليل المعماري (Reference Cloning & Blueprint)

**التاريخ:** 2026-12-25  
**الحالة:** مكتمل كوثيقة مرجعية ومخطط تنفيذي (Blueprint Ready for Specs 004–006)  
**الأساس:** `agent/cloud-dev-setup` (`ee7df97`) + الدستور `v1.1.0`  
**المرجع الأساسي لقواعد البيانات:** `designing-data-intensive-applications` (DDIA)  
**المرجع الأساسي للحدود والطبقات:** `clean-architecture`  

---

## 1. الهدف والنطاق

تخصيص **Spec 003** حصرياً لـ **الاستحواذ الكامل على أحدث نسخ المشاريع المرجعية الثلاثة، وتشغيلها المؤقت المعزول، والتقاط صورها وتفاعلاتها الفعلية في المتصفح المدمج، واستخراج عقودها عبر `REA CLI`، وإعداد مخطط قواعد البيانات (DDIA) وعقود API والواجهة (Clean Architecture)** قبل بدء أي تعديل تنفيذي في `src/` أو إنشاء ترحيلات جديدة (`016+`).

> **ملاحظة حاسمة:** هذا Spec **تحليلي وتصميمي فقط** — لا يعدّل أي ملف داخل `src/` ولا يضيف أي ترحيل SQL جديد. قاعدة البيانات تبقى عند **16 ترحيلاً (`000`–`015`) و37 جدولاً أساسياً** على PostgreSQL `18.6` (`180006`).

### الأنظمة المرجعية المشمولة في Spec 003
1. **`vocero-crm` (`v2.18.0`, SHA `1ec8aa5d`)** — نواة الـ CRM، صندوق الوارد ثلاثي الأعمدة، Kanban، جهات الاتصال، الحجوزات، استوديو الوكيل، المختبر، النتائج، ومركز الإعدادات.
2. **`OpenWA` (`v0.41.5`, SHA `1442e1b0`)** — محرك WhatsApp Baileys الحقيقي، معالجة LID، منع التكرار، Anti-Ban/Pacing، Webhook Outbox، القوالب، المفاتيح المقيدة، وسجل التدقيق.
3. **`Cognee` (`v1.6.19`, SHA `8cbd05c`)** — الذاكرة المعرفية، مجموعات البيانات، GraphRAG، الجلسات وتكلفة التوكنات، المهارات الإجرائية، ومحرك **HTML5 Canvas 2D Mindmap**.

---

## 2. قصص المستخدم ومعايير القبول

### US1 — تحديث المراجع وعزلها وتشغيلها المؤقت (P1)
يحتاج المالك إلى وجود أحدث نسخ المشاريع المرجعية الثلاثة داخل `_references/` (معزولة تماماً بـ `.gitignore`) وتشغيلها مؤقتاً للتأكد من سلوكها البصري والوظيفي دون المساس بـ `ms_crm_db` أو `ms_crm_test` أو أي فرع إنتاجي.

- **AC1:** تحديث `_references/vocero-crm` (`v2.18.0`) و`_references/openwa` (`v0.41.5`) و`_references/cognee` (`v1.6.19`) وإزالة `.git` الداخلية لضمان عدم تسريبها في Git.
- **AC2:** عزل قاعدة بيانات `vocero-crm` في `vocero_ref_db` المستقلة، و`OpenWA` في ملفات SQLite محلية، و`Cognee` في واجهة معاينة قراءة فقط مع إيقاف جميع العمليات المؤقتة فور انتهاء الالتقاط (عدا `ms_crm_dev_pg`).

### US2 — استخراج الأدلة الساكنة عبر `REA CLI` (P1)
تُوثَّق العقود والمخططات والصفحات عبر `REA CLI` (`rea 7.2.0`) ببصمات SHA-256 ومعرّفات Evidence صريحة دون هلوسة أو افتراضات.

- **AC1:** إتمام **7 تحليلات REA `v2`** تغطي `vocero-db` و`vocero-app` و`vocero-api` و`openwa-engine` و`openwa-dashboard-pages` و`cognee-graph` و`cognee-app` بصفر أخطاء تحليل (`parse_failures: 0`).
- **AC2:** تسجيل حدود التحليل الساكن الـ 18 بوضوح وعدم تفسير غياب الاستكشاف الديناميكي كغياب للقدرات.

### US3 — التحقق البصري الحي عبر المتصفح المدمج (P1)
تُفحَص الشاشات فعلياً في المتصفح المدمج وتُحفَظ فقط اللقطات الموثقة من المضيف (`BROWSER_HOST_FACTS`) داخل `_references/ui-screenshots/` (مُتجاهلة في Git).

- **AC1:** توثيق تدفقات `vocero-crm v2.18.0` بعد تشغيل `pnpm seed:demo` (لقطتا `vocero-inbox.png` و`vocero-agent-lab.png`).
- **AC2:** توثيق `Cognee v1.6.19` بما يشمل لوحة `/dashboard` ومحرك HTML5 Canvas 2D Mindmap (`/knowledge-graph` و`/business`) مع إفصاح صريح بأن الواجهة الخلفية كانت خادم Fixture للقراءة فقط (`cognee-dashboard.png` و`cognee-canvas-mindmap.png`).
- **AC3:** توثيق شاشة الدخول في `OpenWA v0.41.5` (`openwa-login.png`) مع الإفصاح الصريح عن حجب المتصفح الرملي لـ `POST /api/auth/session` قبل وصوله للخادم وتعويض الفجوة بالتحليل الساكن لـ 86 صفحة + `openapi.json`.

### US4 — مخطط DDIA للبيانات وعقود Clean Architecture (P1)
توفير مرجع تصميمي كامل ينقل قدرات المراجع الثلاثة إلى معمارية `MS - CRM` الصرفة (دون استيراد أطر خارجية).

- **AC1:** مطابقة جميع جداول `vocero-crm` (46 جدولاً) وكيانات `OpenWA` (24 كيان TypeORM / 26 جدول `openwa.sqlite` + 7 `main.sqlite`) ونماذج `Cognee` مع مخططات `crm` و`wa_engine` و`memory` في [`data-model.md`](file:///home/antigravity/Theeng-expo-Mostafa/ms-crm/specs/003-reference-cloning-analysis/data-model.md) مع استشهاد صريح بفصول DDIA (الفصول 2، 3، 4، 7، 9، 11، 12).
- **AC2:** تعريف المنافذ (Ports) ونقل DTOs النقية ومسارات Hono HTTP/SSE في [`contracts/api.md`](file:///home/antigravity/Theeng-expo-Mostafa/ms-crm/specs/003-reference-cloning-analysis/contracts/api.md).
- **AC3:** توثيق عقود الواجهة الثنائية اللغة (`ar` RTL / `en` LTR) وإصلاحات الصقل البصري في [`contracts/ui.md`](file:///home/antigravity/Theeng-expo-Mostafa/ms-crm/specs/003-reference-cloning-analysis/contracts/ui.md).

---

## 3. خارج النطاق والمؤجَّل (Deferred)

- **`_references/n8n-workflows/` (مؤجل إلى Spec 007):** بناءً على توجيه الأستاذ مصطفى، تم تأجيل استنساخ وتنفيذ ملفات `n8n` (عقل الوكيل، البافر، Watchdog، ومستورد العمليات) لحين إرفاق النسخ المحدّثة بعد دمج Facebook وInstagram.
- **أي تعديل على `src/` أو الاختبارات أو الترحيلات `000`–`015`:** مؤجل إلى Specs 004–006.

---

## 4. ثوابت المعمارية والتقنية (Non-Goals & Invariants)

1. **بيئة `MS - CRM` الإنتاجية:** Pure JS ESM + JSDoc صارم (`tsc -p jsconfig.json --checkJs --noEmit`) + Hono + `postgres.js` + PostgreSQL `18.6` + Vanilla HTML/CSS/JS + GSAP + HTML5 Canvas 2D.
2. **المحظورات المطلقة داخل `src/`:** لا React، لا Next.js، لا NestJS، لا Drizzle/TypeORM/SQLAlchemy، لا Redis، لا SQLite، لا Python runtime في عملية الخادم الأساسية.
3. **ميزانية الذاكرة:** عملية Node.js واحدة (`src/main.js`) بذاكرة إقلاع خامدة **< 80 MB RSS**.
4. **ثبات السجل:** الترحيلات `000`–`015` غير قابلة للتعديل؛ كل تطور مستقبلي إضافي للأمام فقط (`016+`).
5. **العزل:** `_references/` و`_references/ui-screenshots/` و`graphify-out/` و`.env` و`scratch/` لا تدخل Git إطلاقاً.
