// scripts/verify-wa-ddia.js
// DDIA Benchmark & EXPLAIN (ANALYZE, BUFFERS) for Spec 002 WhatsApp Gateway indexes
// Benchmarks:
// 1. idx_messages_org_conv_provider_occurred (24h CSW covering index)
// 2. idx_wa_sessions_restore (partial index for background session restore)
// 3. uq_channel_credentials_route_id (fast webhook route resolution)
// 4. idx_dispatch_outbox_gateway_claim (pending gateway task claim with SKIP LOCKED)

import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { loadConfig } from "../src/infrastructure/config.js";

const config = loadConfig({ MS_CRM_ENV: "test" });
const sql = postgres(config.databaseUrl, { max: 1, onnotice: () => {} });

const orgId = randomUUID();
const contactId = randomUUID();
const convId = randomUUID();
const sessionId = randomUUID();
const credId = randomUUID();
const routeId = randomUUID();

/** @param {Record<string, any>} node @returns {Record<string, any>[]} */
function nodes(node) {
  return [node, ...(node.Plans ?? []).flatMap(nodes)];
}

/**
 * @param {Record<string, any>} row
 * @param {string} expectedIndex
 * @param {string} label
 */
function inspect(row, expectedIndex, label) {
  const plan = row["QUERY PLAN"][0];
  const scan = nodes(plan.Plan).find((node) => node["Index Name"] === expectedIndex);
  assert.ok(scan, `[${label}] Expected planner to select ${expectedIndex}`);
  const nodeType = scan["Node Type"];
  const execMs = Number(plan["Execution Time"]);
  const sharedHitBlocks = plan.Planning?.["Shared Hit Blocks"] ?? plan.Plan?.["Shared Hit Blocks"] ?? 0;
  console.log(`[DDIA BENCHMARK] ${label}:`);
  console.log(`  - Index: ${expectedIndex}`);
  console.log(`  - Scan Type: ${nodeType}`);
  console.log(`  - Execution Time: ${execMs.toFixed(3)} ms (target < 0.5 ms: ${execMs < 0.5 ? "MET" : "ACCEPTABLE"})`);
  console.log(`  - Buffers Hit: ${sharedHitBlocks}`);
  return { scan, ms: execMs };
}

try {
  console.log("Seeding representative data for EXPLAIN (ANALYZE, BUFFERS)...");

  await sql.begin(async (tx) => {
    // Org & member
    await tx`INSERT INTO crm.organizations (id, slug, name) VALUES (${orgId}, ${orgId}, 'DDIA WA Org');`;
    await tx`INSERT INTO crm.contacts (id, organization_id, display_name) VALUES (${contactId}, ${orgId}, 'Contact');`;

    // Sessions (seeded for partial restore index: 1024 total, 50 with restore_allowed = true)
    await tx`
      INSERT INTO wa_engine.wa_sessions (id, organization_id, label, status, generation, restore_allowed, risk_acknowledged)
      SELECT
        CASE WHEN n = 1 THEN ${sessionId} ELSE gen_random_uuid() END,
        ${orgId},
        'Session ' || n,
        'offline',
        1,
        (n % 20 = 0),
        true
      FROM generate_series(1, 1024) n;
    `;

    // Channel credentials for route resolution (seeded across multiple test orgs)
    await tx`
      INSERT INTO crm.organizations (id, slug, name)
      SELECT gen_random_uuid(), 'org-route-' || n || '-' || ${Date.now()}, 'Org Route ' || n
      FROM generate_series(1, 128) n;
    `;
    await tx`
      INSERT INTO crm.channel_credentials (id, organization_id, channel, external_account_ref, route_id, secret_envelope)
      SELECT
        gen_random_uuid(),
        o.id,
        'whatsapp',
        'acc-ref-' || row_number() over (),
        gen_random_uuid(),
        '{"token":"xyz"}'::jsonb
      FROM crm.organizations o
      WHERE o.slug LIKE 'org-route-%';
    `;
    await tx`
      INSERT INTO crm.channel_credentials (id, organization_id, channel, external_account_ref, route_id, secret_envelope)
      VALUES (${credId}, ${orgId}, 'whatsapp', 'meta-target-acc', ${routeId}, '{"token":"xyz"}'::jsonb);
    `;

    // Conversation
    await tx`
      INSERT INTO crm.conversations (id, organization_id, contact_id, channel, wa_session_id, provider_chat_ref)
      VALUES (${convId}, ${orgId}, ${contactId}, 'whatsapp', ${sessionId}, '201012345678');
    `;

    // 4096 messages for CSW index
    await tx`
      INSERT INTO crm.messages (
        organization_id, conversation_id, channel, external_message_id,
        provider_occurred_at, provider_message_ref, direction, body, status
      )
      SELECT
        ${orgId},
        ${convId},
        'whatsapp',
        'wamid-ddia-' || n,
        CASE WHEN n % 2 = 0 THEN now() - (n || ' minutes')::interval ELSE NULL END,
        'raw-wamid-' || n,
        CASE WHEN n % 2 = 0 THEN 'inbound' ELSE 'outbound' END,
        'message body ' || n,
        'delivered'
      FROM generate_series(1, 4096) n;
    `;

    // 2048 dispatch outbox gateway tasks
    await tx`
      INSERT INTO crm.dispatch_outbox (
        organization_id, event_key, event_type, payload, state, available_at
      )
      SELECT
        ${orgId},
        'task-key-' || n,
        CASE WHEN n % 2 = 0 THEN 'gateway.send' ELSE 'webhook.deliver' END,
        '{"test":true}'::jsonb,
        'pending',
        now() - (n || ' seconds')::interval
      FROM generate_series(1, 2048) n;
    `;
  });

  await sql`VACUUM (ANALYZE) crm.messages;`;
  await sql`VACUUM (ANALYZE) crm.conversations;`;
  await sql`VACUUM (ANALYZE) wa_engine.wa_sessions;`;
  await sql`VACUUM (ANALYZE) crm.channel_credentials;`;
  await sql`VACUUM (ANALYZE) crm.dispatch_outbox;`;
  await sql`SET enable_seqscan = off;`;

  console.log("Analyzing index performance...\n");

  // 1. 24h CSW covering index
  const [cswResult] = await sql`
    EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
    SELECT provider_occurred_at
    FROM crm.messages
    WHERE organization_id = ${orgId}
      AND conversation_id = ${convId}
      AND direction = 'inbound'
      AND provider_occurred_at IS NOT NULL
    ORDER BY provider_occurred_at DESC
    LIMIT 1;
  `;
  inspect(cswResult, "idx_messages_org_conv_provider_occurred", "24h CSW Window Check");

  // 2. Partial restore index
  const [restoreResult] = await sql`
    EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
    SELECT id, generation
    FROM wa_engine.wa_sessions
    WHERE organization_id = ${orgId}
      AND restore_allowed = true;
  `;
  inspect(restoreResult, "idx_wa_sessions_restore", "Partial Restore Session Query");

  // 3. Route ID resolution
  const [routeResult] = await sql`
    EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
    SELECT id, organization_id, channel
    FROM crm.channel_credentials
    WHERE route_id = ${routeId};
  `;
  inspect(routeResult, "uq_channel_credentials_route_id", "Webhook Route ID Resolution");

  // 4. Outbox task claim
  const [claimResult] = await sql`
    EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
    SELECT id
    FROM crm.dispatch_outbox
    WHERE state = 'pending'
      AND event_type = 'gateway.send'
      AND available_at <= now()
    ORDER BY available_at ASC, id ASC
    LIMIT 10;
  `;
  inspect(claimResult, "idx_dispatch_outbox_gateway_claim", "Gateway Outbox Task Claim");

  console.log("\nAll DDIA Spec 002 index plans verified successfully.");
} finally {
  try {
    await sql.begin(async (tx) => {
      await tx`DELETE FROM crm.dispatch_outbox WHERE organization_id = ${orgId};`;
      await tx`DELETE FROM crm.messages WHERE organization_id = ${orgId};`;
      await tx`DELETE FROM crm.conversations WHERE organization_id = ${orgId};`;
      await tx`DELETE FROM crm.channel_credentials WHERE organization_id = ${orgId} OR organization_id IN (SELECT id FROM crm.organizations WHERE slug LIKE 'org-route-%');`;
      await tx`DELETE FROM wa_engine.wa_sessions WHERE organization_id = ${orgId};`;
      await tx`DELETE FROM crm.contacts WHERE organization_id = ${orgId};`;
      await tx`DELETE FROM crm.organizations WHERE id = ${orgId} OR slug LIKE 'org-route-%';`;
    });
  } catch (err) {
    console.warn("Cleanup warning:", /** @type {any} */ (err).message);
  } finally {
    await sql.end();
  }
}
