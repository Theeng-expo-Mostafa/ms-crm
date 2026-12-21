# Tasks: Foundation, Database & App Shell

**Input** [Approved spec](spec.md), [plan](plan.md), [REA research](research.md#rea-evidence-for-vocero),
[data model](data-model.md), [HTTP contract](contracts/api.md), [UI contract](contracts/ui.md) and [Quickstart](quickstart.md).

Paths are relative to the project. [P] marks work in different files whose earlier prerequisites are
already met. Complete each task by recording its verify result. For constrained schema fields,
citations below use schema.table.column and point to the canonical model.

| Accepted prerequisite | Evidence |
| --- | --- |
| FR-001, FR-002 complete | Owner confirmed the verified copies and completed cleanup. Current disk inventory confirmed the three reference roots, the excluded directory scan, and absence of apps/. Keep this as baseline. T007 records it in the project map. |

**Execution boundary** Use the project-local reference copies only. Run REA read-only against exact
source selections before building a reference-derived unit. Require isolated testing, separate
Jev/native approval for protected actions, and one authorized writer for any staging operation.
The deployment tasks prepare files and an isolated staging gate. Live provisioning and outbound
agent/WhatsApp/GraphRAG behavior are outside this feature.

## Phase 1: Setup
- [x] T001 Create `package.json` and `package-lock.json` for Node 22 ESM, Hono, postgres.js and GSAP. Verify npm ci produces reproducible install and defines start, check, db:migrate, seed:test, test:unit, test:db, test:http and verify:ddia. (FR-003)
- [x] T002 Configure `jsconfig.json` for checkJs/noEmit, project source and tests, excluding legacy references and generated files. Verify npm run check uses this exact config. (FR-003)

## Phase 2: Foundational
- [x] T003 [P] Implement `src/infrastructure/config.js` to validate origin, external key configuration and the selected DB URLs without printing values. Verify invalid input fails closed and controlled loopback test profile is explicit. (FR-007, FR-009, SC-006)
- [x] T004 [P] Define JSDoc contracts in `src/application/ports/auth.port.js`, `src/application/ports/crm.port.js`, `src/application/ports/events.port.js` and `src/application/ports/secrets.port.js`. Verify use cases can consume authorized context and transaction results without importing infrastructure. (FR-003, FR-006, FR-007, FR-008, FR-009)
- [x] T005 Implement `src/infrastructure/db/client.js` with postgres.js, explicit database/role configuration and bounded pool lifetime. Verify shutdown closes the pool and runtime specifies ms_crm_db. (FR-004)
- [x] T006 Record setup and foundation checkpoint in `PROJECT_MAP.md` and refresh `graphify-out/graph.html`, `graphify-out/graph.json` and `graphify-out/GRAPH_REPORT.md` against actual src. Verify scoped graph query and evidence for both stages. (FR-013)

## Phase 3: User Story 1 — Accepted reference baseline (P1)

**Independent test** Reconcile the owner record with bounded read-only inventory. The three target directories and absent apps/ are the expected state.
- [x] T007 [US1] Record the completed reference baseline in `PROJECT_MAP.md` using `_references/vocero-crm/`, `_references/openwa/` and `_references/cognee/`. Verify the three paths, excluded directory names and absent `apps/` without repeating cleanup or touching protected sources. (FR-001, FR-002, FR-013, SC-001)

## Phase 4: User Story 2 — Consistent relational baseline (P1)

**Independent test** Run the isolated migration and DDIA suites with no HTTP app. Verify table counts, SQL plans, replay, concurrency and rollback.
- [x] T008 [US2] Review the scoped REA schema and inbox evidence in `specs/001-foundation-db-shell/research.md` against `_references/vocero-crm/src/lib/db/schema.ts` before designing migration code. Verify field mappings and record changed source/evidence in `PROJECT_MAP.md`. (FR-004, FR-005, FR-006, FR-013)
- [x] T009 [P] [US2] Define acceptance in `tests/integration/migrations.test.js` for 37 tables, named indexes, privilege boundaries, two runners, no-op rerun and failure rollback on a disposable cluster. Verify the initially missing behavior fails and is covered on the final run. (FR-004, FR-005, SC-002)
- [x] T010 [P] [US2] Define concurrent and isolation cases in `tests/integration/ddia.test.js`. Verify the initial failing cases cover duplicate message, ACK regression, dual resource hold contention, replay expiry, append-only history, transactional outbox and stale claim fencing. (FR-006, SC-003)
- [x] T011 [US2] Create `src/infrastructure/db/migrations/000_schemas.sql` for crm, wa_engine and memory with their ledger initialization and application-role usage boundaries. Verify the three named schemas and no app-facing DDL grants. (FR-004, SC-002)
- [x] T012 [US2] Implement `src/infrastructure/db/migrate.js` and CLI `scripts/migrate.js`. Verify exact version/database checks, a single advisory-lock connection, checksum prefix validation and rollback of DDL together with the ledger. (FR-004, SC-002)
- [x] T013 [US2] Write `src/infrastructure/db/migrations/001_identity.sql` for `crm.organizations`, `crm.users`, `crm.members`, `crm.sessions`. Verify unique member and session digest, composite membership FK and valid expiry. (FR-004, FR-005, SC-002)
  - Implement [data-model.md](data-model.md) fields `crm.organizations.id`, `crm.organizations.slug`, `crm.organizations.name`, `crm.organizations.created_at`.
  - Implement [data-model.md](data-model.md) fields `crm.users.id`, `crm.users.email`, `crm.users.password_verifier`, `crm.users.display_name`, `crm.users.created_at`.
  - Implement [data-model.md](data-model.md) fields `crm.members.id`, `crm.members.organization_id`, `crm.members.user_id`, `crm.members.role`, `crm.members.active`, `crm.members.created_at`.
  - Implement [data-model.md](data-model.md) fields `crm.sessions.id`, `crm.sessions.organization_id`, `crm.sessions.user_id`, `crm.sessions.token_digest`, `crm.sessions.created_at`, `crm.sessions.expires_at`, `crm.sessions.revoked_at`.
- [x] T014 [US2] Write `src/infrastructure/db/migrations/002_inbox.sql` for `crm.contacts`, `crm.conversations`, `crm.messages`, `crm.media_assets`. Verify tenant and channel consistency, partial message dedupe, covering and Inbox indexes. (FR-004, FR-005, SC-002)
  - Implement [data-model.md](data-model.md) fields `crm.contacts.id`, `crm.contacts.organization_id`, `crm.contacts.display_name`, `crm.contacts.phone`, `crm.contacts.email`, `crm.contacts.created_at`.
  - Implement [data-model.md](data-model.md) fields `crm.conversations.id`, `crm.conversations.organization_id`, `crm.conversations.contact_id`, `crm.conversations.channel`, `crm.conversations.status`, `crm.conversations.last_message_at`, `crm.conversations.created_at`.
  - Implement [data-model.md](data-model.md) fields `crm.messages.id`, `crm.messages.organization_id`, `crm.messages.conversation_id`, `crm.messages.channel`, `crm.messages.external_message_id`, `crm.messages.direction`, `crm.messages.body`, `crm.messages.status`, `crm.messages.created_at`.
  - Implement [data-model.md](data-model.md) fields `crm.media_assets.id`, `crm.media_assets.organization_id`, `crm.media_assets.message_id`, `crm.media_assets.media_type`, `crm.media_assets.storage_key`, `crm.media_assets.size_bytes`, `crm.media_assets.created_at`.
- [x] T015 [US2] Write `src/infrastructure/db/migrations/003_sales.sql` for `crm.pipeline_stages`, `crm.leads`, `crm.lead_stage_events`, `crm.bookings`. Verify date interval, unique stage positions, stage history append-only and tenant-qualified actor. (FR-004, FR-005, SC-002)
  - Implement [data-model.md](data-model.md) fields `crm.pipeline_stages.id`, `crm.pipeline_stages.organization_id`, `crm.pipeline_stages.name`, `crm.pipeline_stages.position`, `crm.pipeline_stages.created_at`.
  - Implement [data-model.md](data-model.md) fields `crm.leads.id`, `crm.leads.organization_id`, `crm.leads.contact_id`, `crm.leads.stage_id`, `crm.leads.title`, `crm.leads.created_at`.
  - Implement [data-model.md](data-model.md) fields `crm.lead_stage_events.id`, `crm.lead_stage_events.organization_id`, `crm.lead_stage_events.lead_id`, `crm.lead_stage_events.from_stage_id`, `crm.lead_stage_events.to_stage_id`, `crm.lead_stage_events.actor_user_id`, `crm.lead_stage_events.created_at`.
  - Implement [data-model.md](data-model.md) fields `crm.bookings.id`, `crm.bookings.organization_id`, `crm.bookings.contact_id`, `crm.bookings.title`, `crm.bookings.starts_at`, `crm.bookings.ends_at`, `crm.bookings.status`, `crm.bookings.created_at`.
- [x] T016 [US2] Write `src/infrastructure/db/migrations/004_configuration.sql` for `crm.agent_profiles`, `crm.ai_credentials`, `crm.channel_credentials`, `crm.guardrail_rules`. Verify credential envelope columns and unique provider/channel per tenant. (FR-004, FR-005, SC-002)
  - Implement [data-model.md](data-model.md) fields `crm.agent_profiles.id`, `crm.agent_profiles.organization_id`, `crm.agent_profiles.name`, `crm.agent_profiles.settings`, `crm.agent_profiles.created_at`.
  - Implement [data-model.md](data-model.md) fields `crm.ai_credentials.id`, `crm.ai_credentials.organization_id`, `crm.ai_credentials.provider`, `crm.ai_credentials.secret_envelope`, `crm.ai_credentials.created_at`.
  - Implement [data-model.md](data-model.md) fields `crm.channel_credentials.id`, `crm.channel_credentials.organization_id`, `crm.channel_credentials.channel`, `crm.channel_credentials.secret_envelope`, `crm.channel_credentials.created_at`.
  - Implement [data-model.md](data-model.md) fields `crm.guardrail_rules.id`, `crm.guardrail_rules.organization_id`, `crm.guardrail_rules.rule_type`, `crm.guardrail_rules.rule_value`, `crm.guardrail_rules.enabled`, `crm.guardrail_rules.created_at`.
- [x] T017 [US2] Write `src/infrastructure/db/migrations/005_inventory.sql` for `crm.catalog_items`, `crm.soft_holds`. Verify one hold target, unique handles on both active resource types and catalog filters. (FR-004, FR-005, SC-002)
  - Implement [data-model.md](data-model.md) fields `crm.catalog_items.id`, `crm.catalog_items.organization_id`, `crm.catalog_items.name`, `crm.catalog_items.category`, `crm.catalog_items.price`, `crm.catalog_items.currency`, `crm.catalog_items.properties`, `crm.catalog_items.status`, `crm.catalog_items.created_at`.
  - Implement [data-model.md](data-model.md) fields `crm.soft_holds.id`, `crm.soft_holds.organization_id`, `crm.soft_holds.catalog_item_id`, `crm.soft_holds.booking_id`, `crm.soft_holds.request_key`, `crm.soft_holds.status`, `crm.soft_holds.created_at`, `crm.soft_holds.expires_at`.
- [x] T018 [US2] Write `src/infrastructure/db/migrations/006_queues.sql` for `crm.inbound_buffer`, `crm.dispatch_outbox`. Verify claim/lease pairs, pending and expired-lease indexes, unique outbox key and message consistency. (FR-004, FR-005, SC-002)
  - Implement [data-model.md](data-model.md) fields `crm.inbound_buffer.id`, `crm.inbound_buffer.organization_id`, `crm.inbound_buffer.conversation_id`, `crm.inbound_buffer.message_id`, `crm.inbound_buffer.state`, `crm.inbound_buffer.received_at`, `crm.inbound_buffer.available_at`, `crm.inbound_buffer.claim_token`, `crm.inbound_buffer.claimed_until`.
  - Implement [data-model.md](data-model.md) fields `crm.dispatch_outbox.id`, `crm.dispatch_outbox.organization_id`, `crm.dispatch_outbox.event_key`, `crm.dispatch_outbox.event_type`, `crm.dispatch_outbox.payload`, `crm.dispatch_outbox.state`, `crm.dispatch_outbox.attempts`, `crm.dispatch_outbox.available_at`, `crm.dispatch_outbox.lease_token`, `crm.dispatch_outbox.leased_until`, `crm.dispatch_outbox.created_at`.
- [x] T019 [US2] Write `src/infrastructure/db/migrations/007_wa_sessions.sql` for `wa_engine.wa_sessions`, `wa_engine.wa_auth_state`, `wa_engine.wa_api_keys`. Verify session ownership, digest and chat scope, unique auth state. (FR-004, FR-005, SC-002)
  - Implement [data-model.md](data-model.md) fields `wa_engine.wa_sessions.id`, `wa_engine.wa_sessions.organization_id`, `wa_engine.wa_sessions.label`, `wa_engine.wa_sessions.phone`, `wa_engine.wa_sessions.status`, `wa_engine.wa_sessions.proxy_envelope`, `wa_engine.wa_sessions.simulate_typing`, `wa_engine.wa_sessions.send_pacing`, `wa_engine.wa_sessions.created_at`.
  - Implement [data-model.md](data-model.md) fields `wa_engine.wa_auth_state.id`, `wa_engine.wa_auth_state.organization_id`, `wa_engine.wa_auth_state.session_id`, `wa_engine.wa_auth_state.state_key`, `wa_engine.wa_auth_state.secret_envelope`, `wa_engine.wa_auth_state.updated_at`.
  - Implement [data-model.md](data-model.md) fields `wa_engine.wa_api_keys.id`, `wa_engine.wa_api_keys.organization_id`, `wa_engine.wa_api_keys.session_id`, `wa_engine.wa_api_keys.chat_ref`, `wa_engine.wa_api_keys.scope`, `wa_engine.wa_api_keys.key_digest`, `wa_engine.wa_api_keys.revoked_at`, `wa_engine.wa_api_keys.created_at`.
- [x] T020 [US2] Write `src/infrastructure/db/migrations/008_wa_webhooks.sql` for `wa_engine.wa_webhooks`, `wa_engine.wa_webhook_deliveries`. Verify per-webhook attempt uniqueness and validated nullable status. (FR-004, FR-005, SC-002)
  - Implement [data-model.md](data-model.md) fields `wa_engine.wa_webhooks.id`, `wa_engine.wa_webhooks.organization_id`, `wa_engine.wa_webhooks.session_id`, `wa_engine.wa_webhooks.target_url`, `wa_engine.wa_webhooks.signing_secret`, `wa_engine.wa_webhooks.active`, `wa_engine.wa_webhooks.created_at`.
  - Implement [data-model.md](data-model.md) fields `wa_engine.wa_webhook_deliveries.id`, `wa_engine.wa_webhook_deliveries.organization_id`, `wa_engine.wa_webhook_deliveries.webhook_id`, `wa_engine.wa_webhook_deliveries.external_event_id`, `wa_engine.wa_webhook_deliveries.state`, `wa_engine.wa_webhook_deliveries.attempt`, `wa_engine.wa_webhook_deliveries.http_status`, `wa_engine.wa_webhook_deliveries.attempted_at`.
- [x] T021 [US2] Write `src/infrastructure/db/migrations/009_wa_admin.sql` for `wa_engine.wa_templates`, `wa_engine.wa_automation_rules`, `wa_engine.wa_audit_logs`, `wa_engine.wa_message_stats`. Verify ar/en template uniqueness, session-level stats and audit schema. (FR-004, FR-005, SC-002)
  - Implement [data-model.md](data-model.md) fields `wa_engine.wa_templates.id`, `wa_engine.wa_templates.organization_id`, `wa_engine.wa_templates.name`, `wa_engine.wa_templates.locale`, `wa_engine.wa_templates.body`, `wa_engine.wa_templates.created_at`.
  - Implement [data-model.md](data-model.md) fields `wa_engine.wa_automation_rules.id`, `wa_engine.wa_automation_rules.organization_id`, `wa_engine.wa_automation_rules.session_id`, `wa_engine.wa_automation_rules.name`, `wa_engine.wa_automation_rules.definition`, `wa_engine.wa_automation_rules.enabled`, `wa_engine.wa_automation_rules.created_at`.
  - Implement [data-model.md](data-model.md) fields `wa_engine.wa_audit_logs.id`, `wa_engine.wa_audit_logs.organization_id`, `wa_engine.wa_audit_logs.session_id`, `wa_engine.wa_audit_logs.event_type`, `wa_engine.wa_audit_logs.details`, `wa_engine.wa_audit_logs.occurred_at`.
  - Implement [data-model.md](data-model.md) fields `wa_engine.wa_message_stats.id`, `wa_engine.wa_message_stats.organization_id`, `wa_engine.wa_message_stats.session_id`, `wa_engine.wa_message_stats.bucket_start`, `wa_engine.wa_message_stats.direction`, `wa_engine.wa_message_stats.message_type`, `wa_engine.wa_message_stats.total`.
- [x] T022 [US2] Write `src/infrastructure/db/migrations/010_memory_documents.sql` for `memory.datasets`, `memory.documents`, `memory.document_chunks`, `memory.session_turns`. Verify same-tenant document and chunk ordering plus conversation turn ordering. (FR-004, FR-005, SC-002)
  - Implement [data-model.md](data-model.md) fields `memory.datasets.id`, `memory.datasets.organization_id`, `memory.datasets.name`, `memory.datasets.created_at`.
  - Implement [data-model.md](data-model.md) fields `memory.documents.id`, `memory.documents.organization_id`, `memory.documents.dataset_id`, `memory.documents.title`, `memory.documents.source_ref`, `memory.documents.created_at`.
  - Implement [data-model.md](data-model.md) fields `memory.document_chunks.id`, `memory.document_chunks.organization_id`, `memory.document_chunks.dataset_id`, `memory.document_chunks.document_id`, `memory.document_chunks.ordinal`, `memory.document_chunks.body`, `memory.document_chunks.created_at`.
  - Implement [data-model.md](data-model.md) fields `memory.session_turns.id`, `memory.session_turns.organization_id`, `memory.session_turns.conversation_id`, `memory.session_turns.ordinal`, `memory.session_turns.role`, `memory.session_turns.body`, `memory.session_turns.memory_state`, `memory.session_turns.cost`, `memory.session_turns.created_at`.
- [x] T023 [US2] Write `src/infrastructure/db/migrations/011_memory_graph.sql` for `memory.graph_nodes`, `memory.graph_edges`, `memory.skills`, `memory.memory_api_keys`. Verify same-dataset links and source chunk FKs, weighted edges and no duplicate typed relation. (FR-004, FR-005, SC-002)
  - Implement [data-model.md](data-model.md) fields `memory.graph_nodes.id`, `memory.graph_nodes.organization_id`, `memory.graph_nodes.dataset_id`, `memory.graph_nodes.source_chunk_id`, `memory.graph_nodes.entity_type`, `memory.graph_nodes.label`, `memory.graph_nodes.community_id`, `memory.graph_nodes.created_at`.
  - Implement [data-model.md](data-model.md) fields `memory.graph_edges.id`, `memory.graph_edges.organization_id`, `memory.graph_edges.dataset_id`, `memory.graph_edges.from_node_id`, `memory.graph_edges.to_node_id`, `memory.graph_edges.relation_type`, `memory.graph_edges.weight`, `memory.graph_edges.explanation`, `memory.graph_edges.created_at`.
  - Implement [data-model.md](data-model.md) fields `memory.skills.id`, `memory.skills.organization_id`, `memory.skills.dataset_id`, `memory.skills.name`, `memory.skills.body`, `memory.skills.updated_at`.
  - Implement [data-model.md](data-model.md) fields `memory.memory_api_keys.id`, `memory.memory_api_keys.organization_id`, `memory.memory_api_keys.dataset_id`, `memory.memory_api_keys.key_digest`, `memory.memory_api_keys.revoked_at`, `memory.memory_api_keys.created_at`.
- [x] T024 [P] [US2] Define pure transition rules in `src/domain/crm/message-status.js`, `src/domain/crm/pipeline.js` and `src/domain/crm/holds.js` with `tests/unit/domain.test.js`. Verify late ACK ordering, no-op distinction and hold precedence. (FR-006, SC-003)
- [x] T025 [P] [US2] Implement scoped reads and atomic insert, acknowledgement and recency writes in `src/infrastructure/db/repositories/inbox.js`. Verify only a successful insert updates recency or enqueues buffer work and 10 replays collapse within tenant/channel. (FR-006, FR-011, SC-003)
- [x] T026 [P] [US2] Implement stage and lead reads and transactionally lock/change lead, append history and insert outbox in `src/infrastructure/db/repositories/pipeline.js`. Verify no-op and rollback leave no extra event. (FR-006, FR-011, SC-003)
- [x] T027 [P] [US2] Implement database-clock hold acquisition/expiry and replay in `src/infrastructure/db/repositories/holds.js`. Verify 10 competing requests yield a single active hold for each resource type and replay retains original expiry. (FR-006, SC-003)
- [x] T028 [P] [US2] Implement SKIP LOCKED claim, complete, release and reclaim primitives in `src/infrastructure/db/repositories/queues.js`. Verify conversation-level serialization, lease expiry fencing and unconfirmed outbox state, with no active worker. (FR-006, SC-003)
- [x] T029 [US2] Implement `scripts/verify-ddia.js` for documented EXPLAIN (ANALYZE, BUFFERS) on disposable fixtures. Verify named indexes, actual heap fetches, timings and scoped ACK plan. Record the <0.5 ms covering-read target against measured data. (FR-005, SC-003)
- [x] T030 [US2] Run migration, domain and DDIA checks and record exit statuses, table inventory and graph refresh in `PROJECT_MAP.md` and `graphify-out/graph.html`, `graphify-out/graph.json`, `graphify-out/GRAPH_REPORT.md`. Verify source-only graph and SQL acceptance. (FR-013, SC-002, SC-003)

## Phase 5: User Story 3 — Authenticated CRM shell and live updates (P1)

**Independent test** Seed two organizations in the isolated cluster and verify the HTTP/UI contracts without external channels. User Story 2 provides the shared database prerequisite.
- [x] T031 [US3] Review REA evidence in `specs/001-foundation-db-shell/research.md` for `_references/vocero-crm/src/lib/auth/session.ts`, `_references/vocero-crm/src/app/api/events/route.ts` and the mapped CRM route files. Verify observed and new API contracts remain distinguished before writing adapters. (FR-007, FR-008, FR-011, FR-013)
- [x] T032 [US3] Review REA evidence in `specs/001-foundation-db-shell/research.md` for `_references/vocero-crm/src/lib/i18n/ar/nav.ts`, `_references/vocero-crm/src/lib/i18n/en/nav.ts` and the five mapped page/dictionary pairs before building shell views. Verify selected keys and documented layer differences. (FR-010, FR-011, FR-012, FR-013)
- [x] T033 [P] [US3] Define security contract cases in `tests/integration/auth.test.js` and tamper/mismatched AAD tests in `tests/unit/crypto.test.js`. Verify negatives fail before implementation and pass for logout, revoked user, secret corruption, cross-tenant substitution and cookie flags. (FR-007, FR-009, SC-006)
- [x] T034 [P] [US3] Define response, origin and tenant tests in `tests/integration/http.test.js`. Verify missing behavior is initially red and all 14 routes later conform to their response contract, range errors and cursor validation. (FR-007, FR-010, FR-011, SC-004, SC-006)
- [x] T035 [P] [US3] Define a real-stream integration case in `tests/integration/events.test.js`. Verify readiness, post-commit only, reconnect/refetch, membership revocation, two-tenant isolation and latency using in-process ingestion. (FR-008, SC-005, SC-006)
- [x] T036 [P] [US3] Define matching-key and unsupported-locale cases in `tests/unit/locales.test.js`. Verify expected ar/RTL defaults and stable locale lookup in both languages. (FR-010, FR-012, SC-004)
- [x] T037 [P] [US3] Implement context-bound AES-256-GCM in `src/infrastructure/crypto/aes-256-gcm.js` and persistence mapping in `src/infrastructure/db/repositories/secrets.js`. Verify the encrypted envelope only is stored and tampered/cross-context ciphertext fails closed. (FR-009, SC-006)
- [x] T038 [P] [US3] Implement the bounded scrypt verifier plus opaque-token creation/digest in `src/infrastructure/crypto/passwords.js`. Verify the dummy path, salt/digest lengths and bounded hashing queue. (FR-007, SC-006)
- [x] T039 [P] [US3] Implement the user/membership lookup and create/read/revoke session in `src/infrastructure/db/repositories/auth.js`. Verify only an active membership grants access and only token digest reaches SQL. (FR-007, SC-006)
- [x] T040 [P] [US3] Implement isolated Contacts, Bookings and Results read models in `src/infrastructure/db/repositories/contacts.js`, `src/infrastructure/db/repositories/bookings.js` and `src/infrastructure/db/repositories/results.js`. Verify literal prefix, exclusive end timestamps, counts and tenant isolation. (FR-011, SC-004, SC-006)
- [x] T041 [US3] Orchestrate login, expiry and revocation in `src/application/use-cases/manage-session.js`. Verify constrained hashing and a generic denial on invalid account or membership. (FR-007, SC-006)
- [x] T042 [US3] Implement status and stage actions in `src/application/use-cases/manage-inbox.js` and `src/application/use-cases/move-lead.js` plus ingestion in `src/application/use-cases/ingest-message.js`. Verify emit occurs after successful commit and public transport never exposes ingestion. (FR-006, FR-008, FR-011, SC-005)
- [x] T043 [US3] Compose scoped read operations in `src/application/use-cases/get-crm-views.js`. Verify all five CRM data projections yield the agreed DTOs when called with an authorized scope. (FR-011, SC-004)
- [x] T044 [US3] Implement Hono construction, common validation and session middleware in `src/infrastructure/http/app.js`, `src/infrastructure/http/transport.js` and `src/infrastructure/http/session-middleware.js`. Verify origin guard, no-store JSON, error codes and no client-controlled tenant. (FR-007, SC-006)
- [x] T045 [P] [US3] Implement the three /api/auth routes in `src/infrastructure/http/routes/auth.js`. Verify session cookie security, expiry, logout revocation and rate limit behavior. (FR-007, SC-006)
- [x] T046 [P] [US3] Implement read/write Inbox and Pipeline contracts in `src/infrastructure/http/routes/inbox.js` and `src/infrastructure/http/routes/pipeline.js`. Verify bounded scoped pagination, conversation status and committed lead changes. (FR-007, FR-011, SC-004)
- [x] T047 [P] [US3] Implement Contacts, Bookings and Results contracts in `src/infrastructure/http/routes/contacts.js`, `src/infrastructure/http/routes/bookings.js` and `src/infrastructure/http/routes/results.js`. Verify all valid and rejected ranges and rendered DTO response data. (FR-007, FR-011, SC-004)
- [x] T048 [P] [US3] Implement tenant-partitioned subscriptions and the authorized Hono SSE stream in `src/infrastructure/http/events-bus.js` and `src/infrastructure/http/routes/events.js`. Verify heartbeat, timeout cleanup, per-send membership recheck and no revocation leaks. (FR-007, FR-008, SC-005, SC-006)
- [x] T049 [P] [US3] Implement matching ar/en namespaces in `src/web/i18n/ar.js`, `src/web/i18n/en.js` and `src/web/i18n/index.js`. Verify identical key coverage for all states, menus and routes. (FR-010, FR-012, SC-004)
- [x] T050 [US3] Implement locale validation and protected shell routing in `src/infrastructure/http/locale.js` and `src/infrastructure/http/routes/pages.js`. Verify ar/RTL fallback, navigation whitelist, ms_crm_locale persistence and supported static asset paths. (FR-007, FR-010, FR-012, SC-004)
- [x] T051 [P] [US3] Define dark glass visual tokens and responsive layout in `src/web/styles/tokens.css` and `src/web/styles/shell.css` from `reference-ui.html/index.html`. Verify the specified palette, GSAP reduced-motion behavior and no unintended overflow. (FR-010, SC-004)
- [x] T052 [P] [US3] Implement sidebar toggles and whitelisted 11/7 menu entries in `src/web/nav.js`. Verify bilingual labels, focus return, accessible keyboard interaction and upcoming state. (FR-012, SC-004)
- [x] T053 [P] [US3] Implement safe same-origin access and EventSource reconnect/refetch in `src/web/api.js` and `src/web/events.js`. Verify ready refresh, trailing refresh on an active request and redirect on lost authorization. (FR-007, FR-008, SC-005)
- [x] T054 [US3] Wire the selected route, session and locale rendering in `src/web/index.html`, `src/web/login.html` and `src/web/shell.js`. Verify authenticated deep links, protected pages, sign-in and visible translated loading/empty/error states. (FR-007, FR-010, FR-012, SC-004)
- [x] T055 [P] [US3] Implement the Inbox panels and status update in `src/web/modules/inbox.js`. Verify focused conversation survives authorized live refresh. (FR-008, FR-011, SC-004, SC-005)
- [x] T056 [P] [US3] Implement ordered stages and keyboard-accessible lead moves in `src/web/modules/pipeline.js`. Verify committed move and reflected history flow without exposing internal DTO fields. (FR-011, SC-004)
- [x] T057 [P] [US3] Implement Contact search, pagination and localized states in `src/web/modules/contacts.js`. Verify name, phone and email appear only for the active tenant. (FR-011, SC-004)
- [x] T058 [P] [US3] Implement date filtering and local-day grouping in `src/web/modules/bookings.js`. Verify correct boundaries across adjacent days. (FR-011, SC-004)
- [x] T059 [P] [US3] Implement date controls and counters in `src/web/modules/results.js`. Verify counts match scoped fixtures and empty ranges show zero. (FR-011, SC-004)
- [x] T060 [US3] Compose the server and shutdown lifecycle in `src/main.js`. Verify one application PID starts a single Hono instance, assembles all routes and stops streams/pool cleanly. (FR-003, FR-007, FR-008)
- [x] T061 [US3] Implement gated two-tenant seeds and Windows launcher in `scripts/seed-test.js` and `scripts/dev.ps1`. Verify the fixtures refuse production, and the launcher uses native PostgreSQL 18.6 without calling legacy multi-database scripts. (FR-004, FR-011, SC-004, SC-005, SC-006)
- [x] T062 [US3] Run the HTTP, SSE, locale and Quickstart shell checks and record results in `PROJECT_MAP.md`. Refresh and check `graphify-out/graph.html`, `graphify-out/graph.json` and `graphify-out/GRAPH_REPORT.md` for the current source. (FR-013, SC-004, SC-005, SC-006)

## Phase 6: Polish & Cross-Cutting Concerns
- [x] T063 [P] Design the deployable configuration in `deploy/Dockerfile`, `deploy/postgres.Dockerfile` and `deploy/docker-compose.prod.yml`. Pin the pg18 build to an official postgres:18.6-bookworm digest and pgvector commit. Verify on separately authorized disposable Linux staging that server_version_num is 180006 and vector is available; record digest/profile in `PROJECT_MAP.md`. (FR-004, FR-013, SC-002)
- [x] T064 [P] Check inward imports and rejected runtime dependencies in `tests/unit/architecture.test.js` against `src/domain/`, `src/application/`, `src/infrastructure/` and `src/web/`. Verify all boundaries and no reference or Cognee runtime dependencies. (FR-002, FR-003, FR-013)
- [x] T065 Execute `specs/001-foundation-db-shell/quickstart.md` against isolated fixtures with final code/test review and Jev verification. Update `PROJECT_MAP.md` and refresh `graphify-out/graph.html`, `graphify-out/graph.json` and `graphify-out/GRAPH_REPORT.md`. Verify one PID, type check, DDIA evidence, steady/peak RSS and localized five-view/18-destination smoke results. (FR-013, SC-001, SC-002, SC-003, SC-004, SC-005, SC-006)

## Dependencies & Execution Order

```text
Accepted FR-001/002 → Phase 1 → Phase 2 → US1 evidence → US2 DB slice → US3 shell → final acceptance
```

- Phase 2 config and ports may run together after setup. Build the DB adapter after config, then checkpoint.
- US1 is already satisfied on disk. T007 reconciles evidence without a delete or copy.
- In US2, T008 precedes source-derived work. Draft the migration and DDIA tests before their implementations. Apply 000–011 in order. Repository tasks and the domain task can proceed in separate files after the relevant migrations. T029 and T030 require complete DB primitives.
- In US3, T031 and T032 precede reference-derived build work. Draft its tests first. Crypto and repository files can be built independently, then use cases and transport. Route tasks depend on transport/use cases, and shell wiring depends on pages, dictionaries, CSS, API/SSE and nav. View modules can run in parallel after their route contracts and shell wiring are available. T060 wires the completed modules; fixtures and its checkpoint follow.
- Phase 6 staging configuration and import tests can be worked in separate files after the shell checkpoint. Final acceptance waits for both. A blocked staging run is recorded accurately with the available evidence.

## Implementation Strategy

1. Reuse the accepted source baseline as the first checkpoint.
2. Demo a repeatable, isolated 37-table database with DDIA checks as the first new increment.
3. Demo login, two-tenant isolation, the bilingual shell and live Inbox as the user-facing MVP.
4. Reconcile graph/map, verify the staging recipe and stop before activation.
