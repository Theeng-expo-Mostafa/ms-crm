# Data Model — 37 tables in ms_crm_db

This is the canonical baseline for all columns, constraints and migration ownership. Identifiers in tasks use schema.table.column to avoid ambiguity. All fields are required unless marked with ?. Defaults use =. Types u, ts, bool, obj and org denote uuid, timestamptz, boolean, JSONB restricted to an object, and a UUID referencing crm.organizations.id. id is the UUID primary key with gen_random_uuid(). now means the database transaction timestamp. All text lengths are character counts; forbid empty values where a minimum is specified. Provider and status values are case-sensitive. The channel type is text constrained to whatsapp, instagram, messenger or tiktok. Envelope means a versioned AES-256-GCM JSONB object as defined in [API security](contracts/api.md#secret-storage-contract).

Tenant-owned rows have UNIQUE (organization_id, id) as needed for composite foreign keys. All tenant FK references mean (organization_id, target_id) to (organization_id, id). Membership references use (organization_id, user_id). Channel-qualified and dataset-qualified references add those columns to the source and target keys. All FKs restrict parent deletion by default. An optional pointer permits NULL for its pointer column. Cross-tenant relations are rejected even when an identifier exists in a different organization. All external-facing JSON shapes are defined in [API](contracts/api.md).

## Tables and migration ownership

### 001_identity.sql

#### crm.organizations

- `id` — u.
- `slug` — text unique lowercase [a-z0-9-] 3–64.
- `name` — text 1–120.
- `created_at` — ts=now.

#### crm.users

- `id` — u.
- `email` — text unique normalized lowercase trimmed 3–254.
- `password_verifier` — text 1–512 scrypt verifier only.
- `display_name` — text 1–120.
- `created_at` — ts=now.

#### crm.members

- `id` — u.
- `organization_id` — org.
- `user_id` — u fk crm.users.id.
- `role` — text in OWNER / STAFF.
- `active` — bool=true.
- `created_at` — ts=now.

#### crm.sessions

- `id` — u.
- `organization_id` — org.
- `user_id` — u composite member FK.
- `token_digest` — bytea exactly 32 bytes unique.
- `created_at` — ts=now.
- `expires_at` — ts later than created_at.
- `revoked_at` — ts? no earlier than created_at.

### 002_inbox.sql

#### crm.contacts

- `id` — u.
- `organization_id` — org.
- `display_name` — text 1–160.
- `phone` — text? 1–32.
- `email` — text? 3–254.
- `created_at` — ts=now.

#### crm.conversations

- `id` — u.
- `organization_id` — org.
- `contact_id` — u tenant FK crm.contacts.
- `channel` — channel.
- `status` — text in open / closed default open.
- `last_message_at` — ts=now.
- `created_at` — ts=now.

#### crm.messages

- `id` — u.
- `organization_id` — org.
- `conversation_id` — u composite conversation FK on tenant and channel.
- `channel` — channel.
- `external_message_id` — text? 1–512.
- `direction` — text in inbound / outbound.
- `body` — text? 1–65536.
- `status` — text in pending / sent / delivered / read.
- `created_at` — ts=now.

#### crm.media_assets

- `id` — u.
- `organization_id` — org.
- `message_id` — u tenant FK crm.messages.
- `media_type` — text 1–128.
- `storage_key` — text 1–512.
- `size_bytes` — bigint >=0.
- `created_at` — ts=now.

### 003_sales.sql

#### crm.pipeline_stages

- `id` — u.
- `organization_id` — org.
- `name` — text 1–120.
- `position` — int >=0.
- `created_at` — ts=now.

#### crm.leads

- `id` — u.
- `organization_id` — org.
- `contact_id` — u tenant FK crm.contacts.
- `stage_id` — u tenant FK crm.pipeline_stages.
- `title` — text 1–160.
- `created_at` — ts=now.

#### crm.lead_stage_events

- `id` — u.
- `organization_id` — org.
- `lead_id` — u tenant FK crm.leads.
- `from_stage_id` — u? tenant FK crm.pipeline_stages.
- `to_stage_id` — u tenant FK crm.pipeline_stages distinct from from_stage_id if present.
- `actor_user_id` — u composite member FK.
- `created_at` — ts=now.

#### crm.bookings

- `id` — u.
- `organization_id` — org.
- `contact_id` — u tenant FK crm.contacts.
- `title` — text 1–160.
- `starts_at` — ts.
- `ends_at` — ts later than starts_at.
- `status` — text in scheduled / confirmed / cancelled / completed default scheduled.
- `created_at` — ts=now.

### 004_configuration.sql

#### crm.agent_profiles

- `id` — u.
- `organization_id` — org.
- `name` — text 1–120.
- `settings` — obj={} and contains no credentials.
- `created_at` — ts=now.

#### crm.ai_credentials

- `id` — u.
- `organization_id` — org.
- `provider` — text 1–64.
- `secret_envelope` — envelope.
- `created_at` — ts=now.

#### crm.channel_credentials

- `id` — u.
- `organization_id` — org.
- `channel` — channel.
- `secret_envelope` — envelope.
- `created_at` — ts=now.

#### crm.guardrail_rules

- `id` — u.
- `organization_id` — org.
- `rule_type` — text in forbidden_word / policy.
- `rule_value` — text 1–1024.
- `enabled` — bool=true.
- `created_at` — ts=now.

### 005_inventory.sql

#### crm.catalog_items

- `id` — u.
- `organization_id` — org.
- `name` — text 1–160.
- `category` — text 1–100.
- `price` — numeric(14,2) >=0.
- `currency` — text 3 uppercase ASCII letters.
- `properties` — obj={}.
- `status` — text in AVAILABLE / SOFT_LOCKED / HARD_RESERVED / SOLD / REVOKED default AVAILABLE.
- `created_at` — ts=now.

#### crm.soft_holds

- `id` — u.
- `organization_id` — org.
- `catalog_item_id` — u? tenant FK crm.catalog_items.
- `booking_id` — u? tenant FK crm.bookings.
- `request_key` — text 1–128.
- `status` — text in active / expired / released / confirmed.
- `created_at` — ts=now.
- `expires_at` — ts later than created_at.

### 006_queues.sql

#### crm.inbound_buffer

- `id` — u.
- `organization_id` — org.
- `conversation_id` — u tenant FK crm.conversations.
- `message_id` — u tenant FK crm.messages consistent with conversation.
- `state` — text in queued / claimed / acked default queued.
- `received_at` — ts=now.
- `available_at` — ts no earlier than received_at.
- `claim_token` — u? required iff claimed.
- `claimed_until` — ts? required iff claimed.

#### crm.dispatch_outbox

- `id` — u.
- `organization_id` — org.
- `event_key` — text 1–160.
- `event_type` — text 1–80.
- `payload` — obj and contains no credentials.
- `state` — text in pending / leased / sent / unconfirmed default pending.
- `attempts` — int >=0 default 0.
- `available_at` — ts=now.
- `lease_token` — u? required iff leased.
- `leased_until` — ts? required iff leased.
- `created_at` — ts=now.

### 007_wa_sessions.sql

#### wa_engine.wa_sessions

- `id` — u.
- `organization_id` — org.
- `label` — text 1–120.
- `phone` — text? 1–32.
- `status` — text in offline / pairing / online / error default offline.
- `proxy_envelope` — envelope?.
- `simulate_typing` — bool=false.
- `send_pacing` — obj={}.
- `created_at` — ts=now.

#### wa_engine.wa_auth_state

- `id` — u.
- `organization_id` — org.
- `session_id` — u tenant FK wa_engine.wa_sessions.
- `state_key` — text 1–256.
- `secret_envelope` — envelope.
- `updated_at` — ts=now.

#### wa_engine.wa_api_keys

- `id` — u.
- `organization_id` — org.
- `session_id` — u tenant FK wa_engine.wa_sessions.
- `chat_ref` — text? 1–256.
- `scope` — text in session / chat.
- `key_digest` — bytea exactly 32 bytes unique.
- `revoked_at` — ts? no earlier than created_at.
- `created_at` — ts=now.

### 008_wa_webhooks.sql

#### wa_engine.wa_webhooks

- `id` — u.
- `organization_id` — org.
- `session_id` — u tenant FK wa_engine.wa_sessions.
- `target_url` — text HTTPS 1–2048 application-validated if outbound activation is later added.
- `signing_secret` — envelope.
- `active` — bool=false.
- `created_at` — ts=now.

#### wa_engine.wa_webhook_deliveries

- `id` — u.
- `organization_id` — org.
- `webhook_id` — u tenant FK wa_engine.wa_webhooks.
- `external_event_id` — text 1–160.
- `state` — text in pending / succeeded / failed.
- `attempt` — int >=1.
- `http_status` — int? 100–599.
- `attempted_at` — ts=now.

### 009_wa_admin.sql

#### wa_engine.wa_templates

- `id` — u.
- `organization_id` — org.
- `name` — text 1–120.
- `locale` — text in ar / en.
- `body` — text 1–4096.
- `created_at` — ts=now.

#### wa_engine.wa_automation_rules

- `id` — u.
- `organization_id` — org.
- `session_id` — u tenant FK wa_engine.wa_sessions.
- `name` — text 1–120.
- `definition` — obj.
- `enabled` — bool=false.
- `created_at` — ts=now.

#### wa_engine.wa_audit_logs

- `id` — u.
- `organization_id` — org.
- `session_id` — u? tenant FK wa_engine.wa_sessions.
- `event_type` — text 1–80.
- `details` — obj={} and contains no secrets.
- `occurred_at` — ts=now.

#### wa_engine.wa_message_stats

- `id` — u.
- `organization_id` — org.
- `session_id` — u tenant FK wa_engine.wa_sessions.
- `bucket_start` — ts.
- `direction` — text in inbound / outbound.
- `message_type` — text 1–64.
- `total` — bigint >=0 default 0.

### 010_memory_documents.sql

#### memory.datasets

- `id` — u.
- `organization_id` — org.
- `name` — text 1–160.
- `created_at` — ts=now.

#### memory.documents

- `id` — u.
- `organization_id` — org.
- `dataset_id` — u tenant FK memory.datasets.
- `title` — text 1–256.
- `source_ref` — text 1–1024.
- `created_at` — ts=now.

#### memory.document_chunks

- `id` — u.
- `organization_id` — org.
- `dataset_id` — u tenant FK memory.datasets.
- `document_id` — u composite document FK on tenant and dataset.
- `ordinal` — int >=0.
- `body` — text 1–65536.
- `created_at` — ts=now.

#### memory.session_turns

- `id` — u.
- `organization_id` — org.
- `conversation_id` — u tenant FK crm.conversations.
- `ordinal` — int >=0.
- `role` — text in user / assistant.
- `body` — text 1–65536.
- `memory_state` — text in none / remember / saved default none.
- `cost` — numeric(14,6) >=0 default 0.
- `created_at` — ts=now.

### 011_memory_graph.sql

#### memory.graph_nodes

- `id` — u.
- `organization_id` — org.
- `dataset_id` — u tenant FK memory.datasets.
- `source_chunk_id` — u? composite chunk FK on tenant and dataset.
- `entity_type` — text 1–80.
- `label` — text 1–256.
- `community_id` — u?.
- `created_at` — ts=now.

#### memory.graph_edges

- `id` — u.
- `organization_id` — org.
- `dataset_id` — u tenant FK memory.datasets.
- `from_node_id` — u composite node FK on tenant and dataset.
- `to_node_id` — u composite node FK on tenant and dataset.
- `relation_type` — text 1–80.
- `weight` — numeric(6,5) between 0 and 1.
- `explanation` — text? 1–4096.
- `created_at` — ts=now.

#### memory.skills

- `id` — u.
- `organization_id` — org.
- `dataset_id` — u? tenant FK memory.datasets.
- `name` — text 1–120.
- `body` — text 1–65536.
- `updated_at` — ts=now.

#### memory.memory_api_keys

- `id` — u.
- `organization_id` — org.
- `dataset_id` — u? tenant FK memory.datasets.
- `key_digest` — bytea exactly 32 bytes unique.
- `revoked_at` — ts? no earlier than created_at.
- `created_at` — ts=now.

## Cross-field rules and index inventory

| Migration | Required constraints and access paths |
| --- | --- |
| 001 | Members UNIQUE (organization_id, user_id). Sessions composite membership FK. Add session lookup by token digest via its unique index. |
| 002 | Conversations UNIQUE (organization_id, channel, id). Messages UNIQUE (organization_id, id, conversation_id), for inbound_buffer's consistent message/conversation FK. Define idx_messages_external_dedupe UNIQUE (organization_id, channel, external_message_id) WHERE external_message_id IS NOT NULL. Define idx_messages_org_ext_status on (organization_id, external_message_id, status) INCLUDE (conversation_id). Define idx_conversations_org_channel_last on (organization_id, channel, last_message_at DESC), idx_conversations_org_last on (organization_id, last_message_at DESC, id DESC), idx_messages_org_conversation_created on (organization_id, conversation_id, created_at DESC, id DESC), idx_contacts_org_name on (organization_id, display_name, id) and idx_media_assets_org_message on (organization_id, message_id). |
| 003 | Stages UNIQUE (organization_id, position), leads ordered via idx_leads_org_stage_created (organization_id, stage_id, created_at DESC, id DESC) and aggregate dates via idx_leads_org_created (organization_id, created_at). idx_lead_stage_events_org_lead_created (organization_id, lead_id, created_at DESC, id DESC) and idx_bookings_org_starts (organization_id, starts_at, id). Enforce INSERT-only history via grants plus a trigger rejecting UPDATE, DELETE and TRUNCATE. |
| 004 | Unique provider per organization for AI, unique channel per organization for channel credentials, and unique (organization_id, rule_type, rule_value) for guardrail rules. |
| 005 | Exactly one of catalog_item_id or booking_id is present. Hold request keys UNIQUE (organization_id, request_key). Create uq_active_catalog_hold and uq_active_booking_hold on (organization_id, catalog_item_id) and (organization_id, booking_id) respectively, each WHERE status = 'active' AND its target IS NOT NULL. Index catalog (organization_id, category, status, price) and active holds (expires_at) WHERE status = 'active'. |
| 006 | Buffer UNIQUE (organization_id, message_id), plus composite FK on (organization_id, message_id, conversation_id). Add queued buffer index (organization_id, conversation_id, available_at, received_at, id) WHERE state = 'queued', claimed buffer index (claimed_until) WHERE state = 'claimed', pending outbox index (available_at, id) WHERE state = 'pending', leased outbox index (leased_until) WHERE state = 'leased'. Outbox UNIQUE (organization_id, event_key). |
| 007 | Wa auth state UNIQUE (organization_id, session_id, state_key). Scope chat requires chat_ref and scope session requires chat_ref NULL. |
| 008 | Deliveries UNIQUE (organization_id, webhook_id, external_event_id, attempt). |
| 009 | Templates UNIQUE (organization_id, name, locale). Stats UNIQUE (organization_id, session_id, bucket_start, direction, message_type). |
| 010 | Documents UNIQUE (organization_id, dataset_id, id). Chunks UNIQUE (organization_id, document_id, ordinal) and UNIQUE (organization_id, dataset_id, id). Session turns UNIQUE (organization_id, conversation_id, ordinal). |
| 011 | Nodes UNIQUE (organization_id, dataset_id, id), edge UNIQUE (organization_id, dataset_id, from_node_id, to_node_id, relation_type). Use idx_graph_edges_org_dataset_from (organization_id, dataset_id, from_node_id) and idx_graph_edges_org_dataset_to (organization_id, dataset_id, to_node_id) for later recursive traversal. Enforce optional graph-node source chunk dataset with a composite FK on (organization_id, dataset_id, source_chunk_id) to (organization_id, dataset_id, id). |

## Transaction and state rules

- **Messages.** Insert with ON CONFLICT (organization_id, channel, external_message_id) WHERE external_message_id IS NOT NULL DO NOTHING. Only the inserted row may advance last_message_at (use GREATEST) or enqueue buffer work. An older ACK cannot reduce state rank. UPDATE predicates scope by organization and channel and compare current rank; duplicate ACKs have no side effects.
- **Pipeline.** Lock the lead, validate destination in the same tenant, and update stage, append an event and insert required outbox row in one transaction. A no-op move appends nothing. Event identity supplies the outbox event key. Publish an invalidation only after commit.
- **Reservations.** Serialize by locking the scoped target. Before a new claim, expire the target's elapsed active hold using the database clock. An identical request key returns its original ID, state and expiry, including after expiry. Reuse of the same key for a different resource returns a conflict. New holds use configured TTL (test default 15 minutes). No late release can reset a stronger resource state. The feature validates data primitives; customer-facing workflows come later.
- **Buffer and outbox.** A claim picks ordered eligible rows with FOR UPDATE SKIP LOCKED, changes state and sets a new token and deadline in the same transaction. The buffer claims one conversation atomically using its row lock, then claims its eligible queued rows. Finish/release predicates match state, tenant, token and an unexpired lease. Reclaim matches expired state/deadline and clears the token. Record attempts and distinguish successful delivery from unconfirmed delivery. No workers or outbound delivery are enabled in this feature.
- **Sessions.** A session is valid only until the database-clock expiry and while membership is active and revoked_at is NULL. Role and organization resolve from the validated server session. On logout set revoked_at before closing streams for the session.
- **Derived vector data.** SQL stores source records and graph relationships. Index rebuilds consume canonical chunks. The later memory stage adds the pgvector or LanceDB adapter behind MemoryPort with one dimension per chosen embedding model. No vector table or Windows extension is needed to accept the schema of this feature.

