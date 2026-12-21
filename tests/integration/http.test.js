// tests/integration/http.test.js
// Integration tests for Hono HTTP API routes (T034)
// Tests: Auth routes, Inbox, Pipeline, Contacts, Bookings, Results, Origin guard, Tenant isolation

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

test("T034 [Integration]: Hono HTTP API Contracts & Tenant Isolation", async (t) => {
  // Setup Tenant A
  const slugA = `http-org-a-${Date.now()}`;
  const [orgA] = await sql`
    INSERT INTO crm.organizations (slug, name)
    VALUES (${slugA}, 'Tenant A')
    RETURNING id, slug;
  `;

  const passwordA = "SecretPass!A";
  const [userA] = await sql`
    INSERT INTO crm.users (email, password_verifier, display_name)
    VALUES (${`user-a-${Date.now()}@test.com`}, ${await hashPassword(passwordA)}, 'User A')
    RETURNING id, email;
  `;

  await sql`
    INSERT INTO crm.members (organization_id, user_id, role, active)
    VALUES (${orgA.id}, ${userA.id}, 'STAFF', true);
  `;

  // Seed Tenant A data: stage, lead, contact, booking, conversation, message
  const [stageA] = await sql`
    INSERT INTO crm.pipeline_stages (organization_id, name, position)
    VALUES (${orgA.id}, 'Stage A1', 1)
    RETURNING id;
  `;
  const [contactA] = await sql`
    INSERT INTO crm.contacts (organization_id, display_name, phone, email)
    VALUES (${orgA.id}, 'Alice Smith', '+1234567890', 'alice@test.com')
    RETURNING id;
  `;
  const [leadA] = await sql`
    INSERT INTO crm.leads (organization_id, contact_id, stage_id, title)
    VALUES (${orgA.id}, ${contactA.id}, ${stageA.id}, 'Lead Alpha')
    RETURNING id;
  `;
  const [convA] = await sql`
    INSERT INTO crm.conversations (organization_id, contact_id, channel)
    VALUES (${orgA.id}, ${contactA.id}, 'whatsapp')
    RETURNING id;
  `;
  await sql`
    INSERT INTO crm.messages (organization_id, conversation_id, channel, direction, body, status)
    VALUES (${orgA.id}, ${convA.id}, 'whatsapp', 'inbound', 'Hello Tenant A', 'pending');
  `;
  await sql`
    INSERT INTO crm.bookings (organization_id, contact_id, title, starts_at, ends_at, status)
    VALUES (${orgA.id}, ${contactA.id}, 'Meeting A', '2026-11-25T10:00:00Z', '2026-11-25T11:00:00Z', 'scheduled');
  `;

  // Setup Tenant B (for cross-tenant leakage testing)
  const slugB = `http-org-b-${Date.now()}`;
  const [orgB] = await sql`
    INSERT INTO crm.organizations (slug, name)
    VALUES (${slugB}, 'Tenant B')
    RETURNING id, slug;
  `;
  const [contactB] = await sql`
    INSERT INTO crm.contacts (organization_id, display_name)
    VALUES (${orgB.id}, 'Bob Jones')
    RETURNING id;
  `;

  let sessionCookie = "";

  t.after(async () => {
    // Teardown
    await sql`SET session_replication_role = 'replica';`;
    await sql`DELETE FROM crm.messages WHERE organization_id IN (${orgA.id}, ${orgB.id});`;
    await sql`DELETE FROM crm.conversations WHERE organization_id IN (${orgA.id}, ${orgB.id});`;
    await sql`DELETE FROM crm.bookings WHERE organization_id IN (${orgA.id}, ${orgB.id});`;
    await sql`DELETE FROM crm.leads WHERE organization_id IN (${orgA.id}, ${orgB.id});`;
    await sql`DELETE FROM crm.pipeline_stages WHERE organization_id IN (${orgA.id}, ${orgB.id});`;
    await sql`DELETE FROM crm.contacts WHERE organization_id IN (${orgA.id}, ${orgB.id});`;
    await sql`DELETE FROM crm.sessions WHERE organization_id IN (${orgA.id}, ${orgB.id});`;
    await sql`DELETE FROM crm.members WHERE organization_id IN (${orgA.id}, ${orgB.id});`;
    await sql`DELETE FROM crm.users WHERE id = ${userA.id};`;
    await sql`DELETE FROM crm.organizations WHERE id IN (${orgA.id}, ${orgB.id});`;
    await sql`SET session_replication_role = 'origin';`;
    await sql.end({ timeout: 2 });
  });

  await t.test("POST /api/auth/login sets cookie and returns session", async () => {
    const res = await app.request("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: config.origin },
      body: JSON.stringify({
        email: userA.email,
        password: passwordA,
        organizationSlug: orgA.slug
      })
    });

    assert.equal(res.status, 200);
    const setCookie = res.headers.get("set-cookie") || "";
    assert.ok(setCookie.includes("ms_crm_session="));
    sessionCookie = setCookie.split(";")[0]; // keep only the session cookie prefix

    const body = await res.json();
    assert.equal(body.user.id, userA.id);
    assert.equal(body.organization.id, orgA.id);
  });

  await t.test("GET /api/auth/session returns active user and tenant", async () => {
    const res = await app.request("/api/auth/session", {
      headers: { Cookie: sessionCookie }
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.user.id, userA.id);
    assert.equal(body.organization.id, orgA.id);
  });

  await t.test("GET /api/inbox/conversations lists only Tenant A conversations", async () => {
    const res = await app.request("/api/inbox/conversations", {
      headers: { Cookie: sessionCookie }
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.ok(Array.isArray(body.items));
    assert.ok(body.items.length >= 1);
    assert.equal(body.items[0].id, convA.id);
  });

  await t.test("GET /api/contacts performs literal search and prevents Tenant B leak", async () => {
    // Search Alice
    const resAlice = await app.request("/api/contacts?q=Ali", {
      headers: { Cookie: sessionCookie }
    });
    assert.equal(resAlice.status, 200);
    const bodyAlice = await resAlice.json();
    assert.equal(bodyAlice.items.length, 1);
    assert.equal(bodyAlice.items[0].displayName, "Alice Smith");

    // Search Bob (belongs to Tenant B)
    const resBob = await app.request("/api/contacts?q=Bob", {
      headers: { Cookie: sessionCookie }
    });
    assert.equal(resBob.status, 200);
    const bodyBob = await resBob.json();
    assert.equal(bodyBob.items.length, 0, "Tenant B contacts must not leak to Tenant A");
  });

  await t.test("GET /api/bookings and /api/results enforce valid date range", async () => {
    const resBookings = await app.request("/api/bookings?from=2026-11-20T00:00:00Z&to=2026-11-30T00:00:00Z", {
      headers: { Cookie: sessionCookie }
    });
    assert.equal(resBookings.status, 200);
    const bookingsBody = await resBookings.json();
    assert.ok(bookingsBody.items.length >= 1);

    // Results in same range
    const resResults = await app.request("/api/results?from=2026-11-20T00:00:00Z&to=2026-11-30T00:00:00Z", {
      headers: { Cookie: sessionCookie }
    });
    assert.equal(resResults.status, 200);
    const resultsBody = await resResults.json();
    assert.equal(resultsBody.counts.scheduledBookings, 1);
  });

  await t.test("CSRF Origin guard rejects mutations with foreign origin", async () => {
    const res = await app.request(`/api/inbox/conversations/${convA.id}`, {
      method: "PATCH",
      headers: {
        Cookie: sessionCookie,
        Origin: "https://malicious-attacker.com",
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ status: "closed" })
    });
    assert.equal(res.status, 403);
    const body = await res.json();
    assert.equal(body.error.code, "ORIGIN_MISMATCH");
  });

  await t.test("Same-state conversation PATCH is a no-op; malformed ids return 400", async () => {
    const headers = {
      Cookie: sessionCookie,
      Origin: config.origin,
      "Content-Type": "application/json"
    };

    const first = await app.request(`/api/inbox/conversations/${convA.id}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ status: "closed" })
    });
    assert.equal(first.status, 200);

    const second = await app.request(`/api/inbox/conversations/${convA.id}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ status: "closed" })
    });
    assert.equal(second.status, 200);
    const body = await second.json();
    assert.equal(body.conversation.status, "closed");

    const badPatch = await app.request("/api/inbox/conversations/not-a-uuid", {
      method: "PATCH",
      headers,
      body: JSON.stringify({ status: "open" })
    });
    assert.equal(badPatch.status, 400);
    assert.equal((await badPatch.json()).error.code, "INVALID_ID");

    const badMessages = await app.request("/api/inbox/conversations/not-a-uuid/messages", {
      headers: { Cookie: sessionCookie }
    });
    assert.equal(badMessages.status, 400);
    assert.equal((await badMessages.json()).error.code, "INVALID_ID");

    const badLead = await app.request("/api/pipeline/leads/not-a-uuid/stage", {
      method: "PATCH",
      headers,
      body: JSON.stringify({ stageId: stageA.id })
    });
    assert.equal(badLead.status, 400);
    assert.equal((await badLead.json()).error.code, "INVALID_ID");
  });
});
