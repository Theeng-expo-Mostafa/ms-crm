# Research & Evidence Matrix — Spec 003

**التاريخ:** 2026-12-25  
**أداة التحليل الساكن:** `rea` CLI `v7.2.0` (`--semantic-analysis structure-only --detail summary`)  
**المتصفح الحي:** المتصفح المدمج (Built-in Webview Browser) مع توثيق `BROWSER_HOST_FACTS`  

---

## 1. سجل المصادر المرجعية المحدّثة (`_references/` — Gitignored)

| المشروع المرجعي | المستودع الرسمي | الإصدار | Commit SHA | التاريخ | الحجم / عدد الملفات | حالة العزل |
|---|---|---|---|---|---|---|
| `vocero-crm` | `kevinrivm/vocero-crm` | `v2.18.0` | `1ec8aa5d6ff3804f98d1a42ab9fdbc217af9297c` | 2026-12-22 | 29 MB / 1,430 ملفاً | محذوف `.git` ومُتجاهل في Git |
| `OpenWA` | `rmyndharis/OpenWA` | `v0.41.5` | `1442e1b0ab6826ad2f615af8a76200af19169c36` | 2026-12-25 | 52 MB / 2,924 ملفاً | محذوف `.git` ومُتجاهل في Git |
| `cognee` | `topoteretes/cognee` | `v1.6.19` | `8cbd05c` | 2026-12-24 | 132 MB / 5,863 ملفاً | محذوف `.git` ومُتجاهل في Git |
| `n8n-workflows` | مؤجل | — | — | — | مؤجل إلى Spec 007 | بانتظار النسخ المحدّثة (FB+IG) |

### إحصاءات بنيوية مؤكدة
- **`vocero-crm v2.18.0`:** **46 جدول** Drizzle `pgTable` (مؤكدة فعلياً داخل PostgreSQL `vocero_ref_db`)، **24 مساراً** تحت `src/app/(app)` منها `/settings` + **14 مساراً فرعياً** للإعدادات (`ads`, `ai`, `api`, `api/docs`, `appearance`, `branding`, `calendar`, `channels`, `instagram`, `messenger`, `quick-replies`, `team`, `templates`, `tiktok`, `whatsapp`).
- **`OpenWA v0.41.5`:** عقد OpenAPI بحجم **166 مساراً** و**240 مخططاً** (`_references/openwa/openapi.json`)، **24 كيان TypeORM** (ينشئ فعلياً **26 جدولاً** في `openwa.sqlite` شاملة جداول `messages_fts*` الافتراضية + **7 جداول** في `main.sqlite`).
- **`Cognee v1.6.19`:** **20 مساراً** تحت `src/app/(app)` + **3** مصادقة + **2** إعداد، ومحرك **HTML5 Canvas 2D** نقي داخل `cognee-frontend/src/modules/business/canvas/` (16 ملف تشغيل `.ts`/`.tsx`).

---

## 2. مصفوفة أدلة `REA CLI v2` (Static AST Analysis)

جميع الحزم محفوظة محلياً في مجلد `scratch/` التابع للجلسة (خارج المستودع).

| الهدف | Parent Evidence ID | Summary Evidence ID | Root Artifact SHA-256 | ملفات محللة | عقد AST | Findings | Parse Failures |
|---|---|---|---|---:|---:|---:|---:|
| `vocero-crm/src/lib/db` | `ev_50104c6e4d5024e90a5a67d2c53141f34e7df8b973e75c959a4569d812205ed6` | `ev_5ea410d4c384c370ef9b53357949238c04f6103451884bfd1f903bc1342a98e3` | `b50409369213cd8211b71239cfa2f1a0d8cad3d807f92e2c6cfea19bd80ed68c` | 4 | 7,500 | 8 | 0 |
| `vocero-crm/src/app/(app)` | `ev_ddf45fddec429fca0ef3a8c5cf3f60f14885e836c0e388d9d0448628e36b3545` | `ev_814bcf0bdcde817c5add8b7997557ccd46a2548e4d53f3c488b940d0bf57a44c` | `fc7740a7b5834908f5e2f968cd558842bb607e347f80dd9e453fffa862398750` | 26 | 2,015 | 117 | 0 |
| `vocero-crm/src/app/api` | `ev_757cce38594d187c9879796960dcaae1b64cdcf520e6145c46e318b654947684` | `ev_0fcd2c2be71cfb9d4bdecad59888c7ceff44fecbf1aeb82fd8965a32fbb9075d` | `3fc17f9dfa9c1ede87822092f678522e75327ddb7852362bb8c71e9578a7e47f` | 166 | 32,577 | 642 | 0 |
| `openwa/src/engine` | `ev_8f3fda0dcf149f159c54759d87a10a13f784acc88b6f2fb0fd48280c8103d232` | `ev_1ce205c357da64c17355d2aa508b4dd12d65cf162a6838bd47089579f1e1d038` | `9bc3684c3cf9dabc28ef44d301db1ebe8e59e5110e1f8334d9b9ede11a936370` | 347 | 882,454 | 2,518 | 0 |
| `openwa/dashboard/src/pages` | `ev_7e68ea3064c8ab55461a71070a2d5cc9c5d3bf3d78b617c8650b5ab044d0e49b` | `ev_d865dfbb724b1154de9bc27a728064071cea7b9f09f93767ba17597f51c122a8` | `3283b7ddf7ce753f574acb9148085c5fad34c16f7e864ff4965dab787d1fe28a` | 86 | 299,481 | 1,399 | 0 |
| `cognee-frontend/src/app/(graph)` | `ev_073a55832a79ae6418417d05e933a1adf8a3008821bec48eb20d8a29977cf184` | `ev_2640d65fd9d064421ad7660e340f834c17dd9baa00875227dd70f650b314bffc` | `da1c7a211910dee18fc59e1ce9a34f7f671e52b11a247d530f68976297856249` | 6 | 3,016 | 18 | 0 |
| `cognee-frontend/src/app/(app)` | `ev_9c8b0f0f08e5b034ea5e33eadf8590383f8cc3e77bfcabf56f970fc6c28c32a6` | `ev_1dcd85aeec6f02047519856efd0f0d344d81d9c2c8dbf8a37202b61d628a63a6` | `f9f488286e85f10d9ce9670f9c7609300f9e9af5b9c6daa1256a0d8cb577a893` | 186 | 156,509 | 748 | 0 |

**خطوط الأساس السابقة (للمقارنة):**
- `ms-crm/src` (89 JS / 91 relevant, 0 parse failures): `ev_26ab3a0c82f2a05d4bb7c0afd83aba9422e11298055b380710792eb6aaec457c` (`09b54742...`).
- `cognee-frontend/src` (الكامل سابقاً — 795 ملفاً): `ev_dc4ac5b73948b866b3df49ca56ba5af9ecdc5d42daf687796b0022d9db6e308c` (`c9ccb4c4...`).

**قيود التحليل الساكن (18 قيداً موثقاً في `limitations`):**
- التحليل بوضع `structure-only` (`derived` من AST دون تنفيذ)؛ تغطية الاستخراج تقتصر على الدوال والحدود غير المحجوبة (`unshadowed JSON/global coercions`) ولا تحل النداءات الديناميكية أو المسارات المشتقة وقت التشغيل.

---

## 3. سجل التحقق البصري الحي عبر المتصفح المدمج

| التطبيق | العنوان | وضع الخادم / البيانات | الصفحات المفحوصة | اللقطات الموثقة في `_references/ui-screenshots/` |
|---|---|---|---|---|
| `vocero-crm v2.18.0` | `http://localhost:3100` | **حقيقي بالكامل:** PostgreSQL `vocero_ref_db` (46 جدولاً) + `pnpm seed:demo` (8 جهات، 8 KB، تشغيل Lab واحد) | `/login`, `/onboarding`, `/inbox`, `/pipeline`, `/contacts`, `/bookings` (404 بسبب علم `agendaEnabled()`), `/results`, `/settings` → `/settings/whatsapp`, `/lab`, `/agent` | `vocero-inbox.png` (`312K`), `vocero-agent-lab.png` (`131K`) |
| `Cognee v1.6.19` | `http://127.0.0.1:3200` | **معاينة UI بخادم Fixture للقراءة فقط** (`127.0.0.1:8000`) يطابق مخططات JSON لـ Cognee v1.6.19 (دون مفاتيح LLM خارجية) | `/dashboard`, `/datasets`, `/sessions`, `/skills`, `/search`, `/api-keys`, `/business`, `/knowledge-graph` | `cognee-dashboard.png` (`84K`), `cognee-canvas-mindmap.png` (`204K`) |
| `OpenWA v0.41.5` | `http://127.0.0.1:2785` / `http://localhost:2785` | **حقيقي (SQLite محلي)** | `/` (شاشة الدخول فقط — انظر قيد الـ Proxy أدناه) | `openwa-login.png` (`46K`) |

### أهم الاكتشافات الحية من المتصفح
1. **`vocero-crm v2.18.0`:**
   - **`/inbox`:** تخطيط ثلاثي الأعمدة (شريط أيقونات ضيق + قائمة محادثات ببطاقات دائرية وتبويبات `Todas/No leídas/Esperando` وزر `Fijar` + سيل رسائل بشارة `IA` وأزرار `Reaccionar/Responder/Reenviar` وتبويبَي `Responder / Nota interna` وعدّاد نافذة 24h + لوحة `DETALLES` يميناً بمفتاح `IA en esta conversación` وقسم `FICHA + Agregar` وملاحظات العميل الثابتة).
   - **`/bookings`:** يرجع `404` افتراضياً بسبب الحارس `if (!agendaEnabled()) notFound();` في `src/app/(app)/bookings/page.tsx`.
   - **`/settings`:** يعرض افتراضياً **7 روابط فرعية** في 3 مجموعات (`WhatsApp`، `IA`، `Marca`/`Apariencia`/`Plantillas`/`Respuestas rápidas`/`Equipo`)، بينما يضم الكود 14 صفحة فرعية للقنوات والإعلانات والتقويم والـ API.
   - **`/lab`:** يضم 6 سيناريوهات تقييم مبنية مسبقاً (`Comprador decidido`, `Preguntón de precios`, `Cliente enojado`, `Pregunta fuera del conocimiento`, `Pide un humano`, `Errores y modismos`) مع درجة إجمالية وتصنيف ألوان (أخضر/أصفر/أحمر).
   - **`/agent`:** صفحة واحدة مقسمة لبطاقات: حالة الاتصال، الدور (`Calificador`) بـ 4 مفاتيح قدرات، القطاع (`General` / `Salud y estética`)، السلوك (الاسم، النبرة، التعليمات، قواعد التصعيد، التحية، مدة عودة الذكاء الاصطناعي بالساعات `1–720`)، وقاعدة المعرفة (سؤال/جواب + نص حر).
   - أخطاء وحدة تحكم مرصودة في المرجع: `404` على `/api/followups` و`/api/contacts/.../followup-opt-out` و`/api/automations`.

2. **`Cognee v1.6.19`:**
   - **`/dashboard` (إفصاح هام):** في وضع الاستضافة المحلية (`NEXT_PUBLIC_IS_CLOUD_ENVIRONMENT=false`)، تعرض البطاقات الأربع (`Live memory graph`, `Cost Savings`, `Memory Coverage`, `Activity`) **إعلانات ترقية لـ Cognee Cloud** بدلاً من رسوم حية؛ لذا في `MS - CRM` يجب بناؤها كويدجت حقيقية من بيانات PostgreSQL `memory.*`.
   - **`/datasets` و`/sessions` و`/skills`:** جميعها تعتمد تخطيط **Master-Detail منقسم اللوحتين** وليس جداول متعددة الأعمدة ضخمة.
   - **`/knowledge-graph` و`/business`:** يعرضان نفس محرك **HTML5 Canvas 2D Mindmap** الفعلي (تجمعات عضوية Cluster Hulls، خيوط منحنية مع نقاط متحركة، شريط أنماط `Business | Players | Connections | Records`، تبويبَا `sources | types`، خريطة مصغرة Minimap بإطار سماوي، مفتاح أشكال Legend، وبطاقة Inspector عائمة مع تتبع المسار `shift+click` وزر تحليل الأثر `"what breaks without this record?"`).

3. **`OpenWA v0.41.5` (إفصاح صريح عن قيد البيئة):**
   - تم التقاط شاشة الدخول (`v0.41.5 · 20261225`) وتأكيد وجود 15 لغة بينها العربية.
   - عند النقر على `Connect` في المتصفح المدمج، عاد `POST /api/auth/session` برمز `403 Forbidden` **قبل وصول الطلب إلى خادم OpenWA** (تحققنا من عدم إضافة أي صف لجدول `audit_logs` في `main.sqlite`، وعدم وجود أي `res.status(403)` في مصدر OpenWA، ونجاح نفس الطلب عبر `curl` بـ `200 OK` وتسجيله في الصف 13). وعند فحص `Cognee` ظهر نص سياسة الـ Proxy الرملي صراحةً: `destination IP is blocked by guest SSRF policy: private/loopback IP ::1 requires explicit literal host permission`. التزاماً بالقواعد لم يُحاول أي تجاوز، واستُكمل التغطية عبر `REA` لجميع ملفات لوحة OpenWA (86 ملفاً) و`openapi.json` (166 مساراً).

*(تم إغلاق جميع خوادم المراجع المؤقتة بعد انتهاء الالتقاط والتأكد عبر `ss -tlnp` من عدم بقاء أي عملية على المنافذ `2785`/`3100`/`3200`/`8000`.)*

---

## 4. مصفوفة الفجوات الدقيقة مقابل `ms-crm/src/` الحالي

| المرجع / المحور | التطابق الحالي (تقديري دقيق) | الفجوات المؤكدة في `ms-crm/src/` | Spec المعالج |
|---|---:|---|---|
| **Cognee `v1.6.19`** | ~5% | لا توجد شاشات (7 مسارات `upcoming_module` في `shell.js`)، لا `src/domain/memory/` ولا `src/infrastructure/memory/`، لا `MemoryVectorPort`، لا Canvas 2D Mindmap. | **Spec 004** |
| **OpenWA `v0.41.5` + القنوات** | ~55% هيكلي / ~25% تشغيلي | `baileys-engine.js:101` يرجّع `mock_qr_string`/`1234-5678` ولا يفتح Socket حقيقي ولا ينفّذ Pacing/Typing/Proxy؛ `meta-whatsapp.js:142` يرجّع `wamid.out_<uuid>` وهمي؛ `wa-admin.js:190` يحتفظ بـ `mock_envelope`؛ `wa-dashboard.js` بلا رسوم 24h/7d/30d؛ غياب جداول LID/Idempotency/Batches/Outbox. | **Spec 005** |
| **Vocero `v2.18.0` + الهوية البصرية** | ~45% | غياب `/agent` و`/lab` وصفحات `/settings/*` الـ 14؛ غياب العمود الثالث/التثبيت/التفاعلات/الملاحظات الداخلية/الردود السريعة في `/inbox`؛ غياب CSV Import في `/contacts`؛ غياب تحميل `gsap` وخطوط `src/web/fonts/` وAmbient Blobs/Odometer في `src/web/index.html`. | **Spec 006** |
| **`n8n-workflows`** | ~10% | مؤجل بالكامل لحين إرفاق الأستاذ مصطفى للورك فلوهات المحدّثة (FB+IG). | **Spec 007** |

### عيوب حالية مرصودة ومجدولة للإصلاح
1. `/favicon.ico` يرجع `404` على `/login` (يُصلح في Spec 006).
2. مؤشر حالة SSE في الشريط العلوي يبقى على `جاري التحميل...` (يُصلح في Spec 006).
3. استبدال `mock_envelope` في `src/infrastructure/db/repositories/wa-admin.js:190` بـ `AES-256-GCM` فعلي (Spec 005).
