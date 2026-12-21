# Phase 0 Research — Foundation, Database & App Shell

**Feature** 001-foundation-db-shell · **Date** 2026-11-22

| Topic | Decision | Rationale | Alternatives considered |
| --- | --- | --- | --- |
| Runtime | Use Node.js 22, JavaScript ESM with JSDoc checking, Hono with its Node adapter, and one composition root. Use postgres.js tagged SQL and Node test runner. | Follows the approved stack and leaves the domain independent of runtime adapters. | The reference stacks contain Next.js/React, NestJS and FastAPI. They remain reference material. |
| Deployable database | Use PostgreSQL 18.6 locally and at deployment. Keep the pg18 image family and pin the verified 18.6 image by digest. If a suitable pgvector image cannot be verified, build the pg18 variant from an exact PostgreSQL 18.6 base digest with a pinned pgvector release. | pg18 identifies a major version and can move to another minor release. The acceptance assertion is server_version_num = 180006. PostgreSQL already lists 18.7. A move beyond the approved minor requires the owner's decision. | Floating pg18 and pg16 both fail the exact version assertion. |
| Data ownership | Use three schemas, tenant-qualified keys, explicit transactions and isolation fixtures. Use a per-database advisory lock and a versioned checksum ledger in the crm schema comment. | Keeps exactly 37 application tables and serializes concurrent migration runners. DDL and its ledger update commit or roll back together. | A separate migration table is conventional but adds a relation. Re-running arbitrary DDL with guards can hide drift. |
| Message delivery | Infer the partial unique index with the exact non-null predicate in ON CONFLICT, compare against the current ACK rank in one UPDATE, and conditionally write transactional outbox rows. | Prevents duplicate state changes and late ACK regression across concurrent retries. Covering read can be index-only if heap visibility permits it. UPDATE still touches the heap. | A separate SELECT before INSERT or UPDATE leaves a race. An in-process cache cannot replace committed data. |
| Leases and holds | Claim SKIP LOCKED batches in a transaction and complete by matching token and state. Fence release/expiry by the database clock. Constrain active holds by status, and expire an elapsed active row transactionally before admitting a replacement. | Avoids volatile time predicates in indexes and supports recovery without extending a replayed hold. | A time-based partial-index predicate and check-then-write in JavaScript both fail the intended contract. |
| Auth and streaming | Use same-origin Hono routes, server-side sessions, an opaque HttpOnly cookie and tenant authorization. Use SSE as post-commit invalidation and refetch authoritative state after stream readiness and reconnect. | Session expiry/revocation can be checked before publishing data. Snapshot refresh covers gaps without adding durable event storage in this feature. | Browser-stored bearer tokens and durable stream replay add exposure or persistence requirements. |
| Secret storage | Use Node crypto AES-256-GCM with 32-byte versioned external keys, a fresh 12-byte nonce, 16-byte tag and context-bound associated data. Passwords use a salted scrypt verifier, with only a digest of the session token in the database. | Recoverable credentials and password verification have different storage requirements. Associated data binds ciphertext to its row and tenant. | Plaintext, reversible passwords and a single key embedded in the database do not satisfy the security requirements. |
| Localization and design | Same-origin static HTML, CSS and JS, bilingual dictionaries, logical CSS, server-validated locale cookie, local GSAP, and a responsive sidebar. | Preserves the project-owned reference style and enables onboarding without fetching runtime assets from the reference. | Browser language detection could override the approved Arabic default. Canvas is reserved for the later graph workspace. |
| Execution baseline | Treat the owner's FR-001/FR-002 completion as accepted evidence. The three folders were present, the specified excluded directories were absent in the inventory, and apps/ was absent. Read-only Graphify query returned legacy reference nodes. | Current source is greenfield. Legacy tools and database claims in PROJECT_MAP.md do not establish current runtime state. | Recopying or deleting now and running the legacy three-database scripts would cross the agreed baseline. |

## Primary sources

- [PostgreSQL 18.6 release](https://www.postgresql.org/docs/release/18.6/) and [18.7 release](https://www.postgresql.org/about/news/postgresql-187-1712-1616-1520-1425-and-19-rc-2-released-3442/).
- [pgvector upstream image tags](https://github.com/pgvector/pgvector#docker) and the [official PostgreSQL image tag inventory](https://hub.docker.com/_/postgres/tags?name=18). The latter listed postgres:18.6-bookworm.
- [PostgreSQL conflict inference](https://www.postgresql.org/docs/18/sql-insert.html) and [covering index behavior](https://www.postgresql.org/docs/18/indexes-index-only-scans.html).
- [Hono stream helper](https://hono.dev/docs/helpers/streaming) and [HTML EventSource](https://html.spec.whatwg.org/multipage/server-sent-events.html).
- [Postgres.js transactions and reserved connections](https://github.com/porsager/postgres#reserving-connections).
- [Node.js crypto APIs](https://nodejs.org/docs/latest-v22.x/api/crypto.html).

The primary sources establish behavior and version availability. The deployable digest, runtime measurements and application validation are implementation evidence to be recorded by the tasks.

## REA evidence for Vocero

**Target:** `_references/vocero-crm` · **Artifact SHA-256:** `262b7611b9245e79dafd92f5e8e1da517434acf0b73d131b4b8298cc3921c166`.

Three scoped `analyze_javascript_application` calls inventoried the same 559 relevant files,
selected 4 schema/data files, 17 HTTP/auth/SSE files and 25 UI/i18n files and reported zero parse failures.
The evidence is static and scoped to those 46 files. The focused retained views establish file and export observations.
Line reads of those same files corroborate table fields, route behavior and translation keys.
No running application, database contents or live network behavior were observed.

| Scope | Parent REA evidence | Focused retained views |
| --- | --- | --- |
| Schema and inbox data | `ev_65c2d186a871e90c87288ae74de436db88a7548a6dec9f6075a0fa5964b0f718` | `ev_c91e71fa9efdd700760bf7f7bbb4185f4ed0d3fa97bdbe48e8881f70e3913667` |
| HTTP, auth and SSE | `ev_4105784a0a680d9c92198b17ad9c81b74021d3d2bb1609c080e6d9040d573cd9` | `ev_93c466fa587a43ef9412e8a939b97002d85edfb9237038256648edb91edd19ce`, `ev_ffe5015f7545b3d97efb32ab8cbe61181e064a4da6b18ed1cf42ae84b68ece16` |
| Screens and i18n | `ev_675ad81165f4b73783292d402a0e8d9d9332a5205caf10fc6107aab9bcf6565e` | `ev_4ff906c89df80f63c2fa7aa84d1cd5b20fec4f9c2edaddc388c09f634e1edc0b`, `ev_7e303b82376298398a0b98814f5d33a1b631adcf2156058055896fc4e19ac3ac` |

### Table and field observations

Locations are relative to the target. Names in the middle column are legacy TypeScript schema properties.
The right column is the new design and calls out intentional scope differences.

| Observed source | Legacy fields | Design translation |
| --- | --- | --- |
| `src/lib/db/schema.ts:27,37,78,87` user/session/organization/member | user: id, name, email, emailVerified, image, createdAt, updatedAt. Session: id, expiresAt, token, createdAt, updatedAt, ipAddress, userAgent, userId, activeOrganizationId. Organization: id, name, slug, logo, createdAt, metadata. Member: id, organizationId, userId, role, createdAt. | Keep user/org/membership/session relationships. An opaque session is bound to one active organization, and only a digest is persisted. |
| `src/lib/db/schema.ts:117` contact | id, organizationId, channel, waIdentity, phone, waUserId, name, nameSource, notes, ficha, source, aiPaused, archivedAt, createdAt, updatedAt. | Keep tenant-scoped display name and phone, add nullable email for Contacts. Channel-specific identities and rich profile fields are outside the shell slice. |
| `src/lib/db/schema.ts:351,405,459` conversation/message/media | Conversation: id, organizationId, contactId, isTest, channel, channelThreadRef, aiEnabled, handoffAt, handoffReason, lastInboundAt, lastMessageAt, unreadCount, createdAt, updatedAt. Message: id, organizationId, conversationId, waMessageId, direction, type, text, status, error, aiGenerated, origin, mediaAssetId, waTimestamp, createdAt. Media: id, organizationId, kind, waMediaId, mimeType, fileName, fileSize, caption, payload, storagePath, fetchStatus, fetchError, createdAt, updatedAt. | Map waMessageId to external_message_id scoped by channel, text to body, and keep delivery status and conversation recency. Keep media metadata keyed to its message. Foundation adds a conversation open/closed state. |
| `src/lib/db/schema.ts:208,226,277` pipelineStage/lead/leadStageEvent | Stage: id, organizationId, name, position, kind, createdAt. Lead: id, organizationId, contactId, stageId, position, amountCents, currency, priority, priorityUpdatedAt, lastActivityAt, createdAt, updatedAt. History: id, organizationId, leadId, contactId, fromStageId, fromStageName, toStageId, toStageName, toStageKind, occurredAt, actorUserId, source, approximate, lossReason, lossNote, createdAt. | Keep ordering, lead and stage relationships and append-only history; phase scope omits amount, priority/loss workflow and historical display snapshots. |
| `src/lib/db/schema.ts:804` booking | id, organizationId, kind, status, source, contactId, conversationId, leadId, scheduledAt, durationMinutes, connector, externalRef, meetingLink, linkPending, isTest, notes, createdAt, updatedAt. | Normalize scheduledAt/duration to starts_at/ends_at for date filters; connectors and meeting links are deferred. |
| `src/lib/db/schema.ts:502,536,582,636,1151` channel and AI credentials | Channel tables carry account/provider metadata and tokenCipher/tokenIv/tokenTag. Several also carry webhookSecret plus encrypted columns. AI has organizationId, provider, baseUrl, model, tokenCipher, tokenIv, tokenTag, tokenLast4 and status metadata. | Consolidate channel configuration by channel, use context-bound encrypted envelopes for secrets and keep provider options out of public DTOs. No legacy secret values or fallback plaintext fields are transferred. |

`src/server/inbox/queries.ts`, `ingest.ts` and `status.ts` were also in the database analysis scope.
The approved 37-table model governs new WA and Memory schemas and transactional constraints.

### HTTP and streaming observations

| Vocero source | Observed contract | New Hono contract |
| --- | --- | --- |
| `src/app/api/auth/[...all]/route.ts:5,9`, `src/lib/auth/index.ts:65,99`, `src/lib/auth/session.ts:22-35` | Delegated GET/POST to Better Auth; session from request headers plus resolved member organization and role. | Explicit /api/auth/login, /session, /logout, storing digest and binding membership. |
| `src/app/api/conversations/route.ts:6-14`, `src/app/api/conversations/[id]/route.ts:21`, `src/app/api/conversations/[id]/messages/route.ts:15-28,77` | Conversations read with optional since; a scoped conversation and its messages; PATCH for existing conversation actions and POST for sending. | Tenant-scoped /api/inbox/conversations routes with cursors, a limited status update, and an internal fixture path for message ingestion tests. |
| `src/app/api/pipeline/board/route.ts:10,41`, `src/app/api/pipeline/stages/route.ts:10,24`, `src/app/api/pipeline/leads/[id]/route.ts:50` | Read board/stages and write stage or lead state through withAuth. | Separate stage and paginated lead reads, with a transactional stage move. |
| `src/app/api/contacts/route.ts:23-26,100,122`, `src/app/api/bookings/route.ts:23-30,74` | Contacts filters/search and create; bookings from/to query and create. | Read-only lists in the shell and restricted fixture setup. |
| `src/app/api/analytics/sales/route.ts:9-20`, `src/app/api/analytics/bot/route.ts:8-14`, `src/app/api/analytics/hygiene/route.ts:8-10` | Separate organization-scoped report GETs. | /api/results provides a bounded date range and baseline counts. |
| `src/app/api/events/route.ts:14-69`, `src/server/events/bus.ts:50-61`, `src/components/use-events.ts:43-81` | GET /api/events checks session, subscribes to an organization topic, sends SSE at a 25-second heartbeat, cleans up at abort, and reconnects through EventSource with refetch. | /api/events/stream keeps tenant partitioning, emits only after commit, revalidates auth and uses readiness-driven snapshot refresh. |

### Bilingual keys and screen observations

The two language indices `src/lib/i18n/ar/index.ts` and `src/lib/i18n/en/index.ts` compose
parallel namespaces. `src/lib/i18n/locale.ts:12-52` shows `vocero_locale`, the ar/en
allowlist and lang/dir mapping. The new key is `ms_crm_locale`. Selected top-level
key counts below describe the observed dictionaries, and only the active shell keys are required in this feature.

| Screen | Page and rendering evidence | Matching key examples in ar/en |
| --- | --- | --- |
| Inbox | `src/app/(app)/inbox/page.tsx:9-24` and `src/components/inbox/inbox-client.tsx:39,138`, conversation list, thread, contact panel and signal updates. | `nav.inbox`, `inbox.title`, `inbox.unread`, `inbox.searchPlaceholder` (65 keys per locale). |
| Pipeline | `src/app/(app)/pipeline/page.tsx:1-6` and `src/components/pipeline/pipeline-client.tsx`, board columns and lead moves. | `nav.pipeline`, `pipeline.emptyStage`, `pipeline.moveToStage` (23 each). |
| Contacts | `src/app/(app)/contacts/page.tsx:1-6`, ContactsClient and search/list route. | `nav.contacts`, `contacts.search`, `contacts.name`, `contacts.phone`, `contacts.email` (21 each). |
| Bookings | `src/app/(app)/bookings/page.tsx:21-43`, `src/components/bookings/bookings-client.tsx:77,177`, agenda/calendar and event refresh. | `nav.bookings`, `bookings.calendar`, `bookings.today`, `bookings.month` (102 each). |
| Results | `src/app/(app)/results/page.tsx:19-29`, ResultsClient with date filtering. | `nav.results`, `results.title`, `results.range7d`, `results.range30d`, `results.range90d` (18 each). |

MS - CRM adopts its own interface and simplified feature scope. The 11 WhatsApp and 7 Memory
destinations come from the owner's master plan and are navigation-only in this slice.

