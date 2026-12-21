# MS - CRM — الخطة المعمارية والتنفيذية النهائية الشاملة (Master Architecture & Build Plan v2.0)

**اسم المشروع:** `MS - CRM` (نظام إدارة علاقات العملاء والوكيل الذكي الموحد — نسخة مملوكة 100%)
**المالك والمعماري المشرف:** الأستاذ مصطفى السيد
**مسار المشروع الرئيسي:** `E:\web site + n8n\WhatsApp\MS - CRM`
**مسار خادم الذاكرة المركزي للأيجنتات (منفصل تماماً عن المشروع):** `E:\Programs\cognee`
**المرجع المحلي المعرّب المحمي (للقراءة والنسخ فقط — يُمنع المساس به):** `E:\web site + n8n\WhatsApp\vocero-crm` (الفرع `codex/i18n-ar-en`)
**نطاق التشغيل:** يعمل محلياً على Windows 11 Native (للتطوير على أضعف الأجهزة بدون Docker) ويعمل إنتاجياً على أي Linux VPS اقتصادي (حتى 1GB–2GB RAM) مع توفير `deploy/docker-compose.prod.yml` للنشر السحابي الاختياري.

---

## 0. المصادر المرجعية المثبتة داخل المشروع (Verified Reference Map)

على وكيل التنفيذ (**Antigravity** أو أي وكيل مستقبلي) قراءة وفحص هذه المصادر الموثّقة قبل كتابة أو تعديل أي سطر كود:

1. **الوثائق المعمارية وقرارات المالك (إلزامية — لا يُحاد عنها):**
   - `docs/architecture/01-core-vision-and-stack.md` — قرارات التقنية، خفة الكود، قاعدة البيانات، واستنساخ واجهتي OpenWA و Cognee.
   - `docs/architecture/02-n8n-logic-and-agent-patterns.md` — منطق البافر، Multi-Agent، Guardrails، Watchdog، و Ops Brain.
2. **الكتب الهندسية الحاكمة (المرجع الأساسي لكل قرار تصميمي):**
   - `docs/books/CleanArchitectureBook.pdf` — *Clean Architecture* (Robert C. Martin): Modular Monolith، Dependency Rule، Ports & Adapters.
   - `docs/books/DesigningDataIntensiveApplications (1).pdf` — *DDIA* (Martin Kleppmann): Declarative SQL، MVCC، Idempotency، Covering/Partial Indexes، Transactional Outbox.
3. **المرجع البصري (UI Design System & Screenshots):**
   - `reference-ui.html/index.html` — الهوية الداكنة الزجاجية (`#0A0A0F`، `#111118`، `#8B5CF6`، `#F59E0B`، خطوط `TheYearofTheCamel` + `IBM Plex Sans Arabic` + `Cairo` + `Inter`، `Ambient Blobs`، `GSAP`، `Odometer`).
   - `_references/ui-screenshots/` — صور مرجعية للواجهات المستهدفة (لوحة OpenWA العربية بـ 11 شاشة + واجهة Cognee Graph Mindmap + شاشة Sessions).
4. **مرجع منطق الوكيل والورك فلوهات (`_references/n8n-workflows/`):**
   - `_references/n8n-workflows/OpenWA WhatsApp Chatbot - v2.json` (بافر التجميع، Multimodal، 3 Specialists، Final Guard، محاكاة الكتابة التكيفية).
   - `_references/n8n-workflows/Narouz Plus CRM Projection.json` (نمط Outbox & Lease Projection).
   - `_references/n8n-workflows/Narouz_Plus V1- RAG Chatbot (1).json` (عقل عمليات الإدارة، RBAC، استيراد Excel/CSV/TXT، دورة الاعتماد الذرية).
   - `_references/n8n-workflows/Narouz Sales Dispatch & Hold Watchdog (1).json` (فك الحجوزات المنتهية، استعادة البافر العالق `reclaim_stale`، إشعارات المبيعات).
5. **المستودعات المرجعية للتحليل الهندسي العكسي فقط (`_references/` — يُجهزها الوكيل في المرحلة 2):**
   - `_references/vocero-crm/` — مستنسخ للقراءة فقط من `E:\web site + n8n\WhatsApp\vocero-crm` (المستودع: `Theeng-expo-Mostafa/vocero-crm`).
   - `_references/openwa/` — ملفات الكود المصدري لـ `rmyndharis/OpenWA` (بدون `node_modules` / `dist` / `.git`).
   - `_references/cognee/` — ملفات الكود المصدري لـ `topoteretes/cognee` (بدون `.venv` / `.git`).

---

## 1. القرارات الهندسية الصارمة والمحسومة (Non-Negotiable Tech Stack & Rules)

1. **الاستنساخ المعماري الخالص (Pure Architectural Cloning):**
   - يُحظر تشغيل `OpenWA` (NestJS/TypeORM) أو `Cognee` (Python/FastAPI) أو `Next.js` كخدمات داخل `MS - CRM`.
   - يُبنى **`MS - CRM`** كـ **Modular Monolith** في **عملية Node.js واحدة فائقة الخفة (~60–80MB RAM)** تطبق *Clean Architecture* بحدود داخلية صارمة.
   - **استقلال كامل عن `E:\Programs\cognee`:** لا يوجد أي اتصال أو جسر بين `MS - CRM` وبين `E:\Programs\cognee`؛ الأخير مخصص حصراً لذاكرة الأيجنتات البرمجية على جهازك (Antigravity وغيره).
2. **لغة البرمجة والإطار (Zero-Bloat Stack):**
   - **اللغة:** **Pure JavaScript (ES Modules `.js`) + توثيق الأنواع بـ JSDoc (`tsc --checkJs --noEmit`)** — تشغيل فوري على Node.js بدون خطوة Build/Compile، مع فحص أنواع ساكن كامل وقت التطوير.
   - **الخادم (Backend):** **Node.js + Hono** (REST API + Webhooks + Real-Time SSE + Session Auth).
   - **الواجهة (Frontend):** **Pure HTML5 + CSS3 (Dark Glassmorphism) + Vanilla JS (ES Modules) + GSAP + HTML5 Canvas (للجراف التفاعلي)** — صفر React/Next.js، تحميل فوري، وثنائية اللغة أصيلة (**العربية RTL كافتراضي** + **الإنجليزية LTR فقط**).
   - **قاعدة البيانات:** **PostgreSQL 18.6 وحدها — بدون Redis نهائياً** (عبر مكتبة **`postgres.js`** السريعة مباشرة باستعلامات SQL تصرّفية بدون ORM ثقيل).
     - على أي Linux VPS: `pgvector` داخل نفس PostgreSQL.
     - على Windows محلياً (بدون `pgvector.dll`): محرك **`@lancedb/lancedb`** المدمج كـ Vector Store بديل خلف نفس منفذ `MemoryPort` دون تغيير سطر واحد في النطاق الداخلي.
3. **بروتوكول الأدوات والتوثيق الإلزامي لوكيل التنفيذ:**
   - **REA MCP (`rea-agents`):** فحص المراجع (`_references/`) والاعتماديات وتوقيعات الدوال عبر REA قبل كتابة أي وحدة.
   - **Ghidra:** تُستخدم عند فحص أي ملفات ثنائية (Native Binaries) إذا لزم الأمر.
   - **Graphify & `PROJECT_MAP.md`:** بعد **كل خطوة فرعية**، تشغيل `graphify update .` مع ضمان توليد وتحديث **`graphify-out/graph.html`** (للفتح التفاعلي في المتصفح) و **`graphify-out/graph.json`** و **`graphify-out/GRAPH_REPORT.md`**، وتحديث **`PROJECT_MAP.md`** فوراً.

---

## 2. هندسة قاعدة البيانات الموحدة `ms_crm_db` (DDIA Production Schema)

قاعدة بيانات PostgreSQL واحدة (`ms_crm_db`) مقسمة منطقياً إلى **3 مخططات معزولة (Schemas)** لضمان التنظيم العالي ووضوح الملكية ومنع أي تصادم:

### أ. مخطط `crm` (النواة العلائقية + البافر + الحجز الذري + الـ Outbox)
- **الجداول الأساسية:** `users`, `sessions`, `organizations`, `members`, `contacts`, `conversations`, `messages`, `media_assets`, `pipeline_stages`, `leads`, `lead_stage_events` (Append-Only — لا تعديل على الماضي), `bookings`, `agent_profiles`, `ai_credentials` (مشفرة بـ `AES-256-GCM`), `channel_credentials` (Meta WhatsApp / Instagram / Messenger / TikTok — مشفرة بـ `AES-256-GCM`).
- **جداول المرونة والذكاء (معممة من الورك فلوهات لأي مشروع):**
  - `catalog_items`: كتالوج المنتجات/الباقات/العقارات/الخدمات الديناميكي لكل منظمة (JSONB مرن للمواصفات + أعمدة مفهرسة للسعر والفئة والحالة `AVAILABLE | SOFT_LOCKED | HARD_RESERVED | SOLD | REVOKED`).
  - `soft_holds`: جدول الحجز الذري المؤقت (`TTL` قابل للتخصيص، مثلاً 15–25 دقيقة) بـ `UNIQUE` جزئي يمنع الحجز المزدوج (`Race Condition`) على مستوى محرك SQL.
  - `inbound_buffer`: بافر تجميع الرسائل المتتالية (`Quiet-Window Debouncer` — ينتظر توقف العميل ثم يدمج أي عدد من الرسائل النصية/الصوتية/الصورية في دفعة واحدة بقفل ذري `claim_token` عبر `FOR UPDATE SKIP LOCKED`).
  - `dispatch_outbox`: طابور إشعارات المبيعات والمزامنة الاختيارية (Google Sheets / Webhooks / Telegram) بتوكن تأجير (`lease_token`).
  - `guardrail_rules`: كلمات ممنوعة وسياسات أمان مخصصة لكل منظمة يضبطها صاحب المشروع من الواجهة.
- **قواعد DDIA والفهارس الإلزامية:**
  - `UNIQUE (organization_id, channel, external_message_id) WHERE external_message_id IS NOT NULL` + `INSERT ... ON CONFLICT DO NOTHING` (منع تكرار 100%).
  - فهرس تغطية مركب: `idx_messages_org_ext_status` على `(organization_id, external_message_id, status) INCLUDE (conversation_id)` لتحديث `ACK` الأحادي (`pending -> sent -> delivered -> read`) بـ `Index-Only Scan < 0.5ms`.
  - فهرس مركب لصندوق الوارد: `idx_conversations_org_channel_last` على `(organization_id, channel, last_message_at DESC)`.

### ب. مخطط `wa_engine` (محرك الواتساب المستنسخ من OpenWA بدون TypeORM)
- `wa_sessions` (تعدد الجلسات، الحالة، رقم الهاتف، البروكسي، إعدادات محاكاة الكتابة `SIMULATE_TYPING` والتدرج الآمن `SEND_PACING`).
- `wa_auth_state` (مفاتيح اعتماد Baileys مشفرة بـ `AES-256-GCM`).
- `wa_webhooks` و `wa_webhook_deliveries` (توقيع `HMAC-SHA256` وسجل المحاولات وإعادة الإرسال).
- `wa_api_keys` (مفاتيح مقيدة بالجلسات والمحادثات `Session-scoped` & `Chat-scoped`).
- `wa_templates`, `wa_automation_rules`, `wa_audit_logs`, `wa_message_stats` (لتغذية لوحة تحليلات الرسائل).

### ج. مخطط `memory` (محرك الذاكرة والـ GraphRAG المستنسخ من Cognee)
- `datasets`, `documents`, `document_chunks`, `session_turns` (ذاكرة الجلسة بشارات `REMEMBER` و `SAVED` + تكلفة الجلسة + توقيت النشاط).
- `graph_nodes` (الكيانات وأنواعها ومصادرها وإحداثيات التجميع `community_id`) و `graph_edges` (العلاقات المفسرة والموزونة — تُستعلم بـ `Recursive CTEs` في SQL).
- `skills` (مهارات ومعارف متكررة للوكيل) و `memory_api_keys`.
- **الطبقة الشعاعية المشتقة (Derived Vector Index):** `pgvector` (`vector(768)` أو `vector(1536)` موحّد حسب موديل التضمين) على السيرفر، و `LanceDB` محلياً على Windows خلف نفس `MemoryPort`.

---

## 3. هيكل الكود المصدري النظيف (`E:\web site + n8n\WhatsApp\MS - CRM`)

```text
E:\web site + n8n\WhatsApp\MS - CRM\
├── plan.md                          # هذه الخطة التنفيذية النهائية المعتمدة
├── PROJECT_MAP.md                   # خريطة المشروع الحية (تُحدّث بعد كل خطوة)
├── package.json                     # Pure JS ESM ("type": "module") + Hono + postgres + baileys + lancedb
├── jsconfig.json                    # تفعيل checkJs: true لفحص الأنواع بـ JSDoc
├── docs/
│   ├── books/                       # DDIA + Clean Architecture
│   └── architecture/                # 01-core-vision-and-stack.md + 02-n8n-logic-and-agent-patterns.md
├── _references/                     # مراجع تحليلية للقراءة فقط (REA & Graphify)
│   ├── vocero-crm/                  # مرجع المنطق والتعريب العربي/الإنجليزي
│   ├── openwa/                      # مرجع معمارية وواجهة OpenWA
│   ├── cognee/                      # مرجع معمارية وواجهة Cognee
│   ├── n8n-workflows/               # الورك فلوهات الأربعة المصدّرة كـ JSON
│   └── ui-screenshots/              # الصور المرجعية للواجهات
├── reference-ui.html/index.html     # المرجع البصري للتصميم الداكن الزجاجي
├── graphify-out/                    # graph.html (للمتصفح) + graph.json + GRAPH_REPORT.md
├── src/
│   ├── main.js                      # نقطة التشغيل الوحيدة (Hono Server + Watchdog + Engines)
│   ├── domain/                      # الطبقة 1: قواعد العمل الخالصة (بلا اعتماديات خارجية)
│   │   ├── crm/                     # Contacts, Conversations, Pipeline, Bookings, Catalog, Holds
│   │   ├── agent/                   # Orchestrator, Specialists, FinalGuard, PromptBuilder
│   │   ├── wa/                      # SessionLifecycle, AntiBanPacing, TypingSimulator
│   │   └── memory/                  # Remember/Recall/Improve/Forget, GraphModel
│   ├── application/                 # الطبقة 2: حالات الاستخدام والمنافذ (Ports & Use Cases)
│   │   ├── ports/                   # whatsapp.port.js, memory.port.js, llm.port.js, media.port.js
│   │   └── use-cases/               # ingest-message.js, process-batch.js, run-agent.js, ops-import.js
│   ├── infrastructure/              # الطبقة 3: المحولات والتفاصيل التقنية (Adapters)
│   │   ├── db/                      # postgres.js pool, migrations/*.sql, declarative repositories
│   │   ├── crypto/                  # aes-256-gcm.js, hmac.js
│   │   ├── http/                    # Hono routes, auth middleware, SSE event bus
│   │   ├── channels/                # baileys-engine.js, meta-wa.js, instagram.js, messenger.js, tiktok.js
│   │   ├── ai/                      # openrouter-client.js (Primary + Fallback), whisper.js, vision.js
│   │   ├── memory/                  # postgres-graph.js, vector-lancedb.js, vector-pgvector.js
│   │   └── watchdog/                # 1-min ticker (expire_holds, reclaim_stale_buffer, outbox_dispatch)
│   └── web/                         # الطبقة 4: الواجهة العصرية الخفيفة (Pure HTML/CSS/Vanilla JS)
│       ├── index.html               # App Shell (Sidebar + Dropdowns + RTL/LTR + Ambient Blobs)
│       ├── styles/                  # tokens.css, glassmorphism.css, animations.css
│       ├── fonts/                   # TheYearofTheCamel + IBM Plex Sans Arabic + Cairo + Inter
│       ├── i18n/                    # ar.js (الافتراضي RTL) + en.js (LTR)
│       └── modules/                 # inbox, pipeline, contacts, bookings, agent-lab, results,
│                                    # wa-gateway (11 شاشة), memory-graph (7 شاشات + Canvas Mindmap), settings
├── data/                            # بيانات التشغيل المحلي (pg-cluster, embedded-pg-bin, wa-sessions, lancedb)
├── scripts/                         # start-pg.ps1, migrate.js, dev.ps1, verify-ddia.js
└── deploy/                          # Dockerfile (خفيف Node 22 Alpine) + docker-compose.prod.yml (pgvector)
```

---

## 4. خارطة التنفيذ التفصيلية المرتبة (7 مراحل بـ Checkpoints إلزامية)

### المرحلة 1: ترحيل وتشغيل `Cognee` المركزي في `E:\Programs\cognee` + تجهيز `Graphify` للمتصفح
1. **ترحيل `Cognee` المستقل للأيجنتات:**
   - نقل `apps/cognee` بالكامل (مع `.venv` و `.env`) إلى `E:\Programs\cognee`.
   - تهيئة مستودع Git نظيف داخل `E:\Programs\cognee` (`git init` + commit أولي).
   - تشغيل خادم Cognee API على المنفذ `8000` + تشغيل واجهة **Cognee Web UI** (`cognee-frontend`) على المنفذ **`3001`** وفتحها في المتصفح لاستعراض ذاكرة الأيجنتات والـ Graph.
   - ربط **Antigravity** أولاً بخادم `E:\Programs\cognee` عبر `cognee-mcp` (باسم `antigravity_memory`) واختبار حفظ واسترجاع حقيقة وتأكيد ظهورها بصرياً في المتصفح.
2. **ضبط `Graphify` التفاعلي في المتصفح:**
   - التحقق من ملف `graphify-out/graph.html` (موجود حالياً بحجم ~3 MB) والتأكد من إمكانية فتحه مباشرة في المتصفح أو عبر خادم محلي بسيط، وضبط `.graphifyrc` بـ `viz_node_limit=0` ليتحدث تلقائياً بعد كل مرحلة.

### المرحلة 2: تنظيف `MS - CRM` وتجهيز مجلد المراجع (`_references/`)
1. **حماية الأصل وتنظيف الفولدر:**
   - عدم لمس `E:\web site + n8n\WhatsApp\vocero-crm` بأي شكل.
   - نسخ الكود المصدري النظيف (بدون `node_modules` / `.next` / `.git` / `.venv` / `dist`) إلى:
     - `_references/vocero-crm/`
     - `_references/openwa/`
     - `_references/cognee/`
   - حذف مجلد `apps/` القديم بالكامل من `MS - CRM` ليصبح المشروع نظيفاً 100% ومهيأً للبناء من الصفر.
2. **فحص وتحديث الخريطة:**
   - تشغيل `graphify update .` وتوليد `graphify-out/graph.html` المحدّث، وتحديث `PROJECT_MAP.md`.

### المرحلة 3: تأسيس النواة وقاعدة البيانات التصرّفية (`Pure JS + Hono + PostgreSQL`)
1. تهيئة `package.json` (`"type": "module"`) و `jsconfig.json` (`checkJs: true`) وتثبيت الحزم الخفيفة فقط (`hono`, `@hono/node-server`, `postgres`, `zod`, `@whiskeysockets/baileys`, `@lancedb/lancedb`, `qrcode`).
2. إنشاء قاعدة البيانات الموحدة `ms_crm_db` وتطبيق ملفات SQL Migrations للمخططات الثلاثة (`crm`, `wa_engine`, `memory`) مع جميع الفهارس التغطية والجزئية (`DDIA`) واختبارها بـ `EXPLAIN (ANALYZE, BUFFERS)`.
3. بناء طبقة التشفير (`AES-256-GCM` + `HMAC-SHA256`)، المصادقة (`Auth`)، محرك البث اللحظي (`SSE`)، ونظام التعريب الثنائي (`src/web/i18n/ar.js` و `en.js` مع الكوكي `ms_crm_locale`).
4. بناء واجهة الـ App Shell الداكنة الزجاجية ونقل شاشات نواة الـ CRM (المحادثات، خط البيع Kanban، جهات الاتصال، المواعيد، المختبر، النتائج) بأسلوب **Pure HTML/CSS/Vanilla JS + GSAP + Odometer**.

### المرحلة 4: استنساخ بوابة الواتساب الكاملة (`wa_engine` + قائمة `بوابة الواتساب ▾` بـ 11 شاشة) + تعدد القنوات
1. تحليل `_references/openwa` بأدوات **REA MCP** وبناء محرك `baileys-engine.js` خفيف داخل `src/infrastructure/channels/` مع:
   - تعدد الجلسات، توليد QR Code و Pairing Code، تشفير بيانات الاعتماد في `wa_engine.wa_auth_state`.
   - نظام الحماية من الحظر الكامل: محاكاة الكتابة البشرية التكيفية (`composing` + تأخير متناسب مع طول النص `1.5s–6s`)، التدرج الآمن للأرقام الجديدة (`SEND_PACING`)، ودعم البروكسي لكل جلسة، وإلغاء قيد نافذة الـ 24 ساعة.
2. بناء محولات القنوات الرسمية (Meta Cloud API للواتساب + Instagram DMs + Messenger + TikTok) خلف منفذ `WhatsAppPort / ChannelPort`.
3. بناء القائمة المنسدلة **`بوابة الواتساب ▾`** بجميع شاشاتها الـ 11 المطابقة لصورة OpenWA:
   *(لوحة التحكم وتحليلات الرسائل | الجلسات | المحادثات | فاحص الأرقام | الويب هوك | القوالب | مفاتيح API | اختبار الرسائل | البنية التحتية | الإضافات | السجلات)*.

### المرحلة 5: استنساخ محرك الذاكرة والـ GraphRAG الكامل (`memory` + قائمة `الذاكرة والمعرفة ▾` بـ 7 شاشات)
1. تحليل `_references/cognee` بأدوات **REA MCP** وبناء `src/domain/memory/` و `src/infrastructure/memory/`:
   - تطبيق العمليات الأربع (`remember`, `recall`, `improve`, `forget`) مع استخراج الكيانات والعلاقات وحفظها في `memory.graph_nodes` و `memory.graph_edges` والبحث الشعاعي الهجين (`LanceDB` محلياً / `pgvector` على السيرفر).
2. بناء القائمة المنسدلة **`الذاكرة والمعرفة ▾`** بجميع شاشاتها الـ 7 المطابقة لصورتي Cognee:
   *(نظرة عامة | قواعد المعرفة Datasets ورفع الملفات | الجلسات Sessions بسجل الأدوار وشارات REMEMBER/SAVED | المهارات Skills | الرسم البياني التفاعلي Graph Mindmap بـ HTML5 Canvas + Minimap + سؤال حي يضيء المسار + بطاقة see what it used | البحث Search | التكاملات ومفاتيح API)*.

### المرحلة 6: بناء عقل الإيجنت الذكي + البافر + الحراس + الـ Watchdog + مساعد الإدارة (مستخلص من الـ 4 ورك فلوهات)
1. **بافر الرسائل المتتالية والوسائط (`Inbound Multimodal + Quiet-Window Buffer`):**
   - تفريغ الصوتيات (Whisper) ووصف الصور (Vision) وإخفاء الأرقام الحساسة (مثل الرقم القومي).
   - تجميع أي عدد من الرسائل المتتالية من العميل في `crm.inbound_buffer` وانتظار هدوء العميل (`Quiet Window` قابل للتعديل، افتراضي 4–6 ثوانٍ) ثم سحب الدفعة كرسالة واحدة متكاملة بقفل ذري (`FOR UPDATE SKIP LOCKED`)؛ ويعمل بنفس الكفاءة على واتساب وماسنجر وإنستجرام وتيك توك.
2. **فريق الوكلاء المرن (`Orchestrator + Pluggable Specialists`):**
   - منسّق حواري بشري يتكيف مع أي نشاط تجاري + أدوات/متخصصون مرنون: (1) البحث في الكتالوج/الأسعار من SQL، (2) الحجز المؤقت الذري `Soft Hold TTL`، (3) استرجاع الذاكرة من `MemoryPort`، (4) تسجيل وتقييم العميل والتحويل البشري `Handoff`، مع دعم **موديل أساسي + موديل احتياطي (`Fallback Model`)** عبر OpenRouter أو أي مزود OpenAI-Compatible.
3. **حراس الأمان ومنع الهلوسة (`Guardrails Pipeline`):**
   - **الآن (أساسي ومفعّل فوراً):** **الحارس الحتمي (`Deterministic Final Guard` — كود JS صرف بصفر توكنز)** يراجع كل رد قبل الإرسال ليتحقق من مطابقة كل سعر/رقم/تأكيد حجز لمخرجات SQL الفعلية في نفس الدور، ويحذف الكلمات الممنوعة المخصصة للمشروع، ويمنع تسرب JSON أو المصطلحات التقنية، ويصلح الردود المقصوصة.
   - **لاحقاً (نقطة توسعة اختيارية تسبق الحارس الحتمي):** إضافة **بوابة التصنيف والامتثال السريعة (`Jev Gatekeeper / Jev Guard`)** لتعمل قبل الحارس الحتمي بالترتيب: `LLM Reply -> [Jev Guard (لاحقاً)] -> Deterministic Final Guard -> Send`.
4. **الحارس الزمني ومساعد الإدارة (`Watchdog & Smart Ops Assistant`):**
   - جدولة داخلية كل دقيقة: فك الحجوزات المؤقتة المنتهية + استعادة دفعات البافر العالقة (`reclaim_stale`) + صرف طابور إشعارات المبيعات والمزامنة الاختيارية (`dispatch_outbox`).
   - وحدة استيراد ذكية لملفات `Excel / CSV / TXT` مع دورة فحص واعتماد ذرية للمالك والموظفين (`CHECK -> SUBMIT -> APPROVE/REJECT`).

### المرحلة 7: الصقل البصري النهائي + الاختبارات والجاهزية الإنتاجية
1. تطبيق الهوية البصرية الكاملة من `reference-ui.html/index.html` على جميع شاشات النظام باللغتين العربية (`RTL`) والإنجليزية (`LTR`) ومطابقة الأداء البصري من 375px حتى 1440px.
2. تشغيل اختبارات الوحدة والتزامن (10 طلبات حجز متزامنة، 5 رسائل متتالية في 3 ثوانٍ، اختبارات منع الهلوسة) + فحص `tsc --noEmit` (`0 errors`) + فحص `EXPLAIN (ANALYZE, BUFFERS)`.
3. تجهيز `scripts/dev.ps1` للتشغيل المحلي بأمر واحد + `deploy/Dockerfile` و `deploy/docker-compose.prod.yml` (مع عائلة `pgvector/pgvector:pg18` وتثبيت صورة PostgreSQL 18.6 والتحقق من إصدار الخادم) للنشر على أي VPS.
4. تحديث نهائي لـ `graphify-out/graph.html` و `graphify-out/graph.json` و `PROJECT_MAP.md`.
