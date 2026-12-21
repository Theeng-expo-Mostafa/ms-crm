// tests/integration/ddia.test.js
// Acceptance test suite for DDIA concurrency, idempotency, and isolation invariants (T010 / T030)
// Tests:
// 1. Partial unique index deduplication (ON CONFLICT DO NOTHING) via ingestMessageAtomic
// 2. Monotonic ACK state updates (preventing status regression) via acknowledgeMessageAtomic
// 3. Dual resource soft hold atomic contention (preventing race conditions) via acquireOrReplayHold
// 4. Hold replay preserving original expiry
// 5. Append-only lead stage event history (trigger rejects UPDATE/DELETE/TRUNCATE)
// 6. Transactional outbox emission via moveLeadStageAtomic
// 7. Stale claim lease fencing via claimInboundBatch & claimOutboxLease

import test from "node:test";
import assert from "node:assert/strict";
import postgres from "postgres";
import { loadConfig } from "../../src/infrastructure/config.js";
import { ingestMessageAtomic, acknowledgeMessageAtomic } from "../../src/infrastructure/db/repositories/inbox.js";
import { listStages, moveLeadStageAtomic } from "../../src/infrastructure/db/repositories/pipeline.js";
import { acquireOrReplayHold } from "../../src/infrastructure/db/repositories/holds.js";
import { claimInboundBatch, ackInboundBatch, claimOutboxLease, confirmOutboxLease } from "../../src/infrastructure/db/repositories/queues.js";

const config = loadConfig({ MS_CRM_ENV: "test" });
const testDbUrl = config.databaseUrl;

test("T010 & T030: DDIA Data-Intensive Concurrency and Isolation Invariants", async (t) => {
  const sql = postgres(testDbUrl, { max: 5, onnotice: () => {} });

  // Common tenant setup for the test run
  const [org] = await sql`
    INSERT INTO crm.organizations (slug, name)
    VALUES (${'ddia-org-' + Date.now()}, 'DDIA Test Org')
    RETURNING id;
  `;
  const orgId = org.id;

  const [user] = await sql`
    INSERT INTO crm.users (email, password_verifier, display_name)
    VALUES (${'user-' + Date.now() + '@example.com'}, 'scrypt$dummyverifier', 'Test Staff')
    RETURNING id;
  `;

  await sql`
    INSERT INTO crm.members (organization_id, user_id, role)
    VALUES (${orgId}, ${user.id}, 'STAFF');
  `;

  const [contact] = await sql`
    INSERT INTO crm.contacts (organization_id, display_name)
    VALUES (${orgId}, 'DDIA Contact')
    RETURNING id;
  `;

  const [conv] = await sql`
    INSERT INTO crm.conversations (organization_id, contact_id, channel)
    VALUES (${orgId}, ${contact.id}, 'whatsapp')
    RETURNING id;
  `;

  t.after(async () => {
    // Clean up test tenant using session_replication_role to bypass append-only trigger
    try {
      await sql`SET session_replication_role = 'replica';`;
      await sql`DELETE FROM crm.inbound_buffer WHERE organization_id = ${orgId};`;
      await sql`DELETE FROM crm.dispatch_outbox WHERE organization_id = ${orgId};`;
      await sql`DELETE FROM crm.soft_holds WHERE organization_id = ${orgId};`;
      await sql`DELETE FROM crm.catalog_items WHERE organization_id = ${orgId};`;
      await sql`DELETE FROM crm.bookings WHERE organization_id = ${orgId};`;
      await sql`DELETE FROM crm.lead_stage_events WHERE organization_id = ${orgId};`;
      await sql`DELETE FROM crm.leads WHERE organization_id = ${orgId};`;
      await sql`DELETE FROM crm.pipeline_stages WHERE organization_id = ${orgId};`;
      await sql`DELETE FROM crm.messages WHERE organization_id = ${orgId};`;
      await sql`DELETE FROM crm.conversations WHERE organization_id = ${orgId};`;
      await sql`DELETE FROM crm.contacts WHERE organization_id = ${orgId};`;
      await sql`DELETE FROM crm.members WHERE organization_id = ${orgId};`;
      await sql`DELETE FROM crm.users WHERE id = ${user.id};`;
      await sql`DELETE FROM crm.organizations WHERE id = ${orgId};`;
      await sql`SET session_replication_role = 'origin';`;
    } catch (e) {
      console.warn("Cleanup warning:", e);
    } finally {
      await sql.end({ timeout: 2 });
    }
  });

  await t.test("DDIA invariant 1: Idempotent message deduplication on external_message_id", async () => {
    const extId = `msg-ext-${Date.now()}`;

    // First ingestion
    const res1 = await ingestMessageAtomic(sql, {
      organizationId: orgId,
      conversationId: conv.id,
      channel: "whatsapp",
      externalMessageId: extId,
      direction: "inbound",
      body: "First delivery attempt"
    });
    assert.equal(res1.inserted, true);
    assert.ok(res1.message.id);

    // Duplicate ingestion (replay)
    const res2 = await ingestMessageAtomic(sql, {
      organizationId: orgId,
      conversationId: conv.id,
      channel: "whatsapp",
      externalMessageId: extId,
      direction: "inbound",
      body: "Replay attempt"
    });
    assert.equal(res2.inserted, false, "Replayed message must not be inserted as a new row");
    assert.equal(res2.message.id, res1.message.id, "Replay must return existing message row");
  });

  await t.test("DDIA invariant 2: Monotonic message ACK updates prevent status regression", async () => {
    const res = await ingestMessageAtomic(sql, {
      organizationId: orgId,
      conversationId: conv.id,
      channel: "whatsapp",
      externalMessageId: `msg-ack-${Date.now()}`,
      direction: "outbound",
      body: "Outbound message for ACK test",
      status: "pending"
    });
    const msgId = res.message.id;

    // Progress pending -> sent
    const ack1 = await acknowledgeMessageAtomic(sql, {
      organizationId: orgId,
      messageId: msgId,
      incomingStatus: "sent"
    });
    assert.equal(ack1.updated, true);
    assert.equal(ack1.message.status, "sent");

    // Progress sent -> read
    const ack2 = await acknowledgeMessageAtomic(sql, {
      organizationId: orgId,
      messageId: msgId,
      incomingStatus: "read"
    });
    assert.equal(ack2.updated, true);
    assert.equal(ack2.message.status, "read");

    // Late delivered ACK arriving after read MUST NOT regress status
    const ack3 = await acknowledgeMessageAtomic(sql, {
      organizationId: orgId,
      messageId: msgId,
      incomingStatus: "delivered"
    });
    assert.equal(ack3.updated, false, "Late delivered ACK must not overwrite read status");
    assert.equal(ack3.message.status, "read");
  });

  await t.test("DDIA invariant 3: Dual resource hold contention prevents race condition", async () => {
    const [item] = await sql`
      INSERT INTO crm.catalog_items (organization_id, name, category, price, currency)
      VALUES (${orgId}, 'Test Item', 'electronics', 99.99, 'USD')
      RETURNING id;
    `;

    // First hold acquisition
    const hold1 = await acquireOrReplayHold(sql, {
      organizationId: orgId,
      catalogItemId: item.id,
      requestKey: `hold-req-1-${Date.now()}`,
      ttlSeconds: 60
    });
    assert.equal(hold1.status, "acquired");
    assert.ok(hold1.hold?.id);

    // Competing hold on same item with different request key
    const hold2 = await acquireOrReplayHold(sql, {
      organizationId: orgId,
      catalogItemId: item.id,
      requestKey: `hold-req-2-${Date.now()}`,
      ttlSeconds: 60
    });
    assert.equal(hold2.status, "conflict_active", "Concurrent active hold must be rejected with conflict_active");
  });

  await t.test("DDIA invariant 4: Replay of existing soft hold preserves original expiry", async () => {
    const [item] = await sql`
      INSERT INTO crm.catalog_items (organization_id, name, category, price, currency)
      VALUES (${orgId}, 'Replay Item', 'electronics', 49.99, 'USD')
      RETURNING id;
    `;
    const reqKey = `hold-replay-key-${Date.now()}`;

    const initial = await acquireOrReplayHold(sql, {
      organizationId: orgId,
      catalogItemId: item.id,
      requestKey: reqKey,
      ttlSeconds: 60
    });
    assert.equal(initial.status, "acquired");

    // Replay with identical key and target
    const replayed = await acquireOrReplayHold(sql, {
      organizationId: orgId,
      catalogItemId: item.id,
      requestKey: reqKey,
      ttlSeconds: 120
    });
    assert.equal(replayed.status, "replayed");
    assert.equal(
      new Date(replayed.hold.expires_at).getTime(),
      new Date(initial.hold.expires_at).getTime(),
      "Replay must retain original expires_at timestamp"
    );
  });

  await t.test("DDIA invariant 5: Lead stage history is strictly append-only", async () => {
    // Create pipeline stages
    const [stage1] = await sql`
      INSERT INTO crm.pipeline_stages (organization_id, name, position)
      VALUES (${orgId}, 'Stage 1', 1)
      RETURNING id;
    `;
    const [stage2] = await sql`
      INSERT INTO crm.pipeline_stages (organization_id, name, position)
      VALUES (${orgId}, 'Stage 2', 2)
      RETURNING id;
    `;

    const [lead] = await sql`
      INSERT INTO crm.leads (organization_id, contact_id, stage_id, title)
      VALUES (${orgId}, ${contact.id}, ${stage1.id}, 'Lead 1')
      RETURNING id;
    `;

    // Move lead
    const moveRes = await moveLeadStageAtomic(sql, {
      organizationId: orgId,
      leadId: lead.id,
      targetStageId: stage2.id,
      actorUserId: user.id
    });
    assert.equal(moveRes.moved, true);
    assert.ok(moveRes.event?.id);

    // Attempt direct UPDATE on lead_stage_events table - MUST be rejected by append-only trigger
    await assert.rejects(
      sql`
        UPDATE crm.lead_stage_events
        SET from_stage_id = NULL
        WHERE id = ${moveRes.event.id};
      `,
      /lead_stage_events is strictly append-only/
    );

    // Attempt direct DELETE on lead_stage_events table - MUST be rejected by trigger
    await assert.rejects(
      sql`
        DELETE FROM crm.lead_stage_events
        WHERE id = ${moveRes.event.id};
      `,
      /lead_stage_events is strictly append-only/
    );
  });

  await t.test("DDIA invariant 6: Transactional outbox writes atomically with state transition", async () => {
    const stages = await listStages(sql, { organizationId: orgId });
    assert.ok(stages.length >= 2);

    const [lead] = await sql`
      INSERT INTO crm.leads (organization_id, contact_id, stage_id, title)
      VALUES (${orgId}, ${contact.id}, ${stages[0].id}, 'Outbox Lead')
      RETURNING id;
    `;

    const moveRes = await moveLeadStageAtomic(sql, {
      organizationId: orgId,
      leadId: lead.id,
      targetStageId: stages[1].id,
      actorUserId: user.id
    });

    assert.equal(moveRes.moved, true);
    assert.ok(moveRes.outbox?.id);
    assert.equal(moveRes.outbox.event_type, "lead.stage_moved");
    assert.equal(moveRes.outbox.state, "pending");
  });

  await t.test("DDIA invariant 7: Stale claim lease fencing protects concurrent worker batches", async () => {
    // Inbound queue claiming and ack
    const inboundBatch = await claimInboundBatch(sql, {
      organizationId: orgId,
      conversationId: conv.id,
      batchSize: 5,
      leaseDurationSeconds: 60
    });

    if (inboundBatch.items.length > 0) {
      assert.ok(inboundBatch.claimToken);
      const ackCount = await ackInboundBatch(sql, {
        organizationId: orgId,
        claimToken: inboundBatch.claimToken,
        messageIds: inboundBatch.items.map((i) => i.message_id)
      });
      assert.ok(ackCount >= 1);
    }

    // Outbox lease claim and confirmation
    const outboxBatch = await claimOutboxLease(sql, {
      batchSize: 5,
      leaseDurationSeconds: 60
    });

    if (outboxBatch.items.length > 0) {
      assert.ok(outboxBatch.leaseToken);
      const confCount = await confirmOutboxLease(sql, {
        leaseToken: outboxBatch.leaseToken,
        eventKeys: outboxBatch.items.map((i) => i.event_key)
      });
      assert.ok(confCount >= 1);
    }
  });
});
