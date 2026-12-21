// tests/integration/wa-http.test.js
// Acceptance test suite for Spec 002 Gate G3 WhatsApp Gateway HTTP Routes (T037)
// Invariants tested:
// 1. Dashboard metrics endpoint (/api/wa/dashboard)
// 2. Session lifecycle, OWNER gating, and pairing challenge (/api/wa/sessions)
// 3. Provider challenge verification & durable webhook event ingestion (/hooks/providers/*)
// 4. Send policy evaluation and idempotency-guarded message dispatch (/api/wa/chats/*)
// 5. Scoped Bearer API key authentication & chat isolation (/api/wa-integrations/*)
// 6. SSRF defense and HMAC-SHA256 signature verification in outbound webhook delivery

import test from "node:test";
import assert from "node:assert/strict";
import postgres from "postgres";
import { loadConfig } from "../../src/infrastructure/config.js";
import { createApp } from "../../src/infrastructure/http/app.js";
import { EventsBus } from "../../src/infrastructure/http/events-bus.js";
import { hashPassword } from "../../src/infrastructure/crypto/passwords.js";
import { deliverWebhook, signWebhookPayload, isForbiddenHost } from "../../src/infrastructure/channels/webhook-delivery.js";
import { createBaileysEngine } from "../../src/infrastructure/channels/baileys-engine.js";

const config = loadConfig({ MS_CRM_ENV: "test" });
const sql = postgres(config.databaseUrl, { max: 5, onnotice: () => {} });
const eventsBus = new EventsBus();
const whatsappPort = createBaileysEngine({
  sql,
  loader: async () => ({
    makeWASocket: () => ({
      ev: { on: () => {} },
      end: () => {}
    })
  }),
  publishEvent: (orgId, ev, data) => eventsBus.publish(orgId, ev, data)
});
const app = createApp({ sql, config, eventsBus, whatsappPort });

test("T037 [Integration]: WhatsApp Gateway HTTP Routes & Security Matrix", async (t) => {
  // 1. Setup Tenant A with OWNER
  const slugA = `wa-http-org-${Date.now()}`;
  const [orgA] = await sql`
    INSERT INTO crm.organizations (slug, name)
    VALUES (${slugA}, 'WA HTTP Tenant')
    RETURNING id, slug;
  `;
  const orgAId = orgA.id;

  const passwordA = "SecretPass!WA";
  const [ownerUser] = await sql`
    INSERT INTO crm.users (email, password_verifier, display_name)
    VALUES (${`owner-${Date.now()}@test.com`}, ${await hashPassword(passwordA)}, 'Owner WA')
    RETURNING id, email;
  `;

  await sql`
    INSERT INTO crm.members (organization_id, user_id, role, active)
    VALUES (${orgAId}, ${ownerUser.id}, 'OWNER', true);
  `;

  // Staff User in Tenant A
  const [staffUser] = await sql`
    INSERT INTO crm.users (email, password_verifier, display_name)
    VALUES (${`staff-${Date.now()}@test.com`}, ${await hashPassword(passwordA)}, 'Staff WA')
    RETURNING id, email;
  `;
  await sql`
    INSERT INTO crm.members (organization_id, user_id, role, active)
    VALUES (${orgAId}, ${staffUser.id}, 'STAFF', true);
  `;

  // Log in as OWNER
  const loginRes = await app.request("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: config.origin },
    body: JSON.stringify({ email: ownerUser.email, password: passwordA, organizationSlug: orgA.slug })
  });
  assert.equal(loginRes.status, 200);
  const ownerCookie = loginRes.headers.get("set-cookie")?.split(";")[0] ?? "";

  // Log in as STAFF
  const staffLoginRes = await app.request("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: config.origin },
    body: JSON.stringify({ email: staffUser.email, password: passwordA, organizationSlug: orgA.slug })
  });
  assert.equal(staffLoginRes.status, 200);
  const staffCookie = staffLoginRes.headers.get("set-cookie")?.split(";")[0] ?? "";

  // Seed Contact & Conversation
  const [contact] = await sql`
    INSERT INTO crm.contacts (organization_id, display_name, phone)
    VALUES (${orgAId}, 'Customer 1', '+201012345678')
    RETURNING id;
  `;

  const [conv] = await sql`
    INSERT INTO crm.conversations (organization_id, contact_id, channel, provider_chat_ref)
    VALUES (${orgAId}, ${contact.id}, 'whatsapp', '201012345678')
    RETURNING id;
  `;

  t.after(async () => {
    try {
      await sql`SET session_replication_role = 'replica';`;
      await sql`DELETE FROM crm.dispatch_outbox WHERE organization_id = ${orgAId};`;
      await sql`DELETE FROM wa_engine.wa_webhook_deliveries WHERE organization_id = ${orgAId};`;
      await sql`DELETE FROM wa_engine.wa_webhooks WHERE organization_id = ${orgAId};`;
      await sql`DELETE FROM wa_engine.wa_api_keys WHERE organization_id = ${orgAId};`;
      await sql`DELETE FROM wa_engine.wa_templates WHERE organization_id = ${orgAId};`;
      await sql`DELETE FROM wa_engine.wa_audit_logs WHERE organization_id = ${orgAId};`;
      await sql`DELETE FROM crm.messages WHERE organization_id = ${orgAId};`;
      await sql`DELETE FROM crm.conversations WHERE organization_id = ${orgAId};`;
      await sql`DELETE FROM crm.contacts WHERE organization_id = ${orgAId};`;
      await sql`DELETE FROM crm.channel_credentials WHERE organization_id = ${orgAId};`;
      await sql`DELETE FROM wa_engine.wa_sessions WHERE organization_id = ${orgAId};`;
      await sql`DELETE FROM crm.members WHERE organization_id = ${orgAId};`;
      await sql`DELETE FROM crm.users WHERE id IN (${ownerUser.id}, ${staffUser.id});`;
      await sql`DELETE FROM crm.organizations WHERE id = ${orgAId};`;
      await sql`SET session_replication_role = 'origin';`;
    } catch (e) {
      console.warn("Cleanup warning:", e);
    } finally {
      await sql.end({ timeout: 2 });
    }
  });

  await t.test("1. GET /api/wa/dashboard returns message counts and asOf timestamp", async () => {
    const res = await app.request("/api/wa/dashboard", {
      headers: { Cookie: ownerCookie }
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.ok(data.counts);
    assert.equal(typeof data.counts.totalMessages, "number");
    assert.ok(data.asOf);
  });

  await t.test("2. Session lifecycle, OWNER role gating, and pairing challenges (/api/wa/sessions)", async () => {
    // 2.1 Staff cannot create a session -> 403
    const staffCreate = await app.request("/api/wa/sessions", {
      method: "POST",
      headers: { Cookie: staffCookie, Origin: config.origin, "Content-Type": "application/json" },
      body: JSON.stringify({ label: "Staff Line" })
    });
    assert.equal(staffCreate.status, 403);

    // 2.2 Owner creates a session -> 201
    const ownerCreate = await app.request("/api/wa/sessions", {
      method: "POST",
      headers: { Cookie: ownerCookie, Origin: config.origin, "Content-Type": "application/json" },
      body: JSON.stringify({ label: "VIP Sales Line" })
    });
    assert.equal(ownerCreate.status, 201);
    const session = await ownerCreate.json();
    assert.ok(session.id);
    assert.equal(session.status, "offline");

    // 2.3 Connect without risk_acknowledged -> 400
    const connectFail = await app.request(`/api/wa/sessions/${session.id}/connect`, {
      method: "POST",
      headers: { Cookie: ownerCookie, Origin: config.origin, "Content-Type": "application/json" },
      body: JSON.stringify({ method: "qr" })
    });
    assert.equal(connectFail.status, 400);

    // 2.4 Connect with risk_acknowledged: true -> 202
    const connectSuccess = await app.request(`/api/wa/sessions/${session.id}/connect`, {
      method: "POST",
      headers: { Cookie: ownerCookie, Origin: config.origin, "Content-Type": "application/json" },
      body: JSON.stringify({ method: "qr", risk_acknowledged: true })
    });
    assert.equal(connectSuccess.status, 202);
    const connectData = await connectSuccess.json();
    assert.equal(connectData.status, "pairing");
    assert.ok(connectData.attemptId);

    // 2.5 Retrieve pairing challenge
    const challengeRes = await app.request(`/api/wa/sessions/${session.id}/pairing?attemptId=${connectData.attemptId}`, {
      headers: { Cookie: ownerCookie }
    });
    assert.equal(challengeRes.status, 200);
    const challenge = await challengeRes.json();
    assert.ok(challenge.challengeValue);
  });

  await t.test("3. Provider Webhooks: Challenge verification and durable ingestion (/hooks/providers/*)", async () => {
    // 3.1 Create channel credential with route ID
    const [cred] = await sql`
      INSERT INTO crm.channel_credentials (
        organization_id,
        channel,
        external_account_ref,
        secret_envelope
      ) VALUES (
        ${orgAId},
        'whatsapp',
        'meta-acc-waba-1',
        '{"token":"mock_secret"}'::jsonb
      )
      RETURNING route_id;
    `;
    const routeId = cred.route_id;

    // 3.2 GET challenge verification
    const challengeRes = await app.request(`/hooks/providers/whatsapp/${routeId}?hub.mode=subscribe&hub.challenge=test_challenge_123`, {
      method: "GET"
    });
    assert.equal(challengeRes.status, 200);
    const challengeText = await challengeRes.text();
    assert.equal(challengeText, "test_challenge_123");

    // 3.3 POST event ingestion
    const metaPayload = {
      entry: [
        {
          id: "waba_id_1",
          changes: [
            {
              field: "messages",
              value: {
                messaging_product: "whatsapp",
                metadata: { phone_number_id: "meta-acc-waba-1" },
                contacts: [{ wa_id: "201099998888", profile: { name: "Ahmed Test" } }],
                messages: [
                  {
                    from: "201099998888",
                    id: `wamid.test_${Date.now()}`,
                    timestamp: Math.floor(Date.now() / 1000),
                    type: "text",
                    text: { body: "Hello from Meta Webhook" }
                  }
                ]
              }
            }
          ]
        }
      ]
    };

    const postRes1 = await app.request(`/hooks/providers/whatsapp/${routeId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(metaPayload)
    });
    assert.equal(postRes1.status, 200);
    const postData1 = await postRes1.json();
    assert.equal(postData1.status, "ok");
    assert.equal(postData1.processed, 1);

    // 3.4 Duplicate ingestion is deduplicated
    const postRes2 = await app.request(`/hooks/providers/whatsapp/${routeId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(metaPayload)
    });
    assert.equal(postRes2.status, 200);
    const postData2 = await postRes2.json();
    assert.equal(postData2.processed, 0);
    assert.equal(postData2.deduplicated, 1);
  });

  await t.test("4. Send policy evaluation and idempotency-guarded message dispatch (/api/wa/chats/*)", async () => {
    // 4.1 Policy endpoint
    const policyRes = await app.request(`/api/wa/chats/${conv.id}/policy`, {
      headers: { Cookie: staffCookie }
    });
    assert.equal(policyRes.status, 200);
    const policy = await policyRes.json();
    assert.equal(policy.provider, "whatsapp");

    // 4.2 Outbound dispatch without Idempotency-Key -> 400
    const noIdempRes = await app.request(`/api/wa/chats/${conv.id}/messages`, {
      method: "POST",
      headers: { Cookie: staffCookie, Origin: config.origin, "Content-Type": "application/json" },
      body: JSON.stringify({ text: "Hello customer" })
    });
    assert.equal(noIdempRes.status, 400);

    // 4.3 Outbound dispatch with Idempotency-Key
    // Seed an inbound message on this conversation so 24h CSW is active
    await sql`
      INSERT INTO crm.messages (
        organization_id,
        conversation_id,
        channel,
        external_message_id,
        direction,
        body,
        status,
        provider_occurred_at
      ) VALUES (
        ${orgAId},
        ${conv.id},
        'whatsapp',
        ${`in_msg_${Date.now()}`},
        'inbound',
        'Customer greeting',
        'delivered',
        now()
      );
    `;

    const idempKey = `idem_${Date.now()}`;
    const sendRes = await app.request(`/api/wa/chats/${conv.id}/messages`, {
      method: "POST",
      headers: {
        Cookie: staffCookie,
        Origin: config.origin,
        "Content-Type": "application/json",
        "Idempotency-Key": idempKey
      },
      body: JSON.stringify({ text: "Hello customer" })
    });
    assert.equal(sendRes.status, 202);
    const sendData = await sendRes.json();
    assert.ok(sendData.operationId);
  });

  await t.test("5. Scoped Bearer API key issuance & integration endpoint (/api/wa-integrations/*)", async () => {
    // Create session
    const [sess] = await sql`
      INSERT INTO wa_engine.wa_sessions (organization_id, label)
      VALUES (${orgAId}, 'API Key Session')
      RETURNING id;
    `;

    // 5.1 Issue API Key (OWNER only)
    const keyRes = await app.request("/api/wa/api-keys", {
      method: "POST",
      headers: { Cookie: ownerCookie, Origin: config.origin, "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId: sess.id,
        scope: "session",
        permissions: ["read", "send"]
      })
    });
    assert.equal(keyRes.status, 201);
    const { apiKey, token } = await keyRes.json();
    assert.ok(token.startsWith("mscrm_"));

    // 5.2 Access integration endpoint with valid Bearer token
    const intRes = await app.request(`/api/wa-integrations/${sess.id}/chats/${conv.id}/messages`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(intRes.status, 200);

    // 5.3 Access with invalid token -> 401
    const badTokenRes = await app.request(`/api/wa-integrations/${sess.id}/chats/${conv.id}/messages`, {
      headers: { Authorization: "Bearer mscrm_invalid_token" }
    });
    assert.equal(badTokenRes.status, 401);
  });

  await t.test("6. SSRF defense and HMAC-SHA256 signature verification in outbound webhook delivery", async () => {
    // 6.1 Private IP / loopback host rejection
    assert.equal(isForbiddenHost("127.0.0.1"), true);
    assert.equal(isForbiddenHost("localhost"), true);
    assert.equal(isForbiddenHost("169.254.169.254"), true);
    assert.equal(isForbiddenHost("192.168.1.1"), true);
    assert.equal(isForbiddenHost("10.0.0.5"), true);
    assert.equal(isForbiddenHost("api.external-webhook.com"), false);

    // 6.2 HTTP protocol rejection (must be HTTPS)
    const httpRes = await deliverWebhook({
      targetUrl: "http://example.com/webhook",
      secret: "secret",
      eventId: "evt-1",
      payload: { test: true }
    });
    assert.equal(httpRes.success, false);
    assert.equal(httpRes.failureCode, "HTTPS_REQUIRED");

    // 6.3 Localhost SSRF block
    const ssrfRes = await deliverWebhook({
      targetUrl: "https://127.0.0.1:8080/hook",
      secret: "secret",
      eventId: "evt-2",
      payload: { test: true }
    });
    assert.equal(ssrfRes.success, false);
    assert.equal(ssrfRes.failureCode, "FORBIDDEN_HOST");

    // 6.4 Signature computation verification
    const secret = "test_signing_secret_xyz";
    const timestamp = 1700000000;
    const payload = '{"event":"inbound"}';
    const sig = signWebhookPayload(secret, timestamp, payload);
    assert.ok(sig);
    assert.equal(sig.length, 64); // SHA-256 hex string length
  });
});
