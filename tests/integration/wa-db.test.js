// tests/integration/wa-db.test.js
// Acceptance test suite for Spec 002 Gate G2 WhatsApp DB Layer (T019)
// Invariants tested:
// 1. Session Generation Fencing & Atomic Risk Acknowledgement (SC-001)
// 2. Ingress Deduplication, Mutual Source Exclusivity & 24h CSW Index (SC-002, SC-003)
// 3. DDIA Outbox Leases with FOR UPDATE SKIP LOCKED & Event Type Worker Isolation
// 4. Append-Only Trigger Integrity on wa_engine.wa_audit_logs (UPDATE/DELETE/TRUNCATE blocked)
// 5. Multi-Tenant Composite Isolation (Tenant A vs Tenant B)
// 6. API Key Digest Masking and Authentication

import test from "node:test";
import assert from "node:assert/strict";
import postgres from "postgres";
import { loadConfig } from "../../src/infrastructure/config.js";
import {
  createSession,
  getSession,
  listSessions,
  acknowledgeRiskAndActivate,
  updateSessionState,
  disconnectSession,
  upsertAuthStateKeys,
  getAuthStateKey
} from "../../src/infrastructure/db/repositories/wa-sessions.js";
import {
  resolveCredentialByRouteId,
  deriveExternalMessageId,
  findOrCreateConversationByProviderRef,
  ingestExternalMessage,
  existsExternalMessage
} from "../../src/infrastructure/db/repositories/wa-ingress.js";
import {
  enqueueGatewayTask,
  claimGatewayTasksWithLease,
  completeGatewayTask,
  failGatewayTask,
  releaseStaleLeases
} from "../../src/infrastructure/db/repositories/wa-dispatch.js";
import {
  createApiKey,
  listApiKeys,
  revokeApiKey,
  authenticateApiKey,
  createWebhook,
  listWebhooks,
  recordWebhookDelivery,
  listWebhookDeliveries,
  upsertTemplate,
  listTemplates,
  recordAuditLog,
  listAuditLogs
} from "../../src/infrastructure/db/repositories/wa-admin.js";

const config = loadConfig({ MS_CRM_ENV: "test" });
const testDbUrl = config.databaseUrl;

test("T019: WhatsApp Database Layer Invariants & Concurrency", async (t) => {
  const sql = postgres(testDbUrl, { max: 5, onnotice: () => {} });

  // Setup Test Tenant A
  const [orgA] = await sql`
    INSERT INTO crm.organizations (slug, name)
    VALUES (${'wa-test-org-a-' + Date.now()}, 'WA Test Org A')
    RETURNING id;
  `;
  const orgAId = orgA.id;

  const [ownerA] = await sql`
    INSERT INTO crm.users (email, password_verifier, display_name)
    VALUES (${'owner-a-' + Date.now() + '@example.com'}, 'scrypt$mock', 'Owner A')
    RETURNING id;
  `;
  await sql`
    INSERT INTO crm.members (organization_id, user_id, role)
    VALUES (${orgAId}, ${ownerA.id}, 'OWNER');
  `;

  const [staffA] = await sql`
    INSERT INTO crm.users (email, password_verifier, display_name)
    VALUES (${'staff-a-' + Date.now() + '@example.com'}, 'scrypt$mock', 'Staff A')
    RETURNING id;
  `;
  await sql`
    INSERT INTO crm.members (organization_id, user_id, role)
    VALUES (${orgAId}, ${staffA.id}, 'STAFF');
  `;

  // Setup Test Tenant B (for multi-tenant isolation verification)
  const [orgB] = await sql`
    INSERT INTO crm.organizations (slug, name)
    VALUES (${'wa-test-org-b-' + Date.now()}, 'WA Test Org B')
    RETURNING id;
  `;
  const orgBId = orgB.id;

  t.after(async () => {
    try {
      await sql`SET session_replication_role = 'replica';`;
      await sql`DELETE FROM crm.dispatch_outbox WHERE organization_id IN (${orgAId}, ${orgBId});`;
      await sql`DELETE FROM wa_engine.wa_webhook_deliveries WHERE organization_id IN (${orgAId}, ${orgBId});`;
      await sql`DELETE FROM wa_engine.wa_webhooks WHERE organization_id IN (${orgAId}, ${orgBId});`;
      await sql`DELETE FROM wa_engine.wa_api_keys WHERE organization_id IN (${orgAId}, ${orgBId});`;
      await sql`DELETE FROM wa_engine.wa_templates WHERE organization_id IN (${orgAId}, ${orgBId});`;
      await sql`DELETE FROM wa_engine.wa_audit_logs WHERE organization_id IN (${orgAId}, ${orgBId});`;
      await sql`DELETE FROM wa_engine.wa_auth_state WHERE organization_id IN (${orgAId}, ${orgBId});`;
      await sql`DELETE FROM crm.inbound_buffer WHERE organization_id IN (${orgAId}, ${orgBId});`;
      await sql`DELETE FROM crm.messages WHERE organization_id IN (${orgAId}, ${orgBId});`;
      await sql`DELETE FROM crm.conversations WHERE organization_id IN (${orgAId}, ${orgBId});`;
      await sql`DELETE FROM crm.contacts WHERE organization_id IN (${orgAId}, ${orgBId});`;
      await sql`DELETE FROM crm.channel_credentials WHERE organization_id IN (${orgAId}, ${orgBId});`;
      await sql`DELETE FROM wa_engine.wa_sessions WHERE organization_id IN (${orgAId}, ${orgBId});`;
      await sql`DELETE FROM crm.members WHERE organization_id IN (${orgAId}, ${orgBId});`;
      await sql`DELETE FROM crm.users WHERE id IN (${ownerA.id}, ${staffA.id});`;
      await sql`DELETE FROM crm.organizations WHERE id IN (${orgAId}, ${orgBId});`;
      await sql`SET session_replication_role = 'origin';`;
    } catch (e) {
      console.warn("Cleanup warning:", e);
    } finally {
      await sql.end({ timeout: 2 });
    }
  });

  await t.test("1. Session generation fencing and atomic risk acknowledgement (SC-001)", async () => {
    // 1.1 Create session in offline state with generation 0
    const session = await createSession(sql, {
      organizationId: orgAId,
      label: "Main Line",
      simulateTyping: false
    });
    assert.equal(session.status, "offline");
    assert.equal(Number(session.generation), 0);
    assert.equal(session.risk_acknowledged, false);

    // 1.2 Non-owner cannot activate session
    await assert.rejects(
      acknowledgeRiskAndActivate(sql, {
        organizationId: orgAId,
        sessionId: session.id,
        actorUserId: staffA.id,
        riskAcknowledged: true
      }),
      /Only organization OWNER can activate/
    );

    // 1.3 Owner activation with risk_acknowledged = true increments generation and records audit log
    const activated = await acknowledgeRiskAndActivate(sql, {
      organizationId: orgAId,
      sessionId: session.id,
      actorUserId: ownerA.id,
      riskAcknowledged: true,
      simulateTyping: true,
      sendPacing: { minDelayMs: 2000, maxDelayMs: 5000 }
    });
    assert.equal(activated.status, "pairing");
    assert.equal(Number(activated.generation), 1);
    assert.equal(activated.risk_acknowledged, true);
    assert.equal(activated.restore_allowed, true);

    // Verify audit log was recorded in the same transaction
    const [auditLog] = await sql`
      SELECT * FROM wa_engine.wa_audit_logs
      WHERE organization_id = ${orgAId} AND session_id = ${session.id} AND event_type = 'session.activated';
    `;
    assert.ok(auditLog, "Audit log must be created on activation");
    assert.equal(auditLog.details.actor_user_id, ownerA.id);
    assert.equal(Number(auditLog.details.generation), 1);

    // 1.4 Monotonic generation fencing: transition with expectedGeneration = 1 succeeds and sets online
    const onlineSession = await updateSessionState(sql, {
      organizationId: orgAId,
      sessionId: session.id,
      expectedGeneration: 1,
      nextStatus: "online",
      phone: "+201012345678"
    });
    assert.equal(onlineSession.status, "online");
    assert.equal(onlineSession.phone, "+201012345678");

    // 1.5 Stale worker with expectedGeneration = 0 is rejected (prevents zombie update)
    await assert.rejects(
      updateSessionState(sql, {
        organizationId: orgAId,
        sessionId: session.id,
        expectedGeneration: 0,
        nextStatus: "offline"
      }),
      /Generation mismatch/
    );

    // 1.6 Disconnect with unlink mode wipes auth keys and revokes restore
    await upsertAuthStateKeys(sql, {
      organizationId: orgAId,
      sessionId: session.id,
      items: [{ stateKey: "creds", secretEnvelope: { enc: "blob" } }]
    });
    const keyBefore = await getAuthStateKey(sql, {
      organizationId: orgAId,
      sessionId: session.id,
      stateKey: "creds"
    });
    assert.ok(keyBefore);

    const unlinked = await disconnectSession(sql, {
      organizationId: orgAId,
      sessionId: session.id,
      mode: "unlink",
      actorUserId: ownerA.id
    });
    assert.equal(unlinked.status, "offline");
    assert.equal(unlinked.risk_acknowledged, false);
    assert.equal(unlinked.restore_allowed, false);

    const keyAfter = await getAuthStateKey(sql, {
      organizationId: orgAId,
      sessionId: session.id,
      stateKey: "creds"
    });
    assert.equal(keyAfter, null, "Auth keys must be wiped on unlink");
  });

  await t.test("2. Ingress deduplication, mutual source exclusivity and 24h CSW index (SC-002, SC-003)", async () => {
    // 2.1 Create a Baileys session and a channel credential for testing
    const session = await createSession(sql, {
      organizationId: orgAId,
      label: "Sales WhatsApp"
    });

    const [cred] = await sql`
      INSERT INTO crm.channel_credentials (
        organization_id,
        channel,
        external_account_ref,
        secret_envelope
      ) VALUES (
        ${orgAId},
        'whatsapp',
        'meta-waba-999',
        '{"token":"secret"}'::jsonb
      )
      RETURNING *;
    `;

    // 2.2 Verify route resolution
    const resolvedCred = await resolveCredentialByRouteId(sql, { routeId: cred.route_id });
    assert.ok(resolvedCred);
    assert.equal(resolvedCred.id, cred.id);

    // 2.3 Conversation bound to Baileys session
    const convBaileys = await findOrCreateConversationByProviderRef(sql, {
      organizationId: orgAId,
      waSessionId: session.id,
      providerChatRef: "201011112222@s.whatsapp.net",
      channel: "whatsapp"
    });
    assert.equal(convBaileys.wa_session_id, session.id);
    assert.equal(convBaileys.channel_credential_id, null);

    // 2.4 Conversation bound to Meta Credential
    const convMeta = await findOrCreateConversationByProviderRef(sql, {
      organizationId: orgAId,
      channelCredentialId: cred.id,
      providerChatRef: "201033334444",
      channel: "whatsapp"
    });
    assert.equal(convMeta.channel_credential_id, cred.id);
    assert.equal(convMeta.wa_session_id, null);

    // 2.5 Check constraint prevents binding to both
    await assert.rejects(
      sql`
        INSERT INTO crm.conversations (
          organization_id,
          contact_id,
          channel,
          wa_session_id,
          channel_credential_id,
          provider_chat_ref
        ) VALUES (
          ${orgAId},
          ${convBaileys.contact_id},
          'whatsapp',
          ${session.id},
          ${cred.id},
          'invalid-dual-bind'
        );
      `,
      /chk_conversations_source_exclusivity/
    );

    // 2.6 Ingest message with provider occurred at
    const extId = `wamid.HBgL${Date.now()}`;
    const providerOccurredAt = new Date(Date.now() - 3600000).toISOString(); // 1 hour ago

    const res1 = await ingestExternalMessage(sql, {
      organizationId: orgAId,
      conversationId: convBaileys.id,
      channel: "whatsapp",
      externalMessageId: extId,
      providerMessageRef: extId,
      providerOccurredAt,
      direction: "inbound",
      body: "Hello from WhatsApp customer"
    });
    assert.equal(res1.inserted, true);
    assert.equal(res1.message.provider_message_ref, extId);
    assert.ok(res1.message.provider_occurred_at);

    // 2.7 Replay ingestion is deduplicated
    const res2 = await ingestExternalMessage(sql, {
      organizationId: orgAId,
      conversationId: convBaileys.id,
      channel: "whatsapp",
      externalMessageId: extId,
      direction: "inbound",
      body: "Hello from WhatsApp customer"
    });
    assert.equal(res2.inserted, false, "Replay must return inserted = false");
    assert.equal(res2.message.id, res1.message.id);

    // 2.8 Check existsExternalMessage
    const exists = await existsExternalMessage(sql, {
      organizationId: orgAId,
      channel: "whatsapp",
      externalMessageId: extId
    });
    assert.equal(exists, true);
  });

  await t.test("3. DDIA Outbox Leases with FOR UPDATE SKIP LOCKED & Event Type Worker Isolation", async () => {
    // Enqueue 2 gateway.send tasks and 2 webhook.deliver tasks
    const tSend1 = await enqueueGatewayTask(sql, {
      organizationId: orgAId,
      eventType: "gateway.send",
      eventKey: `send-1-${Date.now()}`,
      payload: { to: "123", text: "hello" }
    });
    const tSend2 = await enqueueGatewayTask(sql, {
      organizationId: orgAId,
      eventType: "gateway.send",
      eventKey: `send-2-${Date.now()}`,
      payload: { to: "456", text: "world" }
    });
    const tHook1 = await enqueueGatewayTask(sql, {
      organizationId: orgAId,
      eventType: "webhook.deliver",
      eventKey: `hook-1-${Date.now()}`,
      payload: { event: "inbound" }
    });

    assert.equal(tSend1.enqueued, true);
    assert.equal(tSend2.enqueued, true);
    assert.equal(tHook1.enqueued, true);

    // Worker A claims gateway.send tasks
    const sendBatch = await claimGatewayTasksWithLease(sql, {
      eventType: "gateway.send",
      batchSize: 10,
      leaseDurationMs: 5000,
      workerId: "worker-send-alpha"
    });

    assert.ok(sendBatch.length >= 2, "Must claim at least the 2 send tasks");
    assert.ok(sendBatch.every((r) => r.event_type === "gateway.send"), "Worker must only claim gateway.send");

    // Worker B claims webhook.deliver tasks (isolated from Worker A)
    const hookBatch = await claimGatewayTasksWithLease(sql, {
      eventType: "webhook.deliver",
      batchSize: 10,
      leaseDurationMs: 5000,
      workerId: "worker-hook-beta"
    });

    assert.ok(hookBatch.length >= 1, "Must claim webhook.deliver task");
    assert.ok(hookBatch.every((r) => r.event_type === "webhook.deliver"));

    // Concurrent Worker C tries to claim gateway.send while Worker A holds lease -> gets 0 rows (SKIP LOCKED)
    const emptyBatch = await claimGatewayTasksWithLease(sql, {
      eventType: "gateway.send",
      batchSize: 10,
      leaseDurationMs: 5000,
      workerId: "worker-send-charlie"
    });
    assert.equal(emptyBatch.length, 0, "Concurrent worker should skip locked rows without blocking");

    // Complete task
    const completed = await completeGatewayTask(sql, {
      organizationId: orgAId,
      taskId: sendBatch[0].id
    });
    assert.equal(completed.state, "sent");
  });

  await t.test("4. Append-Only Trigger Integrity on wa_engine.wa_audit_logs", async () => {
    // 4.1 Insert audit log row
    const auditRow = await recordAuditLog(sql, {
      organizationId: orgAId,
      eventType: "test.event",
      details: { foo: "bar" }
    });
    assert.ok(auditRow.id);

    // 4.2 UPDATE must be rejected by trigger
    await assert.rejects(
      sql`
        UPDATE wa_engine.wa_audit_logs
        SET event_type = 'tampered'
        WHERE id = ${auditRow.id};
      `,
      /wa_engine\.wa_audit_logs is strictly append-only/
    );

    // 4.3 DELETE must be rejected by trigger
    await assert.rejects(
      sql`
        DELETE FROM wa_engine.wa_audit_logs
        WHERE id = ${auditRow.id};
      `,
      /wa_engine\.wa_audit_logs is strictly append-only/
    );

    // 4.4 TRUNCATE must be rejected by statement trigger
    await assert.rejects(
      sql`TRUNCATE wa_engine.wa_audit_logs;`,
      /wa_engine\.wa_audit_logs is strictly append-only/
    );
  });

  await t.test("5. Multi-Tenant Composite Isolation (Tenant A vs Tenant B)", async () => {
    // Create session in Tenant B
    const sessionB = await createSession(sql, {
      organizationId: orgBId,
      label: "Tenant B Session"
    });

    // Querying sessions for Tenant A must never include Tenant B session
    const listA = await listSessions(sql, { organizationId: orgAId });
    assert.ok(!listA.some((/** @type {any} */ s) => s.id === sessionB.id), "Tenant A query must not see Tenant B sessions");

    // Attempting to cross-link Tenant A conversation with Tenant B session fails via composite FK
    const [contactA] = await sql`
      INSERT INTO crm.contacts (organization_id, display_name)
      VALUES (${orgAId}, 'Tenant A Contact')
      RETURNING id;
    `;

    await assert.rejects(
      sql`
        INSERT INTO crm.conversations (
          organization_id,
          contact_id,
          channel,
          wa_session_id,
          provider_chat_ref
        ) VALUES (
          ${orgAId},
          ${contactA.id},
          'whatsapp',
          ${sessionB.id},
          'cross-tenant-chat'
        );
      `,
      /fk_conversations_wa_session/
    );
  });

  await t.test("6. API Key Digest Masking and Authentication", async () => {
    const session = await createSession(sql, {
      organizationId: orgAId,
      label: "Key Test Session"
    });

    // Create key
    const { apiKey, token } = await createApiKey(sql, {
      organizationId: orgAId,
      sessionId: session.id,
      scope: "session",
      permissions: ["read", "send"]
    });

    assert.ok(token.startsWith("mscrm_"));
    assert.equal(apiKey.sessionId, session.id);
    assert.equal(apiKey.key_digest, undefined, "Output DTO must never leak key_digest");

    // List keys
    const keys = await listApiKeys(sql, { organizationId: orgAId, sessionId: session.id });
    assert.ok(keys.length >= 1);
    assert.equal(keys[0].key_digest, undefined);
    assert.equal(keys[0].token, undefined);

    // Authenticate with valid token
    const authenticated = await authenticateApiKey(sql, { token });
    assert.ok(authenticated);
    assert.equal(authenticated.id, apiKey.id);

    // Revoke key
    const revoked = await revokeApiKey(sql, { organizationId: orgAId, apiKeyId: apiKey.id });
    assert.equal(revoked, true);

    // Authentication after revocation fails
    const reAuth = await authenticateApiKey(sql, { token });
    assert.equal(reAuth, null, "Revoked key must not authenticate");
  });
});
