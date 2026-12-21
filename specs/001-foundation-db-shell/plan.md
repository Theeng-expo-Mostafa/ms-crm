# Implementation Plan: Foundation, Database & App Shell

**Feature** `001-foundation-db-shell` | **Date** 2026-11-22 | **Spec** [Approved specification](spec.md)  
**Branch** Spec Kit resolved the feature identifier. The workspace has no Git checkout metadata.  
**Input** [Constitution 1.0.0](../../.specify/memory/constitution.md) and [master plan v2.0](../../plan.md).

## Summary

Build the first MS - CRM slice as one Node.js application process: an isolated PostgreSQL schema
baseline, a tenant-authenticated Hono API, SSE updates and a bilingual dark glass application shell.
FR-001 and FR-002 are complete per the owner. The three reference directories and absence of
`apps/` were checked locally. The implementation starts from that baseline.

The [REA evidence](research.md#rea-evidence-for-vocero) identifies Vocero's legacy schema,
protected API, organization SSE bus and bilingual screens. Preserve functional behavior selected
in the spec, using the [new data model](data-model.md), [HTTP contract](contracts/api.md) and
[UI contract](contracts/ui.md). The legacy framework, schema names, credential formats,
and route names are historical inputs. This slice activates no external messaging or memory engine.

## Technical Context

| Area | Decision |
| --- | --- |
| Language and runtime | Node.js 22, JavaScript ESM, JSDoc and `tsc -p jsconfig.json --checkJs --noEmit`. Only type-checking tooling uses TypeScript. |
| Dependencies | Hono, @hono/node-server, postgres.js and GSAP. Node crypto and node:test. Use runtime dependency versions supported by Node 22 and lock them at implementation. |
| Storage | PostgreSQL 18.6, `ms_crm_db`, schemas `crm`, `wa_engine`, `memory`, exactly 37 application tables. Future vector adapters use LanceDB on Windows or pgvector in PostgreSQL on Linux behind MemoryPort. |
| Platform | Windows Native for development; Linux VPS for deployment. Separate disposable databases for tests. |
| UI | HTML5, CSS3 and Vanilla ES Modules. Arabic RTL by default and English LTR. Dark Glassmorphism from the project reference. GSAP with reduced-motion handling. Canvas belongs to the graph phase. |
| Verification | Unit, DB, HTTP/SSE and browser walkthroughs. Steady Node RSS target about 80 MB, with authentication peak measured separately. Less than 2 seconds to reflect a committed Inbox update under the SC-005 fixture. Covering read goal below 0.5 ms on documented representative data. |
| Scope | Five CRM views, 11 WhatsApp entry points and 7 Memory entry points. WA, GraphRAG, watchdog, callbacks and agent send come later. No connection to external Cognee or modifications to protected Vocero. |

## Constitution Check

| Principle | Pre-research constraint | Post-design evidence |
| --- | --- | --- |
| I. Pure Architectural Cloning | One composition root and inward dependencies. | Paths and boundaries below. One PID and measured RSS in Quickstart. |
| II. Approved stack | Pure JS, Hono and static UI. No Next.js, React or Redis in runtime. | package.json, jsconfig.json and dependency boundary validation. |
| III. Relational truth | One 18.6 database, tenant-scoped transactions and named indexes. | Data Model, migration catalogue, replay and concurrency tests. |
| IV. Reference isolation and bilingual identity | Read only the local copy, enforce ar/en and the project visual identity. | REA input scope and UI contract, no Cognee connection or protected checkout access. |
| V. Deterministic Final Guard | Required gate before every agent send. | This slice cannot send agent replies. When enabled: optional Jev Guard → Deterministic Final Guard → channel. No new sending bypass. |
| Operational and evidence gates | REA before source-derived design or build, graph and map on implementation checkpoints. | Bounded retained Evidence in research.md. Follow-up REA tasks before source-derived areas. Graphify current artifact describes legacy source; regenerate against new src once source exists. |

All gates are satisfied for planning. Implementation pass/fail must be established by the planned
checks. The current PROJECT_MAP.md includes historical stack and database claims. Reconcile it with
the verified baseline before using it to guide implementation.

## Project Structure

### Documentation (this feature)

- [research.md](research.md) — decisions and static source provenance.
- [data-model.md](data-model.md) — schema, field constraints and index inventory.
- [contracts/api.md](contracts/api.md) and [contracts/ui.md](contracts/ui.md) — executable behavior to implement.
- [quickstart.md](quickstart.md) — commands and acceptance evidence.
- `tasks.md` — execution order and references to exact constrained fields.

### Source Code (repository root)

| Location | Responsibility and concrete paths |
| --- | --- |
| `package.json`, `package-lock.json`, `jsconfig.json` | ESM, Node 22, scripts and runtime lock. JSDoc check scope excludes references, generated graphs and unowned data. |
| `src/main.js` | Single composition root wires configuration, SQL repositories, application use cases, HTTP, stream bus and shutdown. All app runtime adapters are in the same process. |
| `src/domain/crm/` | `message-status.js` models rank; `pipeline.js` models stage change; `holds.js` models hold eligibility and precedence. No database, HTTP or frontend imports. |
| `src/application/ports/` | `auth.port.js`, `crm.port.js`, `events.port.js`, `secrets.port.js`. Typed contracts receive authorized organization context. `memory.port.js` describes the later common vector boundary in this plan and is implemented with that engine. |
| `src/application/use-cases/` | `manage-session.js`, `manage-inbox.js`, `ingest-message.js`, `move-lead.js`, `get-crm-views.js`. Orchestrate same-transaction writes through repository ports and publish after commit. |
| `src/infrastructure/` | `config.js`; `db/client.js`, `db/migrate.js`, ordered migrations below, and `db/repositories/{auth,inbox,pipeline,contacts,bookings,results,holds,queues,secrets}.js`. Runtime SQL uses postgres.js with bound values. |
| `src/infrastructure/crypto/` | `aes-256-gcm.js` implements the versioned envelope, `passwords.js` implements scrypt and token digests. |
| `src/infrastructure/http/` | `app.js` builds Hono; `transport.js` validates common request inputs and shapes responses; `session-middleware.js` resolves auth and tenant; `locale.js` validates locale; `events-bus.js` manages process-local subscriptions. |
| `src/infrastructure/http/routes/` | `auth.js`, `inbox.js`, `pipeline.js`, `contacts.js`, `bookings.js`, `results.js`, `events.js` mount the API contract. `pages.js` handles sign-in, locale preference and protected static shell routes. |
| `src/web/` | `index.html`, `login.html`, `shell.js`, `nav.js`, `api.js`, `events.js`; `styles/{tokens,shell}.css`; `i18n/{ar,en,index}.js`; `modules/{inbox,pipeline,contacts,bookings,results}.js`. Hono serves the first-party assets and approved GSAP asset only. |
| `scripts/` | `dev.ps1`, `migrate.js`, `seed-test.js`, `verify-ddia.js`. Windows dev uses native PostgreSQL and explicit configuration, without invoking legacy multi-database scripts. |
| `deploy/` | `Dockerfile`, `docker-compose.prod.yml`, `postgres.Dockerfile` for the pinned pg18 image. These files describe deployment; push and provisioning require separate authorization. |
| `tests/` | `unit/{domain,crypto,locales,architecture}.test.js`, `integration/{migrations,ddia,auth,http,events}.test.js`. Browser evidence is collected using Quickstart. |

The inward dependency rule is Domain ← Application ← Infrastructure. Web UI calls HTTP across
the transport boundary and can import its own browser modules only. Domain rules remain pure.
The main process injects concrete adapters and configuration. Do not expose DB types, credentials
or SQL rows directly to transport. Treat reference framework API shapes as evidence for behavior.

### SQL migration design

Files below live in `src/infrastructure/db/migrations/`. Each is a reviewed, immutable
transactional migration. The [canonical fields, keys and indexes](data-model.md)
determine exact SQL and cover 20 CRM, 9 WhatsApp and 8 Memory tables.

| File | Implementation unit |
| --- | --- |
| `000_schemas.sql` | Create the three application schemas and initialize the migration ledger under the owner role. |
| `001_identity.sql` | `crm.organizations`, `crm.users`, `crm.members`, `crm.sessions` |
| `002_inbox.sql` | `crm.contacts`, `crm.conversations`, `crm.messages`, `crm.media_assets` |
| `003_sales.sql` | `crm.pipeline_stages`, `crm.leads`, `crm.lead_stage_events`, `crm.bookings` |
| `004_configuration.sql` | `crm.agent_profiles`, `crm.ai_credentials`, `crm.channel_credentials`, `crm.guardrail_rules` |
| `005_inventory.sql` | `crm.catalog_items`, `crm.soft_holds` |
| `006_queues.sql` | `crm.inbound_buffer`, `crm.dispatch_outbox` |
| `007_wa_sessions.sql` | `wa_engine.wa_sessions`, `wa_engine.wa_auth_state`, `wa_engine.wa_api_keys` |
| `008_wa_webhooks.sql` | `wa_engine.wa_webhooks`, `wa_engine.wa_webhook_deliveries` |
| `009_wa_admin.sql` | `wa_engine.wa_templates`, `wa_engine.wa_automation_rules`, `wa_engine.wa_audit_logs`, `wa_engine.wa_message_stats` |
| `010_memory_documents.sql` | `memory.datasets`, `memory.documents`, `memory.document_chunks`, `memory.session_turns` |
| `011_memory_graph.sql` | `memory.graph_nodes`, `memory.graph_edges`, `memory.skills`, `memory.memory_api_keys` |

Reserve one dedicated postgres.js connection and take a session-level advisory lock for the whole run.
Issue BEGIN, COMMIT and ROLLBACK on that reserved connection for each migration and its checksum
ledger update. Release the lock and connection after rollback or success. Initialize the schema-comment
ledger in 000 on a blank database. Reject unexpected pre-existing schema, changed checksums,
and non-prefix histories in subsequent runs. Validate database name and server_version_num = 180006
before DDL. Qualify schema/table identifiers, use separate owner and runtime roles, and grant runtime
only required table privileges. No app-facing DDL rights. Leave no partial migration after failure.

Implement message deduplication with a partial unique index and matching ON CONFLICT predicate,
monotonic ACK updates, partial unique holds for both resource types, claim/lease fencing and
transactional outbox writes. Use the covering index for a scoped read of status and conversation_id.
The write plan is validated separately. Use stable tie-breaker ordering in paginated reads.

### HTTP, UI and security design

- Hono mounts the explicit auth, inbox, pipeline, contacts, bookings, results, preferences and SSE
  routes in the [HTTP contract](contracts/api.md). Every protected route derives tenant from the
  server session. The event stream authorizes before subscribe and before emitting data.
- Publish only the committed row identifier and resource kind. Use browser EventSource and a
  readiness refetch to reconcile disconnects; coalesce changes during an active fetch and schedule
  one trailing refresh. A revoked session is closed and denied on reconnect.
- AES-256-GCM uses associated data tied to table, column, tenant and row ID. A separate password
  verifier and token-hashing path serves authentication. Return generic errors and avoid secret data
  on logs, events, responses and localization boundaries.
- Translate shell, auth and view states with ar.js and en.js. Write ms_crm_locale, render document
  lang/dir at the server edge and preserve the active route. The UI contract lists the five shell
  routes and all 18 deferred portal destinations with bilingual labels.
- Linux uses a pg18 target pinned to PostgreSQL 18.6. Resolve and record an official
  postgres:18.6-bookworm digest, use it in the pgvector image recipe and pin pgvector
  v0.8.7 to a commit. Build only against headers for the installed PG18 ABI and keep the
  runtime server base untouched. Use a dedicated PG18 volume mounted at /var/lib/postgresql.
  Verify version and vector availability in isolated Linux staging
  under separate execution approval. On Windows validate the native binary/path and retain
  LanceDB for the later vector stage.

## Delivery phases

1. Phase 0 research is recorded with version evidence and three scoped REA analyses. Re-open a
   bounded REA view or re-run exact source selection before building an extracted function if the
   reference hash or analysis scope changes.
2. Phase 1 design completes the 37-table data model, HTTP/SSE and UI contracts, and acceptance guide.
3. Implementation consumes tasks in this order: toolchain and baseline, DB primitives, authenticated
   Hono routes and shell, staging and acceptance. After each implementation stage update
   PROJECT_MAP.md and refresh graph.html, graph.json and GRAPH_REPORT.md from actual src, excluding
   references and runtime artifacts. Release after approval is separate from implementation.

