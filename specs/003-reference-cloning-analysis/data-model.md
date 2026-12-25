# Data Model Evolution Blueprint (DDIA-Primary) — Spec 003

**المرجع الأساسي:** `designing-data-intensive-applications` (DDIA — Ch. 2, 3, 4, 7, 9, 11, 12)  
**قاعدة البيانات:** PostgreSQL `18.6` (`server_version_num = 180006`) عبر `postgres.js` (دون ORM)  
**الحالة الحالية:** **16 ترحيلاً (`000`–`015`) — 37 جدولاً أساسياً** (`crm`: 20، `wa_engine`: 9، `memory`: 8)  
**ترحيلات جديدة في Spec 003:** **0** (جميع الإضافات أدناه مخططة للترحيلات الأمامية الإضافية `016+` في Specs 004–006)  

---

## 1. خريطة التحويل الشاملة (Upstream → `ms_crm_db`)

### أ. `vocero-crm v2.18.0` (كافة الجداول الـ 46 في `vocero_ref_db`)

| الجدول في Vocero (`public.*`) | الوجهة في `ms_crm_db` | الحالة / الترحيل المخطط | ملاحظات DDIA / Clean Architecture |
|---|---|---|---|
| `organization` | `crm.organizations` | ✅ قائم (`001`, عمود `addon_settings` في `014`) | يضاف `business_tz`, `branding`, `appearance`, `sector` (`019`). |
| `user` | `crm.users` | ✅ قائم (`001`) | `scrypt` password verifier. |
| `member` | `crm.members` | ✅ قائم (`001`) | أدوار `OWNER` / `STAFF` + مفتاح مركّب `(organization_id, user_id)`. |
| `session` | `crm.sessions` | ✅ قائم (`001`) | Digest 32-byte (`BYTEA UNIQUE`). |
| `contact` | `crm.contacts` | ✅ قائم (`002`) | يضاف `notes`, `archived_at`, `custom_fields JSONB`, `followup_opt_out`, `lead_source` (`019`). |
| `conversation` | `crm.conversations` | ✅ قائم (`002`, جسر `013`) | يضاف `ai_enabled`, `ai_resume_at`, `handoff_reason`, `unread_count`, `csw_expires_at` (`019`). |
| `message` | `crm.messages` | ✅ قائم (`002`, `013`) | يضاف `origin` (`human`/`ai`/`automation`), `reply_to_message_id`, `meta JSONB` (`019`). |
| `media_asset` | `crm.media_assets` | ✅ قائم (`002`) | يضاف `checksum_sha256`, `mime_type` عند الحاجة (`019`). |
| `pipeline_stage` | `crm.pipeline_stages` | ✅ قائم (`003`) | يضاف `stage_kind` (`open`/`won`/`lost`), `color` (`019`). |
| `lead` | `crm.leads` | ✅ قائم (`003`) | يضاف `amount_cents BIGINT`, `currency`, `lost_reason`, `last_activity_at` (`019`). |
| `lead_stage_event` | `crm.lead_stage_events` | ✅ قائم (`003`) | Append-Only بـ Trigger. |
| `booking` | `crm.bookings` | ✅ قائم (`003`) | يضاف `timezone`, `meeting_url`, `reminder_sent_at` (`020`). |
| `agent_profile` | `crm.agent_profiles` | ✅ قائم (`004`) | يحوي `tone`, `instructions`, `escalation_rules`, `greeting`, `sector`, `resume_hours`, `role_flags JSONB`. |
| `ai_credentials` | `crm.ai_credentials` | ✅ قائم (`004`) | مغلف `AES-256-GCM` مربوط بسياق المنظمة. |
| `meta_credentials`, `instagram_credentials`, `messenger_credentials`, `tiktok_credentials`, `zoom_credentials`, `google_credentials`, `meta_app_settings` | `crm.channel_credentials` | ✅ موحّد (`004`, `013`) | توحيد الاعتمادات المشفرة مع `channel` + `external_account_ref` + `route_id` (يمنع تضخم 7 جداول متكررة). |
| `dispatch` | `crm.dispatch_outbox` | ✅ قائم (`006`) | Queue بـ `SKIP LOCKED` + `lease_epoch`. |
| `ia_vuelta` | `crm.ai_turns` | مخطط (`019`) | تتبع كل جولة استنتاج (tokens, latency, cost, outcome, guard_verdict). |
| `kb_entry` | `crm.kb_entries` | مخطط (`019`) | مداخل Q&A أو نص حر مع فهرس GIN `tsvector` + ربط اختياري بـ `memory.documents`. |
| `agent_test_case` | `crm.agent_test_cases` | مخطط (`019`) | سيناريوهات `/lab` (المدمجة والمخصصة). |
| `agent_test_run` | `crm.agent_test_runs` | مخطط (`019`) | نتائج تقييم `/lab` (`score`, `rubric JSONB`, `findings JSONB`). |
| `quick_reply` | `crm.quick_replies` | مخطط (`019`) | ردود سريعة ثنائية اللغة باختصار فريد `(organization_id, shortcut)`. |
| `conversation_note` | `crm.conversation_notes` | مخطط (`019`) | ملاحظات داخلية معزولة عن سيل رسائل العميل. |
| `conversation_pin` | `crm.conversation_pins` | مخطط (`019`) | تثبيت لكل `(organization_id, user_id, conversation_id)`. |
| `message_reaction` | `crm.message_reactions` | مخطط (`019`) | `UNIQUE (organization_id, message_id, actor_ref, emoji)`. |
| `calendar_settings` | `crm.calendar_settings` | مخطط (`020`) | ساعات العمل، المنطقة الزمنية، مدة الحجز (مفعّل افتراضياً دون بوابة 404). |
| `offered_slot` | `crm.offered_slots` | مخطط (`020`) | فترات معروضة مؤقتاً مع `UNIQUE` وقيد تداخل `EXCLUDE USING gist` / `FOR UPDATE`. |
| `automation` | `crm.automations` | مخطط (`020`) | قواعد أتمتة معطلة افتراضياً تمر بالحارس الحتمي. |
| `scheduled_followup` | `crm.scheduled_followups` | مخطط (`020`) | متابعات مجدولة مع إلغاء تلقائي عند `followup_opt_out` أو رد العميل. |
| `ad_attribution` | `crm.ad_attributions` | مخطط (`020`) | نسبة مصدر الإعلان (Click-to-WhatsApp / UTM) للعميل/المحادثة. |
| `conversion_event` | `crm.conversion_events` | مخطط (`020`) | أحداث تحويل CAPI (idempotent `event_id`). |
| `capi_settings` | `crm.capi_settings` | مخطط (`020`) | إعدادات Meta CAPI (المفاتيح في `secret_envelope`). |
| `template` | `wa_engine.wa_templates` | ✅ قائم (`009`, `014`) | يغطي قوالب القنوات المعتمدة. |
| `webhook_event` | `wa_engine.wa_webhook_events` | مخطط (`018`) | سجل الأحداث الواردة بعد التحقق من التوقيع لمنع التكرار عبر `UNIQUE (provider, external_event_id)`. |
| `api_key` | `wa_engine.wa_api_keys` / `memory.memory_api_keys` | ✅ قائم (`007`, `011`, `014`) | مفاتيح API مقيدة الصلاحية ومجزأة. |
| `account`, `verification`, `invitation`, `oauth_client`, `oauth_grant`, `oauth_token` | **مستبعدة عمداً** | — | جداول Better Auth/OAuth لا تنطبق على نظام `ms_crm_session` النقي ذي المستأجر الواحد لكل جلسة (Clean Architecture: تجنّب حمل framework غير مطلوب). |

### ب. `OpenWA v0.41.5` (كافة كيانات TypeORM الـ 24 / `openwa.sqlite` + `main.sqlite`)

| كيان OpenWA (`src/**/*.entity.ts`) | الوجهة في `ms_crm_db` | الحالة / الترحيل المخطط | ملاحظات DDIA |
|---|---|---|---|
| `sessions` | `wa_engine.wa_sessions` | ✅ قائم (`007`, `012`) | يضاف `quiet_hours JSONB`, `max_reconnect_attempts`, `link_preview`, `proxy_type`, `last_error_code` (`018`). |
| `api_keys` | `wa_engine.wa_api_keys` | ✅ قائم (`007`, `014`) | يضاف `allowed_ips CIDR[]`, `denied_permissions TEXT[]`, `allowed_chat_refs TEXT[]` (`018`). |
| `webhooks` | `wa_engine.wa_webhooks` | ✅ قائم (`008`, `014`) | يغطي التوقيع `HMAC-SHA256` و`event_types`. |
| `webhook_delivery_failures` | `wa_engine.wa_webhook_deliveries` | ✅ قائم (`008`, `014`) | يغطي حالة التسليم ومحاولات الفشل. |
| `templates` | `wa_engine.wa_templates` | ✅ قائم (`009`, `014`) | — |
| `automation_rules` | `wa_engine.wa_automation_rules` | ✅ قائم (`009`) | — |
| `audit_logs` | `wa_engine.wa_audit_logs` | ✅ قائم (`009`, `015`) | محمي بـ Triggers ضد `UPDATE`/`DELETE`/`TRUNCATE`. |
| `messages` | `crm.messages` | ✅ موحّد (`002`, `013`) | مصدر حقيقة واحد للرسائل (يمنع الكتابة المزدوجة — DDIA Ch. 11). |
| `baileys_stored_messages` | `crm.messages` | ✅ موحّد | بيانات الجلب للـ retry محفوظة في `meta` JSONB مضغوط ومقيّد الحجم عند الحاجة. |
| `chat_states` | `crm.conversations` | ✅ موحّد (`002`, `013`) | حالة الأرشفة/القراءة/الكتم تعيش على المحادثة الواحدة. |
| `conversation_mappings` | `crm.conversations` | ✅ موحّد (`013`) | `provider_chat_ref` + `wa_session_id`. |
| `lid_mappings` | `wa_engine.wa_lid_mappings` | مخطط (`018`) | ربط `lid` ↔ `phone_e164` لكل جلسة (`UNIQUE (organization_id, session_id, lid)`). |
| `send_idempotency_keys` | `wa_engine.wa_send_idempotency_keys` | مخطط (`018`) | `UNIQUE (organization_id, idempotency_key)` + `request_fingerprint` + `response_snapshot` + `expires_at`. |
| `message_batches` | `wa_engine.wa_message_batches` | مخطط (`018`) | رأس دفعة اختبار/إرسال رسائل مضبوطة المعدل. |
| `message_batch_results` | `wa_engine.wa_message_batch_results` | مخطط (`018`) | نتائج كل عنصر داخل الدفعة وحالة التجاوز/الفشل. |
| `pacing_chat_spellings` | `wa_engine.wa_pacing_state` | مخطط (`018`) | حالة التهدئة والـ Token Bucket لكل جلسة/محادثة عبر إعادة التشغيل. |
| `webhook_outbox_events` | `wa_engine.wa_webhook_outbox` | مخطط (`018`) | Transactional Outbox مضمون الترتيب قبل إرسال Webhook. |
| `ingress_events` | `wa_engine.wa_webhook_events` | مخطط (`018`) | موحّد مع `webhook_event` من Vocero لمنع ازدواجية جداول الاستقبال. |
| `status_updates` | `wa_engine.wa_status_updates` | مخطط (`018`) | حالات WhatsApp Stories المؤرشفة اختيارياً. |
| `plugin_registry`, `plugin_kv`, `plugin_instances`, `integration_delivery_failures` | `crm.organizations.addon_settings` + `wa_engine.wa_webhook_deliveries` | مدمجة / مستبعدة | لا نظام Plugins ديناميكي غير موثوق خارج النواة (أمان + بساطة). |
| `browser_sessions` | `crm.sessions` | ✅ موحّد (`001`) | جلسة موحدة عبر `ms_crm_session`. |
| `messages_fts*` (5 جداول SQLite افتراضية) | **مستبدلة عمداً** | — | تُستبدل بفهرس **PostgreSQL `GIN (to_tsvector('simple', body))`** على `crm.messages`. |

### ج. `Cognee v1.6.19` (كيانات الذاكرة ورسم المعرفة والجلسات والمهارات)

| مفهوم Cognee | الوجهة في `ms_crm_db` | الحالة / الترحيل المخطط | ملاحظات DDIA |
|---|---|---|---|
| `Dataset` | `memory.datasets` | ✅ قائم (`010`) | يضاف `description`, `processing_status`, `error_reason`, `updated_at` (`016`). |
| `Data` / `TextDocument` | `memory.documents` | ✅ قائم (`010`) | يضاف `mime_type`, `content_hash BYTEA`, `token_count`, `status` (`016`). |
| `DocumentChunk` | `memory.document_chunks` | ✅ قائم (`010`) | يضاف `chunk_hash BYTEA`, `token_count`, `embedding_version`, `search_tsv tsvector` (`016`). **مصدر الحقيقة الوحيد (System of Record).** |
| `Session` / `QA` / `Trace` | `memory.session_turns` | ✅ قائم (`010`) | يضاف `model_name`, `tokens_in`, `tokens_out`, `latency_ms`, `channel_prefix`, `trace JSONB` (`016`). |
| `Entity` / `Node` | `memory.graph_nodes` | ✅ قائم (`011`) | يضاف `node_kind` (`entity`/`document`/`chunk`/`summary`/`context`/`type`), `importance REAL`, `properties JSONB` (`017`). |
| `Edge` | `memory.graph_edges` | ✅ قائم (`011`) | يضاف `edge_class` (`structural`/`semantic`), `provenance_document_id` (`017`). |
| `Skill` | `memory.skills` | ✅ قائم (`011`) | يضاف `version`, `maintainer`, `tags TEXT[]`, `declared_tools TEXT[]`, `is_active` (`017`). |
| `Memory API Key` | `memory.memory_api_keys` | ✅ قائم (`011`) | يضاف `label`, `scopes TEXT[]`, `expires_at` (`017`). |
| `PipelineRun` / `EnrichmentRun` | `memory.pipeline_runs` | مخطط (`016`) | تتبع عمليات `ingest` / `cognify` / `memify` وحالاتها وزمنها وتوكناتها. |
| `GraphMetrics` (cache) | `memory.dataset_graph_metrics` | مخطط (`017`) | عدادات مسبقة الحساب (`num_nodes`, `num_edges`, `computed_at`) لتفادي traversal مكلف كما في `COG-5726`. |
| `VectorIndexOutbox` | `memory.vector_index_outbox` | مخطط (`016`) | Queue يغذي فهرس المتجهات المشتق (`@lancedb/lancedb` أو `pgvector`) دون كتابة مزدوجة. |

---

## 2. القرارات الهندسية المستندة إلى `DDIA`

### الفصل 2 — نماذج البيانات والاستعلامات (Data Models & Graphs)
- **النواة العلائقية أولاً:** جميع الكيانات ذات العلاقات الصارمة وعزل المستأجرين (`organization_id`) تستخدم مفاتيح أجنبية مركّبة `FOREIGN KEY (organization_id, ref_id)`.
- **استعلام الرسم البياني داخل PostgreSQL 18:** بدلاً من قاعدة بيانات Graph منفصلة، تُنفَّذ الاستكشافات متعددة القفزات (bounded hops `1..4`) عبر:
  ```sql
  WITH RECURSIVE walk(node_id, depth, path) AS (
    SELECT id, 0, ARRAY[id] FROM memory.graph_nodes
    WHERE organization_id = $1 AND dataset_id = $2 AND id = $3
    UNION ALL
    SELECT e.to_node_id, w.depth + 1, w.path || e.to_node_id
    FROM walk w
    JOIN memory.graph_edges e
      ON e.organization_id = $1 AND e.dataset_id = $2 AND e.from_node_id = w.node_id
    WHERE w.depth < $4 AND NOT (e.to_node_id = ANY(w.path))
  ) CYCLE node_id SET is_cycle USING cycle_path
  SELECT DISTINCT node_id, depth FROM walk WHERE NOT is_cycle;
  ```
- **JSONB المنضبط:** يُقصر على الحقول المتغيرة قليلة الاستعلام (`properties`, `rubric`, `meta`, `quiet_hours`) مع قيود `CHECK (jsonb_typeof(...) = 'object')`.

### الفصل 3 — التخزين والفهرسة (Indexing & Pagination)
- **فهارس B-tree مسبوقة بـ `organization_id`:** كل استعلام قائمة يبدأ بـ `(organization_id, ...)` لمنع تسريب المستأجرين وتحقيق `Index Scan` دون `Seq Scan`.
- **Keyset Cursor Pagination:** تُمنع `OFFSET` العميقة في الجداول الساخنة (`messages`, `wa_audit_logs`, `session_turns`) وتُستبدل بـ `(created_at, id) < ($cursor_ts, $cursor_id) ORDER BY created_at DESC, id DESC LIMIT $n`.
- **الفهارس الجزئية (Partial Indexes):** لطوابير العمل (`WHERE state IN ('pending', 'retry')`) والمفاتيح النشطة (`WHERE revoked_at IS NULL`) والمحادثات غير المقروءة.
- **البحث النصي الثنائي اللغة:** `GIN` على `to_tsvector('simple', coalesce(body, ''))` بدلاً من SQLite FTS5، لدعم العربية والإنجليزية دون فقدان جذور أو تعقيد قواميس ناقصة.
- **فهارس التغطية (Covering Indexes):** استمرار نمط `idx_messages_org_ext_status` لتحقيق `Index Only Scan` بصفر `Heap Fetches` (< 0.5 ms).

### الفصل 4 — التطور والتوافق (Schema Evolution)
- جميع الترحيلات القادمة (`016` → `020`) **إضافية للأمام فقط (Forward-Only Additive)**؛ لا تعديل أبداً لبصمات `000`–`015` في سجل `COMMENT ON SCHEMA crm`.
- القيم الافتراضية للحقول المضافة ثابتة وآمنة (`NULL` أو `DEFAULT`) لمنع إعادة كتابة الجداول الكبيرة.
- تقسيم الحزم:
  - `016_memory_pipeline_vector_outbox.sql` + `017_memory_graph_metrics_skills.sql` ← **Spec 004**
  - `018_wa_engine_real_parity.sql` ← **Spec 005**
  - `019_crm_vocero_parity.sql` + `020_crm_calendar_automation_ads.sql` ← **Spec 006**

### الفصلان 7 و9 — المعاملات والتزامن والتسييج (Transactions, Skew & Fencing)
- **طوابير العمل الذرية:** `SELECT ... FOR UPDATE SKIP LOCKED` مع عمود `lease_epoch BIGINT` أحادي التزايد لمنع عامل بطيء (paused worker) من الكتابة فوق نتيجة عامل أحدث.
- **منع التكرار (Idempotency):**
  - Inbound: `UNIQUE (organization_id, channel, external_message_id)`.
  - Outbound: `wa_engine.wa_send_idempotency_keys` مع `UNIQUE (organization_id, idempotency_key)` وحفظ `request_fingerprint` لرفض إعادة استخدام المفتاح بجسم مختلف (`409 IDEMPOTENCY_CONFLICT`).
- **منع Write Skew في الحجوزات وSoft Holds:** تحقق داخل معاملة ذرية مع قفل الصف المرجعي (`SELECT ... FOR UPDATE`) أو قيد `EXCLUDE USING gist` عند تفعيل `btree_gist`.

### الفصلان 11 و12 — البيانات المشتقة وعدم الكتابة المزدوجة (Derived Data & Zero Dual Writes)
- **مبدأ صارم:** **`memory.document_chunks` في PostgreSQL هو مصدر الحقيقة الوحيد (System of Record).**
- **فهرس المتجهات المشتق:** يُعزل `@lancedb/lancedb` (أو `pgvector` مستقبلاً إن استُخدمت صورة مخصصة) خلف `MemoryVectorPort` كـ **Derived Index قابل لإعادة البناء الكامل** عبر `memory.vector_index_outbox` (`chunk_id`, `chunk_hash`, `embedding_version`, `op`).
- **إلغاء Dual Writes:** لا تكتب أي حالة استخدام في PostgreSQL ثم في LanceDB مباشرةً في نفس الطلب HTTP؛ بدلاً من ذلك تُكتب الوثيقة والحدث في **معاملة PostgreSQL واحدة**، ثم يحدّث المستهلك الخلفي فهرس المتجهات بشكل Idempotent.
- **مقاييس الرسم والنتائج:** `memory.dataset_graph_metrics` و`wa_engine.wa_message_stats` هي إسقاطات مشتقة قابلة لإعادة الحساب بالكامل من الجداول المصدرية.
