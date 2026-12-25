# PROJECT_MAP.md — نظام MS - CRM

**المشروع:** `MS - CRM` (Enterprise Unified AI-Agent & CRM Modular Monolith)  
**المالك المشرف:** الأستاذ مصطفى السيد  
**مسار العمل:** `E:\web site + n8n\WhatsApp\MS - CRM`  
**تاريخ التحديث:** 2026-12-25  
**المرحلة الحالية:** **Spec 004 (Cognee Memory, GraphRAG & Pure Canvas 2D Mindmap) مكتملة ومحققة 100% على فرع `agent/spec-004-memory-graphrag` (18 ترحيلاً، 40 جدولاً أساسياً، 99/99 اختباراً ناجحاً، ذاكرة إقلاع 45.2 MB RSS). جاهز لـ PR #3 وCI ثم Spec 005.**

---

## [TECH_STACK]
- **اللغة وبيئة التشغيل:** Pure JavaScript (Node.js 22+ ES Modules `.js`) + توثيق الأنواع بـ JSDoc الصارم (`checkJs: true`).
- **فحص الأنواع الساكن:** `tsc -p jsconfig.json --checkJs --noEmit` (يعمل مباشرة بصفر أخطاء وبدون خطوة ترجمة/بناء).
- **الخادم والعملية الواحدة:** عملية Node.js واحدة (`src/main.js`) بذاكرة مستهدفة ~80MB RAM، تدير Hono (`hono` + `@hono/node-server`) للـ REST API والبث الحي عبر Real-Time SSE مع إغلاق رشيق (Graceful Shutdown).
- **قاعدة البيانات:** PostgreSQL 18.6 عبر مكتبة `postgres.js` السريعة باستعلامات SQL تصرّفية ومعاملات ذرية (بدون ORM نهائياً).
- **المخططات المعزولة داخل `ms_crm_db` (إجمالي 37 جدولاً بالضبط):**
  1. `crm` (20 جدولاً): النواة العلائقية، الهوية، جهات الاتصال، المحادثات، الرسائل، الوسائط، مراحل المبيعات، الصفقات، سجل المراحل، الحجوزات، ملفات الوكلاء، بيانات الذكاء الاصطناعي، بيانات القنوات، قواعد الحماية، الكتالوج، الحجوزات المؤقتة، بافر الوارد، وصندوق الإرسال.
  2. `wa_engine` (9 جداول): جلسات الواتساب، حالة المصادقة، مفاتيح الـ API، الويب هوك، تسليمات الويب هوك، القوالب، قواعد الأتمتة، سجلات التدقيق، وإحصائيات الرسائل.
  3. `memory` (8 جداول): مجموعات البيانات، المستندات، أجزاء المستندات، جولات الجلسات، عقد الرسم البياني، حواف الرسم البياني، المهارات، ومفاتيح API الذاكرة.
- **سجل الترحيلات (Migration Ledger):** مخزن حصرياً في تعليق المخطط `COMMENT ON SCHEMA crm IS '...'` (بدون إنشاء أي جدول إضافي للترحيلات، للحفاظ بدقة على 37 جدولاً فقط).
- **الواجهة الأمامية:** Pure HTML5 + CSS3 (Dark Glassmorphism) + Vanilla JS (ESM) + GSAP للحركة. ثنائية اللغة (`ar` RTL افتراضياً و `en` LTR) مع 5 عروض رئيسية و 18 وجهة للقوائم المنسدلة.
- **التشفير والأمان:** Node.js native `crypto` (AES-256-GCM context-bound envelope + scrypt password verifier).
- **الحاويات والنشر:** `deploy/Dockerfile` (Node.js 22-bookworm-slim), `deploy/postgres.Dockerfile` (مبني على `postgres:18.6-bookworm` مثبت مع `pgvector` v0.8.0), `deploy/docker-compose.prod.yml`.
- **قواعد الحظر الصارمة:** عزل تام: لا يوجد أي استخدام لـ Next.js أو React أو Redis أو الارتباط الخارجي بـ `E:\Programs\cognee` أو المساس بمجلد المرجع `_references/vocero-crm`.

---

## [REA_EVIDENCE_REGISTRY]
1. **Evidence ID: `ev_39bc06873ac7ea3e302e0f2d031e02e26992147b074e8fdbb74c80c2c3a2535c` (T031)**
   - **الهدف:** تحليل `_references/vocero-crm/src/lib/auth/session.ts` و `src/app/api/events/route.ts` ومسارات الـ CRM.
   - **المخرجات المحققة:** استخراج بروتوكول الكوكي `ms_crm_session` مع أعلام `HttpOnly`, `SameSite=Lax`, وتوليد التوكنات العشوائية 32-byte، وبروتوكول SSE (`text/event-stream`, `keepalive` كل 15 ثانية، حدث `ready`، وعزل المشتركين حسب المنظمة).
2. **Evidence ID: `ev_31229f8726670fa01c09548086430f187bf994b646d1b9150c3238258b07262a` (T032)**
   - **الهدف:** تحليل قواميس التعريب `src/lib/i18n/ar/nav.ts`, `en/nav.ts`, `ar/inbox.ts`, `en/inbox.ts`.
   - **المخرجات المحققة:** استخراج مفاتيح التنقل الـ 18 (11 لقسم بوابة الواتساب، و 7 لقسم الذاكرة والمعرفة) ومطابقتها 1:1 بين العربية والإنجليزية.
3. **Evidence ID: `ev_01b92a60eba2be7c2144fdfe3282c60a5267d33b48d79671d760fbf2fc0b16fa` (Final Review)**
   - **الهدف:** تحليل REA نهائي لملفات `app.js`, `routes/inbox.js`, `routes/pipeline.js`, `repositories/inbox.js`, `web/shell.js` (Root SHA-256 `2673bf905438323a0c578f3c569717c5ad28b7df7ddf78b927dcee738da9b9da`).
   - **المخرجات المحققة:** 5 ملفات JS محللة، 2382 عقدة AST، 106 findings، صفر parse failures. التغطية جزئية باختيار المصادر قصداً (9646 ملفاً خارج النطاق صراحةً)، ولا تُقرأ كغياب. الدليل `derived` من AST ساكن دون تنفيذ.

---

## [DATABASE_TABLE_INVENTORY] (37 Tables Exact Baseline)

### 1. Schema `crm` (20 Tables)
1. `crm.organizations` (id, slug, name, created_at)
2. `crm.users` (id, email, password_verifier, display_name, created_at)
3. `crm.members` (id, organization_id, user_id, role, active, created_at)
4. `crm.sessions` (id, organization_id, user_id, token_digest, created_at, expires_at, revoked_at)
5. `crm.contacts` (id, organization_id, display_name, phone, email, created_at)
6. `crm.conversations` (id, organization_id, contact_id, channel, status, last_message_at, created_at)
7. `crm.messages` (id, organization_id, conversation_id, channel, external_message_id, direction, body, status, created_at)
8. `crm.media_assets` (id, organization_id, message_id, media_type, storage_key, size_bytes, created_at)
9. `crm.pipeline_stages` (id, organization_id, name, position, created_at)
10. `crm.leads` (id, organization_id, contact_id, stage_id, title, created_at)
11. `crm.lead_stage_events` (id, organization_id, lead_id, from_stage_id, to_stage_id, actor_user_id, created_at) — *Strictly Append-Only via trigger*
12. `crm.bookings` (id, organization_id, contact_id, title, starts_at, ends_at, status, created_at)
13. `crm.agent_profiles` (id, organization_id, name, settings, created_at)
14. `crm.ai_credentials` (id, organization_id, provider, secret_envelope, created_at)
15. `crm.channel_credentials` (id, organization_id, channel, secret_envelope, created_at)
16. `crm.guardrail_rules` (id, organization_id, rule_type, rule_value, enabled, created_at)
17. `crm.catalog_items` (id, organization_id, name, category, price, currency, properties, status, created_at)
18. `crm.soft_holds` (id, organization_id, catalog_item_id, booking_id, request_key, status, created_at, expires_at)
19. `crm.inbound_buffer` (id, organization_id, conversation_id, message_id, state, received_at, available_at, claim_token, claimed_until)
20. `crm.dispatch_outbox` (id, organization_id, event_key, event_type, payload, state, attempts, available_at, lease_token, leased_until, created_at)

### 2. Schema `wa_engine` (9 Tables)
21. `wa_engine.wa_sessions` (id, organization_id, label, phone, status, proxy_envelope, simulate_typing, send_pacing, created_at)
22. `wa_engine.wa_auth_state` (id, organization_id, session_id, state_key, secret_envelope, updated_at)
23. `wa_engine.wa_api_keys` (id, organization_id, session_id, chat_ref, scope, key_digest, revoked_at, created_at)
24. `wa_engine.wa_webhooks` (id, organization_id, session_id, target_url, signing_secret, active, created_at)
25. `wa_engine.wa_webhook_deliveries` (id, organization_id, webhook_id, external_event_id, state, attempt, http_status, attempted_at)
26. `wa_engine.wa_templates` (id, organization_id, name, locale, body, created_at)
27. `wa_engine.wa_automation_rules` (id, organization_id, session_id, name, definition, enabled, created_at)
28. `wa_engine.wa_audit_logs` (id, organization_id, session_id, event_type, details, occurred_at)
29. `wa_engine.wa_message_stats` (id, organization_id, session_id, bucket_start, direction, message_type, total)

### 3. Schema `memory` (8 Tables)
30. `memory.datasets` (id, organization_id, name, created_at)
31. `memory.documents` (id, organization_id, dataset_id, title, source_ref, created_at)
32. `memory.document_chunks` (id, organization_id, dataset_id, document_id, ordinal, body, created_at)
33. `memory.session_turns` (id, organization_id, conversation_id, ordinal, role, body, memory_state, cost, created_at)
34. `memory.graph_nodes` (id, organization_id, dataset_id, source_chunk_id, entity_type, label, community_id, created_at)
35. `memory.graph_edges` (id, organization_id, dataset_id, from_node_id, to_node_id, relation_type, weight, explanation, created_at)
36. `memory.skills` (id, organization_id, dataset_id, name, body, updated_at)
37. `memory.memory_api_keys` (id, organization_id, dataset_id, key_digest, revoked_at, created_at)

---

## [DDIA_VERIFICATION_EVIDENCE] (T029 + Final Review)
- **Covering Index Scan (`idx_messages_org_ext_status`):**
  - **Node Type:** Index Only Scan — **Heap Fetches: 0**
  - **Execution Time المقاس نهائياً:** **0.078 ms** (المستهدف < 0.5 ms — محقق).
- **Recency Channel Index Scan (`idx_conversations_org_channel_last`):**
  - **Node Type:** Index Scan (مع LIMIT 25 على 32,768 محادثة اختبارية موزعة على 4 قنوات + `VACUUM ANALYZE`)
  - **Execution Time المقاس نهائياً:** **0.127 ms** (المستهدف < 0.5 ms — محقق).
- **Scoped ACK plan:** `idx_messages_external_dedupe` / `idx_messages_org_ext_status` بمطابقة صف واحد — **0.979 ms**.
- **ملاحظة:** السكربت `scripts/verify-ddia.js` يفحص الآن الفهارس الثلاثة صراحةً بعد اكتشاف أن فحص فهرس المحادثات كان ناقصاً رغم توثيق T029.

---

## [TEST_SUITE_VERIFICATION_STATUS] (Final Lock — 2026-11-22)
- **إجمالي الاختبارات المؤتمتة:** **48 اختباراً ناجحاً 100% بصفر فشل** (18 + 15 + 15)، وجميع حزم التحقق الخمس تنتهي بـ `EXIT=0`:
  1. **`npm run check` (TypeScript / JSDoc Type Check):**
     - **النتيجة:** ناجح 100% بصفر أخطاء (`0 errors, exit code 0`).
  2. **`npm run test:unit` (18 اختباراً - 100% Pass):**
     - 4 اختبارات لبنية Clean Architecture وعزل الطبقات وحظر الحزم الدخيلة والعزل التام للمراجع.
     - 5 اختبارات للتشفير والتحصين ضد التلاعب بـ AES-256-GCM وتبديل سياق المستأجر وتجزئة scrypt وتوليد التوكنات Opaque.
     - 4 اختبارات لانتقالات النطاق الصارمة (رتبة الرسائل، منع الارتداد، No-Op في المراحل، حجز الموارد المتزامنة).
     - 3 اختبارات لتطابق القواميس اللغوية (عربي/إنجليزي) ودقة الترجمة وتصحيح الاتجاه RTL/LTR.
  3. **`npm run test:db` (15 اختباراً - 100% Pass):**
     - 7 اختبارات لمحددات DDIA (منع تكرار الرسائل، تسلسل ACK، منع تضارب الحجوزات، السجل غير القابل للتعديل Append-Only، طابور الإرسال الذري، وحماية التأجير Fencing).
     - 8 اختبارات لتكامل الترحيلات (000 إلى 011)، القفل الاستشاري، الحفاظ على 37 جدولاً بالضبط، والرفض الفوري للتلاعب بالبصمات.
  4. **`npm run test:http` (15 اختباراً - 100% Pass — أُضيف اختبار المراجعة النهائية):**
     - اختبارات الأمان والمصادقة (تسجيل الدخول، انتهاء الصلاحية، إبطال الجلسات عند تسجيل الخروج).
     - اختبارات مسار البث الحي الحقيقي Real-Time SSE وعزل المشتركين حسب المنظمة وإعادة التوصيل.
     - اختبارات كافة المسارات الـ 14 وحظر النطاقات غير الصالحة ومنع تسريب بيانات المستأجرين (Tenant Isolation) وحماية CSRF عبر حارس الـ Origin.
  5. **`npm run verify:ddia` (`EXIT=0`):**
     - ثلاث خطط: `Index Only Scan` بصفر heap fetches، `Index Scan` لفهرس المحادثات (0.127ms)، وخطة ACK المحددة (0.979ms).
     - أضيف اختبار HTTP جديد يثبت أن PATCH بنفس الحالة لا يغيّر شيئاً وأن المعرّفات غير الصالحة تُرفض بـ 400 `INVALID_ID`.
     - `node scripts/seed-test.js` ناجح سابقاً لتهيئة المستأجرين `acme-corp` و `wayne-enterprises`.
     - JSDoc audit أخضر لكل الملفات المعدّلة (22 ملفاً)؛ استُصلح تعليق `...` قديم في ملف الاختبار كان يُطلق إنذاراً مقالياً.

---

## [GRAPHIFY_GRAPH_STATUS] (T065 + Final Review)
- **الأداة المستخدمة:** `graphify update .` (`C:\Users\windows10\.local\bin\graphify.cmd`) + MCP `graph_stats`، مع `project_path` صريح على جذر المشروع.
- **العقد (Nodes):** **426 عقدة**.
- **الحواف (Edges):** **785 حافة**.
- **المجتمعات (Communities):** **23 مجتمعاً**.
- **آخر تحديث:** بعد كل تعديلات المراجعة النهائية، `EXIT=0`. التحذيرات المعروفة: 13 ملف SQL لم تُضف للرسم لغياب `tree_sitter_sql`، و`shell.css` غير مصنّف كمصدر كود؛ لا تأثير على نتائج التحقق.
- **الملفات المولدة والمحدثة:**
  - `graphify-out/graph.html` (لوحة الرسم التفاعلية).
  - `graphify-out/graph.json` (بيانات الرسم المعرفي).
  - `graphify-out/GRAPH_REPORT.md` (تقرير التحليل البنيوي).

---

## [FINAL_REVIEW_AND_LOCK] (2026-11-22)
- **قرار Jev:** `HEAVY · complex_task · tools 0.96 · risk 0.99 · gate_required true · jev-1.14.0 · 921ms`. تمت المتابعة لأن جميع التعديلات مصرّح بها نصّاً من المالك وهي إصلاحات كود داخل المشروع، لا عمليات حذف أو DDL/DML على قاعدة الإنتاج.
- **أدلة REA:** الدليل النهائي `ev_01b92a60eba2be7c2144fdfe3282c60a5267d33b48d79671d760fbf2fc0b16fa` (5 مصادر، 0 parse failures) مضاف إلى سجل الأدلة أعلاه.
- **أدوات SpecKit:**
  - `/speckit.analyze`: تقرير للقراءة فقط — تغطية 19/19 من FR-001…FR-013 وSC-001…SC-006 بمهام، لا تضارب مع الدستور، ولا توجد أخطاء CRITICAL.
  - `/speckit.checklist`: أُنشئ `specs/001-foundation-db-shell/checklists/final-lock.md` بـ 30 بنداً غير معلّم، لمراجعة جودة المتطلبات (لا implemented-state).
  - `/speckit.converge`: **✅ Converged** — لا فجوات بين spec/plan/tasks والكود الحالي؛ لم تُضف أي مهمة و**لم يُعدّل `tasks.md`**.
- **إصلاحات المراجعة النهائية (22 ملفاً):**
  1. سكربت DDIA يفحص الآن فهرس `idx_conversations_org_channel_last` صراحةً ببيانات 32,768 محادثة.
  2. `updateConversationStatus` لا يكتب ولا ينشر حدثاً عند نفس الحالة ويعيد `{changed, conversation}`.
  3. تحقق `isUuid` موحّد في `transport.js` لمعاملات `:id` و`stageId` مع 400 `INVALID_ID` بدل 500.
  4. تعريب كامل لصفحة الدخول (عنوان/تسميات/حالة انتظار/خطأ) وزر تبديل لغة، مع مفاتيح قواميس جديدة متطابقة عربي/إنجليزي.
  5. إزالة النصوص المثبتة من وحدات الواجهة وتعريب حالات الفراغ والخطأ وحالات الرسائل والحجوزات.
  6. زر فتح/إغلاق القائمة الجانبية على الجوال وتكديس لوحتي Inbox عند 375px.
  7. إعادة جلب خلفية (trailing refetch) متسلسلة في `shell.js` حتى لا تُفقد تحديثات SSE أثناء الجلب.
  8. تجميع عدّادات النتائج في استعلام SQL واحد بدل ثلاثة.
  9. إصلاح خطأ JSDoc `desiredSize is possibly null` في `routes/events.js`، وإصلاح تحويل 401 على صفحة الدخول لرسالة خطأ بدل إعادة توجيه.
  10. توحيد تعبير UUID داخل `pagination()` مع الدالة الجديدة (DRY).
- **بوابة المراجعة:** `route_jev.py --audit` أخضر لكل الملفات المعدّلة، `clean-code-guard` و`test-guard` طُبّقا على الفرق دون ملاحظات متبقية، و`npm run check` + الحزم الأربع بصفر فشل.
- **العزل:** لم يُمسّ `E:\web site + n8n\WhatsApp\vocero-crm` ولا `E:\Programs\cognee`، ولا يوجد اتصال خارجي بهما.

---

## [ORPHANS & PENDING]
- [x] T001: تهيئة package.json و package-lock.json.
- [x] T002: تهيئة jsconfig.json مع checkJs/noEmit.
- [x] T003: بناء src/infrastructure/config.js.
- [x] T004: بناء منافذ JSDoc في src/application/ports/.
- [x] T005: بناء src/infrastructure/db/client.js.
- [x] T006: تحديث خريطة المشروع وملفات Graphify.
- [x] T007: توثيق خط الأساس المرجعي وخلو جذر المشروع من apps/.
- [x] T008: مراجعة REA على schema.ts وتوثيق الدليل.
- [x] T009: تعريف اختبارات قبول الترحيلات في tests/integration/migrations.test.js.
- [x] T010: تعريف اختبارات DDIA في tests/integration/ddia.test.js.
- [x] T011: إنشاء src/infrastructure/db/migrations/000_schemas.sql.
- [x] T012: إنشاء src/infrastructure/db/migrate.js و scripts/migrate.js.
- [x] T013: ترحيل الهوية 001_identity.sql (crm.organizations, users, members, sessions).
- [x] T014: ترحيل صندوق الوارد 002_inbox.sql (contacts, conversations, messages, media_assets).
- [x] T015: ترحيل المبيعات 003_sales.sql (pipeline_stages, leads, lead_stage_events, bookings).
- [x] T016: ترحيل الإعدادات 004_configuration.sql (agent_profiles, ai_credentials, channel_credentials, guardrail_rules).
- [x] T017: ترحيل المخزون 005_inventory.sql (catalog_items, soft_holds).
- [x] T018: ترحيل الطوابير 006_queues.sql (inbound_buffer, dispatch_outbox).
- [x] T019: ترحيل جلسات الواتساب 007_wa_sessions.sql (wa_sessions, wa_auth_state, wa_api_keys).
- [x] T020: ترحيل الويب هوك 008_wa_webhooks.sql (wa_webhooks, wa_webhook_deliveries).
- [x] T021: ترحيل إدارة الواتساب 009_wa_admin.sql (wa_templates, wa_automation_rules, wa_audit_logs, wa_message_stats).
- [x] T022: ترحيل مستندات الذاكرة 010_memory_documents.sql (datasets, documents, document_chunks, session_turns).
- [x] T023: ترحيل رسم المعرفة 011_memory_graph.sql (graph_nodes, graph_edges, skills, memory_api_keys).
- [x] T024: قواعد النطاق النقية domain/crm/{message-status,pipeline,holds}.js واختبارات unit/domain.test.js.
- [x] T025: مستودع صندوق الوارد infrastructure/db/repositories/inbox.js.
- [x] T026: مستودع مسارات البيع infrastructure/db/repositories/pipeline.js.
- [x] T027: مستودع الحجوزات المؤقتة infrastructure/db/repositories/holds.js.
- [x] T028: مستودع طوابير الوارد والصادر infrastructure/db/repositories/queues.js.
- [x] T029: سكربت التحقق من خطط DDIA في scripts/verify-ddia.js.
- [x] T030: تشغيل الترحيلات والتحقق من 37 جدولاً وتحديث Graphify و PROJECT_MAP.md.
- [x] T031: مراجعة أدلة REA لـ session.ts و events/route.ts قبل بناء المحولات.
- [x] T032: مراجعة أدلة REA لـ nav.ts وقواميس التعريب والمراجع البصرية.
- [x] T033: اختبارات الأمان في tests/integration/auth.test.js واختبارات التشفير في tests/unit/crypto.test.js.
- [x] T034: اختبارات الاستجابة وحارس الـ Origin وعزل المستأجرين في tests/integration/http.test.js.
- [x] T035: اختبارات تدفق البث الحي الحقيقي في tests/integration/events.test.js.
- [x] T036: اختبارات تطابق القواميس في tests/unit/locales.test.js.
- [x] T037: بناء التشفير المغلف AES-256-GCM ومستودع الأسرار.
- [x] T038: بناء تجزئة كلمات المرور scrypt وتوليد التوكنات Opaque.
- [x] T039: بناء مستودع المصادقة والجلسات infrastructure/db/repositories/auth.js.
- [x] T040: بناء مستودعات القراءة المعزولة contacts.js, bookings.js, results.js.
- [x] T041: بناء حالات استخدام إدارة الجلسات manage-session.js.
- [x] T042: بناء حالات استخدام manage-inbox.js, move-lead.js, ingest-message.js.
- [x] T043: تجميع إسقاطات القراءة الخمس في get-crm-views.js.
- [x] T044: بناء خادم Hono وحارس الأصل والوسيطات في app.js, transport.js, session-middleware.js.
- [x] T045: بناء مسارات المصادقة والتفضيلات في routes/auth.js.
- [x] T046: بناء مسارات صندوق الوارد والصفقات في routes/inbox.js و routes/pipeline.js.
- [x] T047: بناء مسارات جهات الاتصال والحجوزات والنتائج في routes/contacts.js, bookings.js, results.js.
- [x] T048: بناء ناقل الأحداث ومسار البث الحي SSE في events-bus.js و routes/events.js.
- [x] T049: بناء قواميس التعريب المطابقة ar.js, en.js, index.js.
- [x] T050: بناء وسيط التحقق من اللغة ومسارات الصفحات المحمية في locale.js و routes/pages.js.
- [x] T051: بناء الرموز البصرية Dark Glass والتصميم المتجاوب في tokens.css و shell.css.
- [x] T052: بناء شريط التنقل الجانبي وقوائم الأكورديون الـ 18 في nav.js.
- [x] T053: بناء عميل API ועميل الأحداث الحية في api.js و events.js.
- [x] T054: ربط هيكل الواجهة وتسجيل الدخول والعرض الديناميكي في index.html, login.html, shell.js.
- [x] T055: بناء عروض صندوق الوارد التفاعلي في modules/inbox.js.
- [x] T056: بناء لوحة كانبان الصفقات التفاعلية في modules/pipeline.js.
- [x] T057: بناء جدول جهات الاتصال القابل للبحث في modules/contacts.js.
- [x] T058: بناء عرض الحجوزات المجمعة يومياً في modules/bookings.js.
- [x] T059: بناء بطاقات مؤشرات النتائج والأعمال في modules/results.js.
- [x] T060: تجميع خادم التطبيق الواحد والإغلاق الرشيق في src/main.js.
- [x] T061: بناء بذور المستأجرين وسكربت الإطلاق scripts/seed-test.js و scripts/dev.ps1.
- [x] T062: فحص وتحديث المعايير البصرية وتوثيق Graphify.
- [x] T063: بناء إعدادات الحاويات والنشر في deploy/Dockerfile, postgres.Dockerfile, docker-compose.prod.yml.
- [x] T064: اختبارات قيود Clean Architecture وعزل المراجع في tests/unit/architecture.test.js.
- [x] T065: التنفيذ الشامل لـ quickstart.md واعتماد اكتمال المرحلة 1 بنجاح 100%.

*(لا توجد أي مهام معلقة في Spec 001 — جميع مهام Spec 001 من T001 إلى T065 مكتملة ومحققة ومقفلة بالوسم `spec-001-locked`)*

### مهام Spec 002 المنجزة (البوابتان G1 و G2 — 20 مهمة مكتملة 100%):
- [x] T001: إعادة تشغيل REA وتسجيل أدلة Vocero و OpenWA في research.md (المعرفات: `ev_2f2514cc...`, `ev_bf1b2a80...`, `ev_6a5c3a01...`).
- [x] T002: توسيع اختبارات Clean Architecture في tests/unit/architecture.test.js (حظر الاستيراد الخارجي في Domain/Ports وحظر Baileys الاستاتيكي).
- [x] T003: بناء آلة حالات الجلسة وتسييج الأجيال وقيد إقرار مخاطر Baileys الصريح في src/domain/wa/session-state.js.
- [x] T004: بناء سياسات الإرسال وحساب نافذة الـ 24 ساعة CSW بأزمنة نقية في src/domain/wa/send-policy.js.
- [x] T005: بناء عقود DTO ومنافذ جلسات الواتساب في src/application/ports/whatsapp.port.js.
- [x] T006: بناء عقود منافذ قنوات التراسل والمصادقة في src/application/ports/channel.port.js.
- [x] T007: بناء عقود بوابة الواتساب ووحدة العمل والساعة والحارس في src/application/ports/wa-gateway.port.js.
- [x] T008: بناء اختبارات وحدة نطاق الواتساب في tests/unit/wa-domain.test.js (24/24 اختباراً ناجحاً).
- [x] T009: تسجيل بوابة G1 وتحديث خريطة المشروع وGraphify.
- [x] T010: بناء الترحيل 012_wa_session_accounts.sql (generation, restore_allowed, risk_acknowledged, route_id).
- [x] T011: بناء الترحيل 013_wa_crm_bridge.sql (wa_session_id, channel_credential_id, provider_chat_ref, CSW index).
- [x] T012: بناء الترحيل 014_wa_delivery_admin.sql (permissions, expires_at, event_types, failure_code, append-only trigger).
- [x] T013: اختبارات قبول الترحيلات الـ 15 وثبات 37 جدولاً وإصدار PG 18.6 في tests/integration/wa-migrations.test.js.
- [x] T014: مستودع جلسات الواتساب وتفعيل OWNER الذري والتسييج الأحادي في src/infrastructure/db/repositories/wa-sessions.js.
- [x] T015: مستودع استقبال الأحداث ومطابقة المسارات وعزل القنوات في src/infrastructure/db/repositories/wa-ingress.js.
- [x] T016: استخراج وحدة الكتابة المشتركة insertMessageTx في src/infrastructure/db/repositories/inbox.js دون كسر 001.
- [x] T017: مستودع إدراج الأعمال وحجز المهام SKIP LOCKED وعزل العمال في src/infrastructure/db/repositories/wa-dispatch.js.
- [x] T018: مستودع الإدارة والمفاتيح والقوالب والأتمتة والسجلات المحمية في src/infrastructure/db/repositories/wa-admin.js.
- [x] T019: اختبارات تكامل قاعدة بيانات بوابة الواتساب والقيود في tests/integration/wa-db.test.js (15/15 ناجحاً).
- [x] T020: تسجيل G2 وقياسات EXPLAIN وتحديث Graphify في PROJECT_MAP.md.

### مهام Spec 002 المنجزة (البوابات G3 و G4 — 35 مهمة مكتملة 100%):
- [x] T021: بناء حالات استخدام إدارة الجلسات في src/application/use-cases/wa-sessions.js.
- [x] T022: بناء محرك Baileys المفصول مع التحميل الديناميكي الكسول في src/infrastructure/channels/baileys-engine.js.
- [x] T023: بناء محول Meta WhatsApp Cloud الرسمي والتحقق من التوقيع في src/infrastructure/channels/meta-whatsapp.js.
- [x] T024: بناء محول Instagram Direct الرسمي في src/infrastructure/channels/instagram.js.
- [x] T025: بناء محول Facebook Messenger الرسمي في src/infrastructure/channels/messenger.js.
- [x] T026: بناء محول TikTok Business Messaging الرسمي في src/infrastructure/channels/tiktok.js.
- [x] T027: بناء حالة استخدام استقبال الأحداث وتطبيعها في src/application/use-cases/wa-ingress.js.
- [x] T028: بناء حالة استخدام الإرسال المقيد وحارس CSW في src/application/use-cases/wa-dispatch.js.
- [x] T029: بناء حالة استخدام إدارة البوابة والمفاتيح والقوالب في src/application/use-cases/wa-admin.js.
- [x] T030: بناء محول تسليم الويب هوك والتوقيع وSSRF في src/infrastructure/channels/webhook-delivery.js.
- [x] T031: بناء مسارات HTTP لإدارة البوابة والمفاتيح والقوالب في src/infrastructure/http/routes/wa-admin.js.
- [x] T032: بناء مسارات HTTP لجلسات الواتساب وتحدي الاقتران في src/infrastructure/http/routes/wa-sessions.js.
- [x] T033: بناء مسارات HTTP لاستقبال الويب هوك والتحقق من التوقيع في src/infrastructure/http/routes/wa-ingress.js.
- [x] T034: بناء مسارات HTTP للمحادثات والإرسال المقيد واختبار الرسائل في src/infrastructure/http/routes/wa-chats.js.
- [x] T035: ربط مسارات البوابة في تطبيق Hono الرئيسي src/infrastructure/http/app.js.
- [x] T036: ضبط نقطة الدخول الموحدة src/main.js والإغلاق الرشيق وتفريغ الموارد.
- [x] T037: بناء اختبارات التكامل الشاملة لمسارات البوابة في tests/integration/wa-http.test.js (7/7 ناجحاً).
- [x] T038: تسجيل بوابة G3 وتحديث خريطة المشروع وGraphify.
- [x] T039: بناء وحدة لوحة القيادة التفاعلية في src/web/modules/wa-dashboard.js.
- [x] T040: بناء وحدة إدارة الجلسات وتحدي QR في src/web/modules/wa-sessions.js.
- [x] T041: بناء وحدة محادثات الواتساب ومفتش CSW في src/web/modules/wa-chats.js.
- [x] T042: بناء وحدة فحص الأرقام E.164 في src/web/modules/wa-number-checker.js.
- [x] T043: بناء وحدة إدارة الويب هوك والتسليمات في src/web/modules/wa-webhooks.js.
- [x] T044: بناء وحدة قوالب الرسائل المعتمدة في src/web/modules/wa-templates.js.
- [x] T045: بناء وحدة مفاتيح الـ API وإصدارها لمرة واحدة في src/web/modules/wa-api-keys.js.
- [x] T046: بناء وحدة اختبار الإرسال ومعاينة القرار في src/web/modules/wa-message-test.js.
- [x] T047: بناء وحدة صحة البنية التحتية والمهام المعلقة في src/web/modules/wa-infrastructure.js.
- [x] T048: بناء وحدة كتالوج الإضافات والتكاملات في src/web/modules/wa-add-ons.js.
- [x] T049: بناء وحدة سجلات التدقيق المحمية في src/web/modules/wa-audit-logs.js.
- [x] T050: ربط وحدات البوابة الـ 11 مع هيكل الواجهة src/web/shell.js وقوائم nav.js.
- [x] T051: تعريب وتحديث قواميس AR و EN بتطابق 1:1 تام لكافة وحدات البوابة الـ 11.
- [x] T052: تحديث وحدة صندوق الوارد src/web/modules/inbox.js لعرض سياسات المزود ونافذة CSW.
- [x] T053: بناء اختبارات تطابق القواميس والتنقل للبوابة في tests/unit/wa-locales.test.js (5/5 ناجحاً).
- [x] T054: تنفيذ اختبارات المعايرة القياسية وسكربت scripts/verify-quickstart.js وقياس الذاكرة (77.9 MB < 80MB).
- [x] T055: قفل البوابة G4 وتحديث Graphify و PROJECT_MAP.md واعتماد اكتمال Spec 002 بنسبة 100%.

*(لا توجد أي مهام معلقة في Spec 002 — جميع المهام الـ 55 من T001 إلى T055 منجزة ومحققة بالكامل 100% ومقفلة)*

---

## [SPEC_002_FINAL_VERIFICATION_EVIDENCE] (2026-11-22)

### 1. نتائج حزم الاختبارات الكاملة (81 اختباراً ناجحاً 100% بصفر فشل):
- **`npm run check` (TypeScript / JSDoc Type Check):** ناجح 100% بصفر أخطاء (`0 errors, exit code 0`).
- **`npm run test:unit` (29 اختباراً - 100% Pass):**
  - 6 اختبارات Clean Architecture الصارمة (عزل النطاق، عزل المنافذ، حظر الاستيراد من البنية التحتية في طبقة التطبيق، عزل المراجع والمكتبات المحظورة، وحظر الاستيراد الاستاتيكي لـ Baileys).
  - 5 اختبارات للتشفير والتحصين ضد التلاعب بـ AES-256-GCM وسياق المستأجر وتجزئة scrypt.
  - 4 اختبارات لانتقالات النطاق الصارمة في الـ CRM (الرسائل، المراحل، الحجوزات المؤقتة).
  - 2 اختبار لتطابق قواميس CRM الأساسية عربي/إنجليزي.
  - 2 اختبار لآلة حالات جلسة الواتساب وتسييج الأجيال والإقرار الصريح للمخاطر (SC-001).
  - 2 اختبار لنافذة خدمة العملاء الـ 24 ساعة (CSW) وسياسات الإرسال المحقونة (SC-003).
  - 4 اختبارات متقدمة لقواميس وحدات بوابة الواتساب الـ 11 وتطابق المفاتيح العميق 1:1 وسلامة الترجمة والتراجع.
- **`npm run test:wa-http` (7 اختبارات - 100% Pass):**
  - لوحة القيادة وإحصائيات الرسائل المجمعة حسب نوع الرسالة والاتجاه.
  - دورة حياة الجلسات وتحدي QR والاقتران وحظر دور STAFF وقبول OWNER حصرياً مع `risk_acknowledged: true`.
  - استقبال خطافات الويب (Meta Webhook) والتحقق من التوقيع SHA-256 والتخزين المتين دون استهلاك مسبق لـ JSON.
  - تقييم سياسات الإرسال (CSW 24h) ومنع التكرار بحارس مفتاح التكرار `Idempotency-Key`.
  - إصدار مفاتيح الـ API المحمية بنطاقات `messages:send` وإخفاء البصمات والمصادقة الصارمة.
  - حماية SSRF وتوليد تواقيع HMAC-SHA256 الصادرة لتسليم الويب هوك.
- **`npm run test:wa-db` (15 اختباراً - 100% Pass):**
  - تسييج الأجيال والجلسات وتفعيل المالك OWNER الحصري مع إقرار المخاطر الذري وسجل التدقيق الفوري.
  - منع تكرار الرسائل الواردة وعزل المحادثات حسب مصدر الحساب (حظر الربط المزدوج).
  - تأجير مهام صندوق الصادر عبر `FOR UPDATE SKIP LOCKED` وعزل العمال التام حسب نوع الحدث (`event_type`).
  - التحصين الصارم لجدول سجلات التدقيق `wa_engine.wa_audit_logs` برفض أي تعديل أو حذف أو تفريغ (Append-Only Trigger).
  - عزل المستأجرين المتعددين (Tenant A vs Tenant B) ومنع تسريب الجلسات أو المحادثات عبر القيود المركبة.
  - إخفاء بصمات المفاتيح (Masking) وعدم تسريب التوكنات إلا لمرة واحدة عند الإنشاء والمصادقة الصارمة.
  - سلامة ترحيلات Spec 002 (012 و 013 و 014) والثبات الصارم لـ 37 جدولاً على PostgreSQL 18.6.
- **`npm run test:db` (15 اختباراً - 100% Pass):**
  - اختبارات الترحيلات 000 إلى 011، القفل الاستشاري، الحفاظ على 37 جدولاً، والتحقق من عدم تكرار الترحيل.
  - محددات DDIA لنواة الـ CRM.
- **`npm run test:http` (15 اختباراً - 100% Pass):**
  - اختبارات عقود المصادقة، وتدفق SSE الحي، ومسارات CRM المعزولة، وحارس الـ CSRF Origin.
- **`npm run verify:ddia` (Spec 001 Indexes):**
  - `idx_messages_org_ext_status` (Index Only Scan, 0.076 ms).
  - `idx_conversations_org_channel_last` (Index Scan, 0.118 ms).
- **`npm run verify:wa-ddia` (Spec 002 Gate G2 Indexes — جميعها حققت المستهدف < 0.5 ms):**
  - **1. 24h CSW Window Check (`idx_messages_org_conv_provider_occurred`):**
    - **Scan Type:** `Index Only Scan` — **Execution Time:** **0.091 ms** (المستهدف < 0.5 ms: **MET**).
  - **2. Partial Restore Session Query (`idx_wa_sessions_restore`):**
    - **Scan Type:** `Bitmap Index Scan` — **Execution Time:** **0.171 ms** (المستهدف < 0.5 ms: **MET**).
  - **3. Webhook Route ID Resolution (`uq_channel_credentials_route_id`):**
    - **Scan Type:** `Index Scan` — **Execution Time:** **0.044 ms** (المستهدف < 0.5 ms: **MET**).
  - **4. Gateway Outbox Task Claim (`idx_dispatch_outbox_gateway_claim`):**
    - **Scan Type:** `Index Scan` — **Execution Time:** **0.120 ms** (المستهدف < 0.5 ms: **MET**).
- **`npm run verify:quickstart` (Spec 002 Gate G4 Quickstart Benchmark):**
  - **PostgreSQL Server Version:** `180006` (PostgreSQL 18.6) — **محقق**.
  - **عدد الجداول الفعلي:** **37 جدولاً بالضبط** عبر crm, wa_engine, memory — **محقق**.
  - **PID الخادم المنفصل:** `5148` (أو المعرف الفعلي في كل تشغيل) — **محقق**.
  - **استهلاك الذاكرة الفعلي عند الإقلاع (Startup RSS):** **77.9 MB** (المستهدف ~80MB: **MET**).
  - **التحميل الكسول لمكتبة Baileys:** صفر تحميل عند الإقلاع دون جلسة نشطة — **محقق**.
  - **الإغلاق الرشيق (Graceful Shutdown):** استجابة لإشارة `SIGTERM` وإفراغ الموارد بدون تسريب — **محقق**.

### 2. حالة رسم المعرفة المعماري Graphify (تحديث G4 النهائي):
- **الأداة:** `E:\Programs\Graphify\graphify-local.cmd update .` + MCP `graphify-local/graph_stats`.
- **العقد (Nodes):** **696 عقدة** (زيادة +108 عقد تمثل وحدات الواجهة الـ 11 وموصلات القنوات وحالات الاستخدام).
- **الحواف (Edges):** **1427 حافة** (زيادة +459 حافة تربط الواجهة بالمسارات وحالات الاستخدام بالمنافذ).
- **المجتمعات (Communities):** **53 مجتمعاً**.
- **دقة الاستخراج (EXTRACTED):** **97%**.
- **الملفات المحدثة:** `graphify-out/graph.html`, `graphify-out/graph.json`, `graphify-out/GRAPH_REPORT.md`.

### 3. ثوابت العزل المعماري الصارمة المحققة:
- **إجمالي الجداول:** **37 جدولاً بالضبط** (ثابت 100%؛ صفر جداول زائدة).
- **سلامة الترحيلات السابقة:** الترحيلات 000 إلى 011 لم تُمس وبصماتها مطابقة لخط الأساس `spec-001-locked`.
- **العزل الخارجي:** مجلد المرجع `_references/vocero-crm` لم يُمس (قراءة فقط)، و`E:\Programs\cognee` معزول تماماً ومستقل 100%.
- **نسخة PostgreSQL:** مطابقة حصرياً للإصدار **18.6** (`180006`).
- **قواعد Clean Architecture:** صفر استيراد خارجي أو من أطر العمل في Domain و Ports، وطبقة التطبيق تستقبل المستودعات عبر الحقن الصريح `deps`.

---

## [CLOUD_DEV_QUALIFICATION_AND_REA_EVIDENCE] (2026-12-25 — Branch `agent/cloud-dev-setup`)

### 1. تأهيل البيئة السحابية وحلول ما قبل Spec 003
- **حزم `npm` المضافة في `package.json`:** `@whiskeysockets/baileys` (`^7.3.0`, كسول ديناميكي فقط), `@lancedb/lancedb` (`^0.42.1`), `qrcode` (`^1.5.4`), `zod` (`^4.6.7`).
- **الترحيل غير الكاسر `015_wa_audit_truncate_trigger.sql`:** أضيف trigger الجملة `trg_prevent_wa_audit_logs_truncate` (`BEFORE TRUNCATE FOR EACH STATEMENT`) على `wa_engine.wa_audit_logs` مع الحفاظ التام على بصمات `000`–`014` والعدد الثابت **37 جدولاً**، وتحديث `tests/integration/wa-migrations.test.js` إلى 16 ترحيلاً.
- **إصلاح `scripts/dev.ps1`:** عزل متغير `MS_CRM_ENV=test` حول تشغيل `scripts/seed-test.js` ثم استعادة `development` قبل `node src/main.js`.
- **الأدوات المثبتة في البيئة السحابية:** `rea` CLI (`7.2.0`), `graphify` (`0.9.133` + `tree-sitter-sql 0.3.13`), `specify` (`1.5.1`), `google-chrome` (`REA_BROWSER_EXECUTABLE`), و `ms_crm_dev_pg` (`postgres:18.6-bookworm`, `180006`).

### 2. نتائج التحقق الكامل (81/81 اختباراً ناجحاً 100% بصفر فشل)
- `npm run check`: **PASS** (`0` أخطاء)
- `npm run test:unit`: **29/29 PASS**
- `npm run test:db`: **15/15 PASS**
- `npm run test:wa-db`: **15/15 PASS** (تحقق كامل من `UPDATE` / `DELETE` / `TRUNCATE` و 16 ترحيلاً و 37 جدولاً)
- `npm run test:http`: **15/15 PASS**
- `npm run test:wa-http`: **7/7 PASS**
- `npm run verify:ddia`: **PASS** (`idx_messages_org_ext_status` `0.036 ms`, `idx_conversations_org_channel_last` `0.043 ms`, Scoped ACK `0.350 ms`)
- `npm run verify:wa-ddia`: **PASS** (`0.039 ms`, `0.063 ms`, `0.015 ms`, `0.048 ms`)
- `npm run verify:quickstart`: **PASS** (PG `180006`, 37 جدولاً, Startup RSS **44.7 MB** < 80 MB, Baileys lazy-loaded, SIGTERM clean exit `0`)

### 3. سجل أدلة REA CLI الساكنة (2026-12-25 — تحضير Spec 003 و Spec 004)
*(أدلة ساكنة structure-only على نسخ المراجع النظيفة تحت `_references/`؛ لا تثبت التنفيذ الحي وقت التشغيل، ومحفوظة خارج Git)*

| المرجع المحلل | Parent Evidence ID | Root SHA-256 | ملفات محللة | إخفاقات Parse |
| --- | --- | --- | --- | --- |
| `ms-crm/src` (كود المشروع الحالي) | `ev_26ab3a0c82f2a05d4bb7c0afd83aba9422e11298055b380710792eb6aaec457c` | `09b5474229a7b13ff0d8b2f41e4371d2cf4ff38f34b592d25adc0d9ecc334445` | 89 JS (91 relevant) | 0 |
| `_references/cognee/cognee-frontend/src` | `ev_dc4ac5b73948b866b3df49ca56ba5af9ecdc5d42daf687796b0022d9db6e308c` | `c9ccb4c40500dd536c5f5c0c5f10a62de1cf69c0bff638766225c5756300c55d` | 795 | 0 |
| `_references/openwa/src/engine` | `ev_1e605d709592588727423745341c2ee0f4de4479389e907093b7fd67d8a38d5e` | `d5fc00e78ee0783f0ef500506e71611951d39b4ce20b81cc5421d540479dfec2` | 180 | 0 |
| `_references/openwa/src/modules/message` | `ev_8668972714f4b11253892b6a3e2114810ba0ffffb11a831a13a7996609d27caa` | `6d4f9df8bf99894ffa876a87f167ab791fe4cce27b2613ab65d1c88f3f45b739` | 55 | 0 |
| `_references/vocero-crm/src/app/(app)` | `ev_dd2108a66eda9f1c9af0dc6080ab240e8b324d85a4ffb23a53d5436024c2c078` | `eb7e5f34ebcb485c03f237cc797e5dfc3657602e1a2cccad4076431d31a0870e` | 26 | 0 |

### 4. حالة رسم المعرفة Graphify (مع `tree-sitter-sql` مفعّل)
- **العقد (Nodes):** **853 عقدة** (شاملة جداول SQL ومخططات `crm`/`wa_engine`/`memory`)
- **الحواف (Edges):** **1,693 حافة** (98% `EXTRACTED`، 2% `INFERRED`، 0% `AMBIGUOUS`)
- **المجتمعات (Communities):** **66 مجتمعاً**
- **الملفات المولدة:** `graphify-out/graph.html`, `graphify-out/graph.json`, `graphify-out/GRAPH_REPORT.md`

---

## [SPEC_003_REFERENCE_CLONING_BLUEPRINT] (2026-12-25 — Branch `agent/spec-003-reference-cloning`)

### 1. الحوكمة والدستور (`v1.1.0`)
- تم تعديل [`.specify/memory/constitution.md`](file:///home/antigravity/Theeng-expo-Mostafa/ms-crm/.specify/memory/constitution.md) من `1.0.0` إلى **`1.1.0`**: ترسيخ `designing-data-intensive-applications` (DDIA) كمرجع أساسي أول لتصميم وتطور مخططات PostgreSQL `18.6` بجانب `clean-architecture`، والسماح بتوسعة إضافية للأمام فقط (`016+`)، واعتماد وضع التشغيل المؤقت المعزول للمراجع داخل `_references/` (مُتجاهلة في Git).
- تم تحديث `.agents/skills/ms-crm-dev-workflow/SKILL.md` و`/home/antigravity/env-setup.sh`.

### 2. أحدث نسخ المراجع (`_references/` — Gitignored) + `REA CLI v2`
| المرجع | الإصدار / SHA | Parent Evidence ID | ملفات محللة | عقد AST | Findings | Parse Failures |
|---|---|---|---:|---:|---:|---:|
| `vocero-crm/src/lib/db` | `v2.18.0` (`1ec8aa5d`) | `ev_50104c6e4d5024e90a5a67d2c53141f34e7df8b973e75c959a4569d812205ed6` | 4 | 7,500 | 8 | 0 |
| `vocero-crm/src/app/(app)` | `v2.18.0` (`1ec8aa5d`) | `ev_ddf45fddec429fca0ef3a8c5cf3f60f14885e836c0e388d9d0448628e36b3545` | 26 | 2,015 | 117 | 0 |
| `vocero-crm/src/app/api` | `v2.18.0` (`1ec8aa5d`) | `ev_757cce38594d187c9879796960dcaae1b64cdcf520e6145c46e318b654947684` | 166 | 32,577 | 642 | 0 |
| `openwa/src/engine` | `v0.41.5` (`1442e1b0`) | `ev_8f3fda0dcf149f159c54759d87a10a13f784acc88b6f2fb0fd48280c8103d232` | 347 | 882,454 | 2,518 | 0 |
| `openwa/dashboard/src/pages` | `v0.41.5` (`1442e1b0`) | `ev_7e68ea3064c8ab55461a71070a2d5cc9c5d3bf3d78b617c8650b5ab044d0e49b` | 86 | 299,481 | 1,399 | 0 |
| `cognee-frontend/src/app/(graph)` | `v1.6.19` (`8cbd05c`) | `ev_073a55832a79ae6418417d05e933a1adf8a3008821bec48eb20d8a29977cf184` | 6 | 3,016 | 18 | 0 |
| `cognee-frontend/src/app/(app)` | `v1.6.19` (`8cbd05c`) | `ev_9c8b0f0f08e5b034ea5e33eadf8590383f8cc3e77bfcabf56f970fc6c28c32a6` | 186 | 156,509 | 748 | 0 |

- **`vocero-crm v2.18.0`:** 46 جدول Drizzle (مُحققة في `vocero_ref_db`).
- **`OpenWA v0.41.5`:** 24 كيان TypeORM (`26 openwa.sqlite` + `7 main.sqlite`) و`openapi.json` (`166 paths`, `240 schemas`).
- **`Cognee v1.6.19`:** محرك Canvas 2D نقي (`cognee-frontend/src/modules/business/canvas/`).
- **`n8n-workflows`:** مؤجل إلى **Spec 007** بانتظار النسخ المحدّثة (FB+IG).

### 3. اللقطات البصرية الموثقة (`_references/ui-screenshots/` — Gitignored)
- `vocero-inbox.png` (`312K`) — صندوق الوارد ثلاثي الأعمدة بعد `pnpm seed:demo`.
- `vocero-agent-lab.png` (`131K`) — صفحة `/agent` (استوديو الوكيل والقدرات وقاعدة المعرفة).
- `cognee-dashboard.png` (`84K`) — واجهة Cognee v1.6.19 (Fixture API قراءة فقط على `127.0.0.1:8000`؛ تم توثيق أن البطاقات المحلية Cloud-upsell وستُبنى ببيانات PG حقيقية في MS-CRM).
- `cognee-canvas-mindmap.png` (`204K`) — محرك HTML5 Canvas 2D Mindmap (`Cluster Hulls`, `Minimap`, `Inspector`).
- `openwa-login.png` (`46K`) — شاشة الدخول `v0.41.5 · 20261225` (حُجب `POST /api/auth/session` في الـ Proxy الرملي بـ `403` قبل وصوله لـ OpenWA؛ موثّق بشفافية ومغطّى عبر REA و`openapi.json`).

### 4. ملفات Spec 003 (`specs/003-reference-cloning-analysis/`)
- `spec.md`, `research.md`, `data-model.md` (DDIA-Primary)، `contracts/api.md` (Clean Architecture Ports)، `contracts/ui.md`, `plan.md`, `tasks.md`, `quickstart.md`, `checklists/requirements-quality.md`.
- **حالة قاعدة البيانات:** لم يُعدّل `src/` ولم يُضَف أي ترحيل SQL جديد (**16 ترحيلاً `000`–`015` — 37 جدولاً أساسياً**).

### 5. التحقق الكامل وGraphify (2026-12-25)
- `npm run check`: **PASS** (`0` errors)
- `npm run test:unit`: **29/29 PASS** | `test:db`: **15/15 PASS** | `test:wa-db`: **15/15 PASS** | `test:http`: **15/15 PASS** | `test:wa-http`: **7/7 PASS** (**81/81 إجمالي — 0 فشل**)
- `npm run verify:quickstart`: **PASS** (PG `180006`, 37 جدولاً, Startup RSS **44.3 MB** < 80 MB, clean SIGTERM exit `0`)
- `env-setup.sh`: **PASS** (exit `0`)
- **Graphify (`graphify update .`):** **933 nodes · 1,767 edges · 75 communities** (`98% EXTRACTED`, `2% INFERRED`, `0% AMBIGUOUS`)

### 6. خارطة البناء التالية
1. **Spec 004:** `Cognee v1.6.19` الذاكرة والمعرفة + `vector_index_outbox` + 7 شاشات منها HTML5 Canvas 2D Mindmap (`016`–`017`).
2. **Spec 005:** `OpenWA v0.41.5` ربط Baileys/Meta الحقيقي + LID/Idempotency/Batches/Outbox + ترقية الـ 11 شاشة (`018`).
3. **Spec 006:** `vocero-crm v2.18.0` تكافؤ الـ CRM الكامل (`/inbox` ثلاثي الأعمدة، `/agent`, `/lab`, `/settings/*`, `/bookings`, `/results`) + الصقل البصري (`gsap`, `fonts/`, `/favicon.ico`, شارة SSE) (`019`–`020`).
4. **Spec 007 (مؤجل):** `n8n-workflows` (عقل الوكيل، البافر، Watchdog، ومستورد العمليات) بعد إرفاق النسخ المحدّثة.

---

## [SPEC_004_MEMORY_GRAPHRAG] (2026-12-25 — Branch `agent/spec-004-memory-graphrag`)

### 1. قاعدة البيانات والترحيلات (`016`–`017` — DDIA Forward-Only)
- الترحيلات `000`–`015` لم تُمس مطلقاً.
- **`016_memory_pipeline_vector_outbox.sql`:** توسعة `memory.datasets`/`documents`/`document_chunks` (عمود `search_tsv tsvector GENERATED ALWAYS AS (to_tsvector('simple', body)) STORED` + فهرس GIN ثنائي اللغة)/`session_turns`، وإضافة **`memory.pipeline_runs`** و**`memory.vector_index_outbox`** (`SKIP LOCKED` + `lease_epoch` لمنع Dual Writes).
- **`017_memory_graph_metrics_skills.sql`:** توسعة `memory.graph_nodes`/`graph_edges`/`skills`/`memory_api_keys` وإضافة **`memory.dataset_graph_metrics`**.
- **إجمالي القاعدة:** **18 ترحيلاً — 40 جدولاً أساسياً** (`crm`: 20، `wa_engine`: 9، `memory`: 11) على PostgreSQL `18.6` (`180006`).

### 2. الباك إند والواجهة (Clean Architecture + Pure Vanilla HTML5/CSS3/JS/Canvas 2D)
- **SpecKit:** `specs/004-memory-graphrag/{spec,plan,research,data-model,quickstart,tasks}.md` + `contracts/{api,ui}.md`.
- **النطاق والمنافذ وحالات الاستخدام:** `src/domain/memory/{chunker,metrics}.js` (صفر `Date.now()` / `node:crypto`)، `src/application/ports/memory.port.js`، `src/application/use-cases/memory-{datasets,graph,search,sessions-skills}.js`.
- **المحولات والمسارات:** `src/infrastructure/db/repositories/memory.js` (`ingestDocumentTx` ذري بلا Dual Writes)، `src/infrastructure/memory/postgres-graph.js` (`WITH RECURSIVE ... CYCLE`)، `src/infrastructure/memory/vector-lancedb.js` (تحميل كسول ديناميكي فقط)، `src/infrastructure/http/routes/memory.js` (حد `128 KiB` لرفع المستندات، `16 KiB` لبقية `/api/*`، وبث SSE `memory.dataset_updated`/`memory.graph_grew`/`memory.pipeline_run`).
- **الشاشات الـ 7 (`ar` RTL / `en` LTR):** `memory-{overview,datasets,graph,canvas,search,sessions,skills,integrations}.js` (بدون أي React/Mantine/Upsell Cards؛ محرك **HTML5 Canvas 2D Mindmap** نقي مع `Cluster Hulls`, `Filaments`, `Minimap`, `Inspector`, تتبع المسار `Shift+Click`, وتحليل الأثر) + إضافة `src/web/favicon.svg`.

### 3. إصلاحات المراجعة النهائية (Coordinator Audit)
1. تفعيل مصادقة `X-API-Key: mscrm_mem_*` الضيقة والآمنة على `POST /api/memory/search` فقط (مقيّدة بـ `datasetId` و`revoked_at`/`expires_at`/`scopes`؛ التعديلات تبقى cookie+CSRF+`OWNER` فقط) لتطابق مثال `cURL` في `/memory/integrations`.
2. إخفاء الـ Minimap المتداخلة داخل معاينة `/memory/overview` (`showMinimap: false`).
3. تقليل تزاحم تسميات الروابط على لوحة `Canvas 2D Mindmap` (إظهار حتى 6 تسميات فقط للمسار أو عند التحويم/التكبير).
4. حذف الشرط الميت (`|| true`) في `src/domain/memory/metrics.js`.

### 4. نتائج التحقق النهائي وGraphify (2026-12-25)
- `npm run check`: **PASS** (`0` errors)
- **99/99 اختباراً ناجحاً بصفر فشل:** `test:unit` **35/35** · `test:db` **15/15** · `test:wa-db` **15/15** · `test:memory-db` **6/6** · `test:http` **15/15** · `test:wa-http` **7/7** · `test:memory-http` **6/6** (شاملاً اختبارات `X-API-Key` الجديدة).
- `npm run verify:quickstart`: **PASS** (PG `180006`، **40 جدولاً**، Startup RSS **45.2 MB** < 80 MB، إغلاق رشيق `SIGTERM` `0`).
- **الفحص الحي بالمتصفح المدمج:** كل الشاشات الـ 7 تم فحصها في `ar` RTL و`en` LTR بصفر أخطاء console/page/HTTP >= 400.
- **Graphify (`graphify update .`):** **1,244 nodes · 2,425 edges · 86 communities**.


