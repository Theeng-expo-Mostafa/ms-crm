<!--
Sync Impact Report
- Version change: 1.0.0 → 1.1.0 (minor governance expansion ratified by owner request on 2026-12-25).
- Modified principles:
  - I. الاستنساخ المعماري الخالص → formally bound to the `clean-architecture` skill (Robert C. Martin Ch. 1–34 & Appendix A).
  - III. مصدر الحقيقة والسلامة التصرّفية وفق DDIA → elevated `designing-data-intensive-applications` (Martin Kleppmann Ch. 1–12 & Glossary) as the primary authoritative reference for PostgreSQL schema design, forward-only additive migrations (015+), monotonic fencing, zero dual writes, and Spec-approved expansion beyond the 37-table Spec 001/002 baseline.
  - IV. عزل المراجع وهوية المنتج → preserved zero production coupling while formally sanctioning Temporary Isolated Reference Analysis Mode (cloning latest upstream repos into gitignored `_references/` and running them temporarily on isolated localhost ports & scratch DBs solely for REA extraction and live built-in browser visual capture).
- Modified sections: سير المراجعة وأدلة التحقق (mandates REA CLI Evidence IDs + Root SHA-256, live built-in browser verification, Graphify with tree-sitter-sql, DDIA & Clean Architecture checklists in every Spec `plan.md`, and automated test + `EXPLAIN (ANALYZE, BUFFERS)` gates).
- Added sections: none.
- Removed sections: none.
- Follow-up TODOs: none (temporary Sync Impact Report retained for PR review).
-->

# دستور MS - CRM

## Core Principles

### I. الاستنساخ المعماري الخالص (وفق Clean Architecture)

يجب بناء وظائف CRM وبوابة الواتساب والذاكرة والوكيل الذكي داخل Modular Monolith أصلي يعمل في
**عملية Node.js واحدة** للتطبيق، بنقطة تركيب واحدة (`src/main.js`) وهدف ذاكرة **نحو 80 MB RAM**
للعملية الأساسية في وضع الخمول. يُقاس هذا الهدف ويُسجّل حمل القياس والبيئة عند التحقق.

تعتمد المعمارية إلزامياً على مرجعية مهارة **`clean-architecture`** (Robert C. Martin، الفصول 1–34
والملحق A):

- ترتيب الطبقات من الداخل إلى الخارج هو
  `Domain → Application/Ports → Infrastructure/Adapters → Web UI`.
- **قاعدة الاعتمادية (Dependency Rule):** تتجه كل استيرادات الكود (`import`) نحو الداخل فقط،
  مع رسم اعتماديات خالٍ من الدورات (DAG / ADP). يحتوي `Domain` على قواعد الأعمال النقية دون اعتماد
  على المكتبات الخارجية أو قاعدة البيانات أو HTTP أو الساعة الحقيقية (`Date.now()`) أو التشفير.
- **SOLID و Screaming Architecture:** تعرّف `Application` حالات الاستخدام والمنافذ (`Ports`)
  بصيغة **DTOs مسطّحة ومعزولة** (دون تسريب صفوف SQL أو كائنات HTTP)، وتنفّذ المحولات الخارجية
  (`Adapters`) هذه المنافذ بأسلوب **Humble Objects**. تُفصل الوحدات حسب الممثل المسؤول عن التغيير
  (SRP/OCP/ISP/DIP/LSP) ويُحظر تجاوز حالات الاستخدام من مسارات HTTP نحو المستودعات مباشرةً.
- تُستخلص الأنماط والقدرات من المراجع وتُعاد بناؤها بالكامل بكود المشروع وهويته مع إغلاق الحدود
  باختبارات معمارية آلية (`tests/unit/architecture.test.js`).

### II. التقنية المعتمدة

- يجب كتابة كود التطبيق بـ **Pure JavaScript** في ملفات ES Modules بامتداد `.js`.
  يُضبط `"type": "module"` في `package.json` و`checkJs: true` في `jsconfig.json`.
  يجب توثيق الأنواع بـ JSDoc واجتياز `tsc -p jsconfig.json --checkJs --noEmit` بلا أخطاء،
  مع تشغيل التطبيق مباشرة دون خطوة ترجمة أو تجميع.
- يجب استخدام **Hono** لخادم HTTP ومصادقة الجلسات والبث الحي عبر SSE. تُبنى الواجهة بـ HTML5
  وCSS3 وVanilla JS، مع GSAP للحركة وHTML5 Canvas للرسم البياني التفاعلي.
- يُسمح بالحزم الخفيفة المعتمدة (`postgres`, `@whiskeysockets/baileys` بتحميل كسول ديناميكي حصراً
  في `src/infrastructure/channels/baileys-engine.js`, `@lancedb/lancedb`, `qrcode`, `zod`).
- يُحظر إدخال **Next.js أو React أو Redis أو NestJS أو TypeORM أو Prisma أو Sequelize** في
  تطبيق الإنتاج، كما يُحظر تشغيل تطبيقات OpenWA أو Cognee أو Vocero المرجعية كخدمات إنتاجية أو
  اعتماديات تشغيلية لـ `MS - CRM`.

### III. مصدر الحقيقة والسلامة التصرّفية (المرجع الأساسي: DDIA)

تُعد مهارة **`designing-data-intensive-applications`** (Martin Kleppmann، الفصول 1–12 والمسرد)
**المرجع الهندسي الأساسي الأول** لتصميم وتعديل كل جدول وفهرس ومعاملة وطابور في **PostgreSQL 18.6**
عند إعادة البناء والاستنساخ من المراجع:

- **PostgreSQL 18.6** (`server_version_num = 180006`) عبر `postgres.js` هو مصدر الحقيقة الدائم
  الوحيد (`System of Record`) داخل قاعدة `ms_crm_db` وبمخططاتها الثلاثة المعزولة: `crm` و`wa_engine`
  و`memory`. تُكتب القراءة والكتابة بـ SQL تصرّفي ذي معاملات ممرّرة (بدون ORM).
- **اختيار النموذج والفهارس حسب نمط الوصول:** الجداول العلائقية للروابط المنتظمة والموحدة، JSONB
  محدود للحقول المرنة، و`Recursive CTEs` لعلاقات الرسم البياني (`memory.graph_edges`). تُبنى فهارس
  B-tree التغطية (`INCLUDE`) والفهارس الجزئية والمركبة لتفادي مسح الجدول وتحقيق زمن `< 0.5 ms`
  حيثما يتاح.
- **السلامة التزامنية والعزل (MVCC & Isolation):** يجب حماية الثوابت متعددة الصفوف ضد
  `Lost Updates` و`Write Skew` و`Phantoms` على مستوى SQL عبر قيود `UNIQUE` الجزئية، و`INSERT ...
  ON CONFLICT DO NOTHING`، والتحديثات الذرية أحادية الاتجاه (تقدم ACK بلا تراجع)، ومنع الحجز المزدوج
  للأصناف والمواعيد النشطة، واستخدام `FOR UPDATE SKIP LOCKED` مع **رموز تسييج رتيبة
  (`Fencing Tokens / generation`)**. يُحظر الاعتماد على ساعات الجدار (`CLOCK_REALTIME`) لترتيب
  الأحداث أو مدة الحجز خارج ساعة قاعدة البيانات الرتيبة.
- **منع الكتابة المزدوجة (No Dual Writes) والتكرار الشامل:** تُشتق الفهارس الثانوية والمخازن
  المشتقة وأحداث الإرسال من مصدر الحقيقة الواحد عبر **Transactional Outbox** وسجلات إلحاقية فقط
  (`Append-Only` محمية ضد `UPDATE` و`DELETE` و`TRUNCATE`)، مع مفاتيح `Idempotency-Key`
  ممتدة من العميل حتى التخزين النهائي.
- **تطور المخطط الآمن والتوسّع المنضبط:** الترحيلات إضافية للأمام فقط (`015+`) ومتوافقة للأمام
  والخلف؛ يُحظر تعديل أي ترحيل مطبّق سابقاً (`000`–`015`) لحماية بصمات SHA-256 في سجل
  `COMMENT ON SCHEMA crm`. خط الأساس لـ Spec 001/002 هو **37 جدولاً بالضبط**، ويُسمح بالتوسع فوقه
  ضمن المخططات الثلاثة **فقط** بموجب Spec معتمد ومراجعة DDIA موثقة في `data-model.md`.
- **الفهرس الشعاعي المشتق:** يُعزل خلف `MemoryPort`؛ يستخدم **pgvector** داخل PostgreSQL نفسه على
  Linux VPS و**LanceDB** محلياً على Windows دون تغيير عقد المنفذ أو السجلات الأصلية في PostgreSQL.

### IV. عزل المراجع وهوية المنتج (مع وضع التحليل المعزول المؤقت)

- **حظر الارتباط التشغيلي:** يُحظر أي اتصال أو ربط أو اعتماد تشغيلي على `E:\Programs\cognee` أو
  على أي نسخة خارجية من Vocero أو OpenWA داخل تطبيق `MS - CRM` الإنتاجي. كما يُحظر تعديل
  الأصل المحلي `E:\web site + n8n\WhatsApp\vocero-crm`.
- **وضع التحليل المعزول المؤقت (Temporary Isolated Reference Analysis Mode):** يُصرّح رسمياً
  باستنساخ **أحدث الإصدارات الرسمية** من المستودعات المرجعية (`kevinrivm/vocero-crm` و`rmyndharis/OpenWA`
  و`topoteretes/cognee`) داخل مجلد **`_references/`** المتجاهَل بـ Git (ومُستبعد من فهرسة كود
  المشروع عبر `.graphifyignore`)، وتشغيلها **مؤقتاً** على منافذ محلية معزولة وقواعد بيانات تجريبية
  منفصلة تماماً عن `ms_crm_db`/`ms_crm_test` وذلك **حصراً** لغرض:
  1. تحليلها عبر **REA CLI / MCP** لاستخراج العقود والتصميم وتدفقات البيانات.
  2. فحصها بصرياً وتشغيلياً داخل **المتصفح المدمج** والتقاط لقطات مرجعية في
     `_references/ui-screenshots/`.
  يجب إيقاف جميع خوادم المراجع المؤقتة فور انتهاء الالتقاط والتحليل، وعدم رفع أي ملف من
  `_references/` أو أدلة Scratch إلى Git.
- **الهوية واللغة:** يجب اعتماد العربية `ar` باتجاه `RTL` افتراضيًا، والإنجليزية `en` باتجاه `LTR`
  كلغة ثانية وحيدة، مع الحفاظ على هوية Dark Glassmorphism المستمدة من `reference-ui.html/index.html`.

### V. الحارس الحتمي قبل الإرسال

يجب أن يمر كل رد صادر عن الوكيل أو قواعد الأتمتة عبر **Deterministic Final Guard** قبل تسليمه
لقناة الإرسال. يتحقق الحارس من كل سعر أو رقم تجاري أو ادعاء حجز مقابل المخرجات الموثوقة لأدوات
PostgreSQL في الدور نفسه، ويطبّق قواعد المنظمة لمنع الكلمات المحظورة وتسريب JSON أو تفاصيل داخلية.
يجب حجب أي ادعاء غير مسند وإعادة فحص النص بعد أي معالجة، بما فيها إصلاح الرد المقطوع. يبقى ترتيب
خط الإرسال:
`LLM Reply → Jev Guard (نقطة توسعة لاحقة) → Deterministic Final Guard → Send`.
لا يعتمد الحارس الحتمي على نموذج لغوي، ولا يجوز تجاوزه أو استبداله بحارس Jev.

## الحدود التشغيلية

- يجب دعم التطوير محليًا على Windows دون اشتراط Docker، والتشغيل الإنتاجي على Linux VPS، مع دعم
  التطوير والتحقق السحابي على Linux/Docker (`postgres:18.6-bookworm`). تُعامل تغييرات قاعدة البيانات
  الإنتاجية والنشر كعمليات منفصلة تخضع لتفويض صريح.
- يجب فرض عضوية المنظمة (`organization_id`) على كل استعلام وسجل وبث حي، واستخدام مصادقة الجلسات،
  وتشفير الأسرار القابلة للاسترجاع مثل بيانات اعتماد AI والقنوات وحالة WhatsApp باستخدام
  `AES-256-GCM`، مع إبقاء مفتاح التشفير خارج البيانات المخزنة.
- المراجع الحاكمة بالترتيب: هذا الدستور، ومهارتا **`designing-data-intensive-applications`**
  و**`clean-architecture`**، ثم [خطة v2.0](../../plan.md)، ووثيقتا
  [الرؤية والتقنية](../../docs/architecture/01-core-vision-and-stack.md)
  و[أنماط الوكيل](../../docs/architecture/02-n8n-logic-and-agent-patterns.md)،
  و[فهرس الكتب](../../docs/books/). عند أي تعارض يجب تسجيله والرجوع للمالك قبل تطبيق قرار يخالف الدستور.

## سير المراجعة وأدلة التحقق

1. **بوابة أدلة REA:** يجب استخدام **REA** (`rea` CLI أو MCP) قبل توصيف أو بناء أي وحدة مستخلصة
   من `_references/`، وتسجيل `Parent Evidence ID` و`Root SHA-256` وعدد الملفات المحللة وحدود
   التغطية في `specs/<NNN>/research.md` وفي `PROJECT_MAP.md`. تُحفظ ملفات JSON الكاملة خارج Git.
2. **التحقق البصري في المتصفح المدمج:** كل ميزة أو شاشة واجهة يجب التحقق منها بصرياً عبر المتصفح
   المدمج (مقارنةً بلقطات المراجع في `_references/ui-screenshots/` عند الاستنساخ) باللغتين `ar` RTL
   و`en` LTR، مع توثيق لقطات الشاشة وحالة أخطاء Console/HTTP.
3. **بوابات DDIA و Clean Architecture:** يجب أن يحتوي كل `specs/<NNN>/plan.md` على فحص صريح لقوائم
   المراجعة في مهارتَي **`designing-data-intensive-applications`** و**`clean-architecture`** قبل
   البدء بالتنفيذ، وتُرفض أي خطة تتضمن Dual Writes أو تسريب DTO أو كسر Dependency Rule.
4. **Graphify وخريطة المشروع والاختبارات:** يجب عند إغلاق كل مرحلة تنفيذ تشغيل
   `graphify update .` (مع `tree-sitter-sql`) لتحديث `graphify-out/{graph.html,graph.json,GRAPH_REPORT.md}`،
   وتحديث `PROJECT_MAP.md` بالنتائج والأدلة والنقاط المعلقة، واجتياز `npm run check` وجميع اختبارات
   الوحدة والتكامل ومعمارية الاعتماديات (`architecture.test.js`) وفحوص `EXPLAIN (ANALYZE, BUFFERS)`
   وقياس `PID/RSS`.

## Governance

يحكم هذا الدستور التوصيف والتخطيط والمهام والتنفيذ والمراجعة لكل ميزة أو PR. يجب أن تربط مراجعة كل
ميزة متطلباتها بالمبادئ الخمسة ومهارتَي DDIA وClean Architecture وتوقف اعتماد أي تغيير يخالفها.
يتطلب أي تعديل موافقة صريحة من مالك المشروع، وسجل أثر يحدد القاعدة والتغييرات التابعة، وخطة ترحيل
إضافية عند التأثير على بيانات أو سلوك قائم. يُرفع الإصدار الرئيسي (`MAJOR`) للتغيير غير المتوافق،
والفرعي (`MINOR`) لإضافة مبدأ أو توسيع قاعدة ملزمة، والتصحيحي (`PATCH`) للتوضيح دون تغيير الالتزام.

**Version**: 1.1.0 | **Ratified**: 2026-11-22 | **Last Amended**: 2026-12-25
