# Clean Architecture Ports & API Contracts — Spec 003

**المرجع الأساسي:** `clean-architecture` (Dependency Rule, ISP, DIP, Plain DTOs)  
**الطبقة:** `src/application/ports/` (JSDoc Pure Contracts) → `src/infrastructure/http/routes/` (Hono ESM)  

> جميع المنافذ أدناه تستخدم كائنات DTO نصية/رقمية نقية (`plain JS objects`) وخالية من أي اعتماد على Hono أو `postgres.js` أو `@whiskeysockets/baileys` أو `@lancedb/lancedb` أو أي SDK خارجي.

---

## 1. منافذ التطبيق المخططة (`src/application/ports/`)

| المنفذ (Port File) | Spec | الواجهة الرئيسية (Methods) | المحوّل في البنية التحتية |
|---|---|---|---|
| `memory-repository.port.js` | 004 | `listDatasets`, `createDataset`, `deleteDataset`, `ingestDocumentTx`, `listDocuments`, `listChunks`, `listSessions`, `getSessionDetail`, `getSessionStats`, `listSkills`, `saveSkill`, `listPipelineRuns`, `createMemoryApiKey`, `revokeMemoryApiKey` | `src/infrastructure/db/repositories/memory.js` |
| `memory-vector.port.js` | 004 | `upsertVectors(batch)`, `deleteByDocument(orgId, docId)`, `searchSimilar(orgId, datasetId, queryVector, topK)`, `rebuildFromChunks(stream)` | `src/infrastructure/memory/vector-lancedb.js` (افتراضي محلي) أو `vector-pgvector.js` (اختياري) |
| `graph-query.port.js` | 004 | `getBrainsSummary(orgId)`, `getDatasetGraph(orgId, datasetId, maxNodes)`, `getGovernanceGraph(orgId)`, `traceShortestPath(orgId, datasetId, fromId, toId, maxHops)`, `getImpactNeighborhood(orgId, nodeId, maxHops)` | `src/infrastructure/memory/postgres-graph.js` (`WITH RECURSIVE ... CYCLE`) |
| `whatsapp-engine.port.js` | 005 | *(توسيع المنفذ القائم)* `startSession`, `requestPairingCode`, `restoreSession`, `disconnectSession`, `sendMessage`, `checkNumber`, `listLidMappings`, `applyPacingAndTyping`, `getHealthSnapshot` | `src/infrastructure/channels/baileys-engine.js` (ربط فعلي بـ `@whiskeysockets/baileys` خلف dynamic import) |
| `channel.port.js` | 005 | *(توسيع المنفذ القائم)* `validateInbound`, `normalizeInbound`, `sendOutbound`, `getCapabilities` (للـ 24h CSW والقوالب والوسائط) | `meta-whatsapp.js`, `instagram.js`, `messenger.js`, `tiktok.js` |
| `idempotency.port.js` | 005 | `claimKey(orgId, key, fingerprint, ttlSec)`, `commitResponse(orgId, key, status, body)`, `releaseFailedKey(orgId, key)` | `src/infrastructure/db/repositories/idempotency.js` |
| `automation.port.js` | 006 | `listRules`, `upsertRule`, `toggleRule`, `listScheduledFollowups`, `cancelFollowup`, `evaluateDeterministicGuard` | `src/infrastructure/db/repositories/automations.js` |
| `lab-eval.port.js` | 006 | `listTestCases`, `runSandboxEvaluation(orgId, profileId, scenarios)`, `listRuns`, `getRunDetail` | `src/infrastructure/db/repositories/lab.js` |
| `calendar.port.js` | 006 | `getSettings`, `updateSettings`, `computeAvailableSlots`, `reserveSlotTx`, `listBookings` | `src/infrastructure/db/repositories/bookings.js` |
| `attribution.port.js` | 006 | `recordAttribution`, `recordConversionEvent`, `getResultsBreakdown(orgId, range)` | `src/infrastructure/db/repositories/results.js` |

---

## 2. عقود مسارات HTTP وSSE المخططة

### ثوابت الأمان والاستجابات المشتركة
- **المصادقة:** كوكي `ms_crm_session` (`HttpOnly`, `SameSite=Lax`) لمسارات الواجهة؛ أو هيدر `X-API-Key` للمسارات المخصّصة للخادم فقط (مفصولة عن جلسة المتصفح).
- **حارس CSRF/Origin:** يُطبق على كل `POST`/`PUT`/`PATCH`/`DELETE` محمية بالكوكي.
- **عزل المستأجرين:** يُشتق `organizationId` **حصرياً** من الجلسة أو مفتاح API الموثّق؛ يُرفض تمريره من جسم الطلب أو `query`.
- **منع التكرار:** كل مسارات الإرسال (`POST .../send`, `POST .../batches`) تقبل `Idempotency-Key` (بطول 8–128 محرفاً) وترجع الهيدر `Idempotent-Replayed: true` عند الإعادة أو `409 IDEMPOTENCY_CONFLICT` عند تغيّر الـ payload.
- **صيغة الأخطاء الموحّدة:** `{ error: { code: string, message: string, requestId: string } }`.

### أ. Spec 004 — الذاكرة ورسم المعرفة (`/api/memory/*`)
| Method | Path | الصلاحية | الوصف / عقد البيانات |
|---|---|---|---|
| `GET` | `/api/memory/overview` | `STAFF`/`OWNER` | KPIs حية من PG (`datasets`, `documents`, `chunks`, `nodes`, `edges`, `tokens`, `estimatedSavings`, `recentRuns`). |
| `GET` | `/api/memory/datasets` | `STAFF`/`OWNER` | قائمة المجموعات مع `numNodes`, `numEdges`, `processingStatus`, `docCount`. |
| `POST` | `/api/memory/datasets` | `OWNER` | إنشاء مجموعة `{ name, description }`. |
| `DELETE` | `/api/memory/datasets/:id` | `OWNER` | حذف منطقي/آمن وإدراج مهام تنظيف في `vector_index_outbox`. |
| `GET` | `/api/memory/datasets/:id/documents` | `STAFF`/`OWNER` | Keyset pagination `{ items, nextCursor }`. |
| `POST` | `/api/memory/datasets/:id/documents` | `OWNER` | إدراج نص/مستند مع تجزئة `chunk_hash` وجدولة `vector_index_outbox` في نفس المعاملة. |
| `GET` | `/api/memory/graph/summary` | `STAFF`/`OWNER` | ملخص الأدمغة (`dataset_graph_metrics`) دون تحميل العقد. |
| `GET` | `/api/memory/graph` | `STAFF`/`OWNER` | `?datasetId=&maxNodes=1000&mode=business\|players\|connections\|records` → `{ nodes, links, colorMaps }`. |
| `GET` | `/api/memory/graph/governance` | `STAFF`/`OWNER` | إسقاط `organization` / `members` / `roles` / `datasets`. |
| `GET` | `/api/memory/graph/path` | `STAFF`/`OWNER` | `?datasetId=&fromId=&toId=&maxHops=4` (عبر `WITH RECURSIVE ... CYCLE`). |
| `GET` | `/api/memory/graph/impact/:nodeId` | `STAFF`/`OWNER` | استرجاع الجوار المتأثر بحد أقصى `maxHops=3`. |
| `POST` | `/api/memory/search` | `STAFF`/`OWNER` | بحث هجين (PG `tsvector` + متجهات `MemoryVectorPort` عند توفرها + Graph expansion). |
| `GET` | `/api/memory/sessions` | `STAFF`/`OWNER` | `?range=24h\|7d\|30d\|all&cursor=` → الجلسات وتوكنات الإدخال/الإخراج والتكلفة. |
| `GET` | `/api/memory/sessions/stats` | `STAFF`/`OWNER` | إحصاءات مجمّعة من PostgreSQL. |
| `GET` | `/api/memory/sessions/:id` | `STAFF`/`OWNER` | تفاصيل الجولة + `traces`. |
| `GET` / `POST` | `/api/memory/skills` | `STAFF`/`OWNER` (write: `OWNER`) | إدارة playbooks الإجرائية ونطاقها ووسومها. |
| `PATCH` / `DELETE` | `/api/memory/skills/:id` | `OWNER` | تحديث/تعطيل مهارة. |
| `GET` / `POST` / `DELETE` | `/api/memory/api-keys` | `OWNER` | إنشاء/إلغاء مفتاح ذاكرة (يعرض الخام مرة واحدة فقط). |

### ب. Spec 005 — بوابة الواتساب والقنوات الحقيقية (`/api/wa/*`)
| Method | Path | الصلاحية | التطوير المطلوب على Spec 002 |
|---|---|---|---|
| `GET` | `/api/wa/dashboard/stats` | `STAFF`/`OWNER` | إضافة سلاسل زمنية `range=24h\|7d\|30d` (inbound/outbound/failed/latency). |
| `POST` | `/api/wa/sessions/:id/connect` | `OWNER` | تشغيل socket `@whiskeysockets/baileys` فعلي مع استعادة `wa_auth_state` المشفر و`proxy_envelope` (شرط `risk_acknowledged=true`). |
| `POST` | `/api/wa/sessions/:id/pair` | `OWNER` | توليد رمز QR أو Pairing Code حقيقي من المحرك (إزالة `mock_qr_string` / `1234-5678`). |
| `GET` | `/api/wa/sessions/:id/lids` | `OWNER` | استعراض ربط `wa_engine.wa_lid_mappings`. |
| `PATCH` | `/api/wa/sessions/:id/policy` | `OWNER` | تعديل `send_pacing`, `simulate_typing`, `quiet_hours`, `proxy_type/url`. |
| `POST` | `/api/wa/messages/send` | `OWNER`/`STAFF` + `Idempotency-Key` | ربط الإرسال الحقيقي بـ Baileys وMeta Graph API (إزالة `wamid.out_*` الوهمي). |
| `POST` | `/api/wa/messages/batch` | `OWNER` + `Idempotency-Key` | دفعات اختبار مضبوطة المعدل (`wa_message_batches`). |
| `POST` | `/api/wa/number-check` | `STAFF`/`OWNER` | فحص فعلي للرقم عبر `onWhatsApp` (عند دعم المزود). |
| `POST` | `/api/wa/webhooks/:id/test` | `OWNER` | إرسال اختباري فعلي مع SSRF guard وتوقيع `HMAC-SHA256` وتسجيل في `wa_webhook_outbox`. |
| `GET` | `/api/wa/audit-logs` | `OWNER` | Keyset cursor pagination + فلترة حسب الجلسة ونوع الحدث. |
| `GET` | `/api/wa/infrastructure` | `OWNER` | حالة صحية منقحة: PG `180006`, RSS, عدد الجلسات النشطة، عمق `dispatch_outbox` و`webhook_outbox`. |

### ج. Spec 006 — تكافؤ `vocero-crm v2.18.0`
- **`/api/inbox/*`:** إضافة `?filter=all|unread|waiting`, `POST /conversations/:id/pin`, `POST /conversations/:id/notes`, `POST /messages/:id/reactions`, `PATCH /conversations/:id/ai-toggle`, `PATCH /contacts/:id/notes`.
- **`/api/pipeline/*`:** إضافة إدارة المراحل (`POST/PATCH/DELETE /stages`), وتحديث مبلغ الصفقة وسبب الخسارة (`PATCH /leads/:id`).
- **`/api/contacts/*`:** إضافة CRUD كامل، أرشفة، `POST /contacts/import` (CSV)، `GET /contacts/export` (CSV)، `PATCH /contacts/:id/followup-opt-out`.
- **`/api/bookings/*` + `/api/settings/calendar`:** تفعيل كامل لإعدادات التقويم وحجز الفترات الذري (بلا بوابة 404).
- **`/api/agent/*`:** قراءة/تحديث `agent_profile` (الدور، القدرات الـ 4، القطاع، السلوك، `resume_hours`)، CRUD لـ `kb_entries` (Q&A + نص حر).
- **`/api/lab/*`:** قائمة حالات الاختبار، تشغيل تقييم Sandbox داخلي (لا يرسل رسائل خارجية)، استعراض تاريخ الجولات وRubric.
- **`/api/results`:** تجميع الأقسام الـ 4 (المبيعات، المصدر والإعلانات، أداء الوكيل، وتنبيهات الصحة).
- **`/api/settings/*`:** تفضيلات العلامة والمظهر، القوالب، الردود السريعة، الفريق، القنوات (`whatsapp`, `instagram`, `messenger`, `tiktok`)، الإعلانات (`CAPI`)، ومفاتيح API.

### د. أحداث SSE الموحّدة (`GET /api/events`)
يُضاف على البروتوكول القائم (`ready`, `keepalive` كل 15 ثانية):
- `memory.dataset_updated`, `memory.graph_grew`, `memory.pipeline_run`
- `wa.session_state`, `wa.qr_updated`, `wa.delivery_status`
- `inbox.message_created`, `inbox.note_added`, `inbox.reaction_updated`, `inbox.ai_toggled`
- `lab.run_completed`
*(إلزام تحديث حالة شارة SSE في الشريط العلوي من `جاري التحميل...` إلى `متصل مباشر` عند حدث `ready`، و`إعادة الاتصال...` عند `onerror`.)*
