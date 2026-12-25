# Implementation & Roadmap Plan — Spec 003

**الفرع:** `agent/spec-003-reference-cloning`  
**الأساس:** `agent/cloud-dev-setup` (`ee7df97`) | **الدستور:** `v1.1.0`  
**الهدف:** تثبيت مخطط استنساخ مرجعي كامل (`vocero-crm v2.18.0`, `OpenWA v0.41.5`, `Cognee v1.6.19`) محكوم بـ DDIA وClean Architecture قبل كتابة سطر تنفيذ واحد في `src/`.

---

## 1. تدقيق الامتثال لدستور المشروع (`v1.1.0`)

| المبدأ | الحالة | الدليل |
|---|---|---|
| **I. Clean Architecture & SOLID** | ✅ محقق | جميع المنافذ في [`contracts/api.md`](file:///home/antigravity/Theeng-expo-Mostafa/ms-crm/specs/003-reference-cloning-analysis/contracts/api.md) تستخدم DTOs نقية دون استيراد SDKs أو Hono أو `postgres.js`. |
| **II. التقنية المعتمدة** | ✅ محقق | صفر React/Next.js/NestJS/ORM/Redis/SQLite/Python داخل `MS - CRM`؛ الالتزام بـ Pure JS ESM + JSDoc + Hono + PG 18.6 + Vanilla UI + GSAP + HTML5 Canvas 2D. |
| **III. DDIA مرجع أول لقواعد البيانات** | ✅ محقق | [`data-model.md`](file:///home/antigravity/Theeng-expo-Mostafa/ms-crm/specs/003-reference-cloning-analysis/data-model.md) يغطي الفصول 2، 3، 4، 7، 9، 11، 12 (فهارس B-tree/GIN/partial، `SKIP LOCKED` + `lease_epoch`، `Idempotency`، و**صفر Dual Writes** عبر `vector_index_outbox`). |
| **IV. ثبات الترحيلات `000`–`015`** | ✅ محقق | Spec 003 لا يعدّل ولا يضيف أي ملف SQL؛ تبقى القاعدة على 16 ترحيلاً و37 جدولاً أساسياً. |
| **V. التحليل الساكن `REA` + المتصفح المدمج** | ✅ محقق | 7 حزم `REA v2` (`0` parse failures) + 5 لقطات موثقة بـ `BROWSER_HOST_FACTS` في `_references/ui-screenshots/`. |
| **VI. العزل المؤقت للمراجع (`_references/`)** | ✅ محقق | كل المراجع محذوف `.git` منها ومُتجاهلة في Git؛ أُوقفت جميع الخوادم المؤقتة فور انتهاء الالتقاط. |
| **VII. الإفصاح الشفاف عن القيود** | ✅ محقق | موثق صراحةً في [`research.md`](file:///home/antigravity/Theeng-expo-Mostafa/ms-crm/specs/003-reference-cloning-analysis/research.md) (Fixture API لـ Cognee، قيد Proxy 403 على OpenWA بعد الدخول، وتأجيل `n8n`). |

---

## 2. خارطة طريق التنفيذ المتسلسلة (بعد اعتماد Spec 003)

### المرحلة التالية — **Spec 004: الذاكرة والمعرفة ورسم المعرفة (`Cognee v1.6.19` Parity)**
- **الترحيلات:** `016_memory_pipeline_vector_outbox.sql` + `017_memory_graph_metrics_skills.sql`.
- **النطاق والمحولات:** `src/domain/memory/` + `memory-repository.port.js` + `memory-vector.port.js` + `graph-query.port.js` + `postgres-graph.js` (`WITH RECURSIVE ... CYCLE`) + `vector-lancedb.js` (مشتق من `vector_index_outbox`).
- **الواجهة:** استبدال شاشات `upcoming_module` الـ 7 بشاشات حقيقية متكاملة تتضمن **HTML5 Canvas 2D Mindmap** المنقول من `cognee-frontend/src/modules/business/canvas/` وويدجت حقيقية في `/memory/overview` (بدل Cloud upsells).

### المرحلة التي تليها — **Spec 005: محرك الواتساب والقنوات الحقيقية (`OpenWA v0.41.5` Parity)**
- **الترحيل:** `018_wa_engine_real_parity.sql` (`wa_lid_mappings`, `wa_send_idempotency_keys`, `wa_message_batches`, `wa_message_batch_results`, `wa_pacing_state`, `wa_webhook_outbox`, `wa_status_updates`).
- **المحرك والمحولات:** استبدال stubs في `baileys-engine.js` و`meta-whatsapp.js` و`wa-admin.js:190` بربط فعلي لـ `@whiskeysockets/baileys` (QR/Pairing/Auth State مشفر/Proxy/`SIMULATE_TYPING`/`SEND_PACING`/`quiet_hours`) وMeta Graph API مع `Idempotency-Key` و`HMAC-SHA256` Webhook Outbox.
- **الواجهة:** ترقية الشاشات الـ 11 تحت `/whatsapp/*` برسوم 24h/7d/30d وفحص LID وBatch Tester.

### المرحلة التي تليها — **Spec 006: تكافؤ الـ CRM الكامل والصقل البصري (`vocero-crm v2.18.0` Parity)**
- **الترحيلات:** `019_crm_vocero_parity.sql` + `020_crm_calendar_automation_ads.sql`.
- **الوظائف والشاشات:**
  - `/inbox` ثلاثي الأعمدة (Pins، تبويبات، Reactions، Notes، Quick Replies، نافذة 24h، مفتاح AI، `Ficha`).
  - `/pipeline` (إدارة المراحل + المبالغ)، `/contacts` (CRUD + CSV Import/Export)، `/bookings` (مفعّل دون 404)، `/results` (4 أقسام شاملة Attribution/Ads).
  - `/agent` (استوديو الوكيل + قاعدة المعرفة KB)، `/lab` (مختبر 6 سيناريوهات)، `/settings/*` (14 صفحة فرعية موحّدة).
  - الصقل البصري: تحميل `gsap`، تضمين `src/web/fonts/`، `Ambient Blobs`، `Odometer`، وإصلاح `/favicon.ico` وشارة حالة SSE.

### المرحلة المؤجلة — **Spec 007: عقل الوكيل والأتمتة (`n8n-workflows` — بعد إرفاق النسخ المحدّثة)**
- دمج ملفات `n8n` المحدّثة (بعد دمج Facebook وInstagram من طرف الأستاذ مصطفى) وبناء `src/domain/agent/`, البافر، الحراس، `Watchdog`، ومستورد العمليات.

---

## 3. بوابات التحقق لكل Spec قادم
- كل Spec جديد ينشئ فرعاً مستقلاً ويُراجَع بـ:
  1. `npm run check` (`0` أخطاء JSDoc/TS)
  2. اختبارات الوحدة والتكامل (شاملة DDIA `EXPLAIN ANALYZE` واختبار عزل المستأجرين)
  3. فحص حي بالمتصفح المدمج في `ar` RTL و`en` LTR
  4. تحديث `graphify update .` و`PROJECT_MAP.md`
  5. `npm run verify:quickstart` (ذاكرة إقلاع خامدة **< 80 MB RSS**).
