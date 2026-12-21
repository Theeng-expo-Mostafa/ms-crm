// tests/integration/events.test.js
// Integration test for SSE real-time stream (T035)

import test from "node:test";
import assert from "node:assert/strict";
import postgres from "postgres";
import { loadConfig } from "../../src/infrastructure/config.js";
import { createApp } from "../../src/infrastructure/http/app.js";
import { EventsBus } from "../../src/infrastructure/http/events-bus.js";
import { hashPassword } from "../../src/infrastructure/crypto/passwords.js";

const config = loadConfig({ MS_CRM_ENV: "test" });
const sql = postgres(config.databaseUrl, { max: 5, onnotice: () => {} });
const eventsBus = new EventsBus();
const app = createApp({ sql, config, eventsBus });

test("T035 [Integration]: Real-Time Server-Sent Events (SSE) Stream", async (t) => {
  const slug = `sse-org-${Date.now()}`;
  const [org] = await sql`
    INSERT INTO crm.organizations (slug, name)
    VALUES (${slug}, 'SSE Test Org')
    RETURNING id, slug;
  `;

  const password = "Pass!SSE2026";
  const [user] = await sql`
    INSERT INTO crm.users (email, password_verifier, display_name)
    VALUES (${`user-sse-${Date.now()}@test.com`}, ${await hashPassword(password)}, 'SSE User')
    RETURNING id, email;
  `;

  await sql`
    INSERT INTO crm.members (organization_id, user_id, role, active)
    VALUES (${org.id}, ${user.id}, 'STAFF', true);
  `;

  // Login to obtain session cookie
  const loginRes = await app.request("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: config.origin },
    body: JSON.stringify({
      email: user.email,
      password,
      organizationSlug: org.slug
    })
  });
  const sessionCookie = loginRes.headers.get("set-cookie")?.split(";")[0] ?? "";

  t.after(async () => {
    await sql`DELETE FROM crm.sessions WHERE organization_id = ${org.id};`;
    await sql`DELETE FROM crm.members WHERE organization_id = ${org.id};`;
    await sql`DELETE FROM crm.users WHERE id = ${user.id};`;
    await sql`DELETE FROM crm.organizations WHERE id = ${org.id};`;
    await sql.end({ timeout: 2 });
  });

  await t.test("GET /api/events/stream connects, receives ready event, and invalidation event", async () => {
    const streamRes = await app.request("/api/events/stream", {
      headers: { Cookie: sessionCookie }
    });

    assert.equal(streamRes.status, 200);
    assert.equal(streamRes.headers.get("Content-Type"), "text/event-stream");

    const reader = streamRes.body?.getReader();
    assert.ok(reader);

    const decoder = new TextDecoder();

    // 1. Read ready event
    const firstChunk = await reader.read();
    assert.equal(firstChunk.done, false);
    const text1 = decoder.decode(firstChunk.value);
    assert.ok(text1.includes("event: ready"));
    assert.ok(text1.includes("data: {}"));

    // 2. Publish an invalidation event on the bus for this organization
    eventsBus.publish(org.id, "crm.changed", {
      resource: "conversation",
      id: "conv-12345"
    });

    const secondChunk = await reader.read();
    assert.equal(secondChunk.done, false);
    const text2 = decoder.decode(secondChunk.value);
    assert.ok(text2.includes("event: crm.changed"));
    assert.ok(text2.includes('"resource":"conversation"'));
    assert.ok(text2.includes('"id":"conv-12345"'));

    // Cancel reader to trigger cancel() and release heartbeat/listener
    await reader.cancel();
  });
});
