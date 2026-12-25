// tests/integration/memory-http.test.js
// Full HTTP integration test suite for Spec 004 /api/memory/* routes.
// Covers: Auth, CSRF Origin, OWNER vs STAFF RBAC, 128 KiB body limit, cross-tenant 404,
// atomic ingestion, graph modes/governance/path/impact, hybrid search, sessions, skills, and one-time API keys.

import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import postgres from "postgres";
import { loadConfig } from "../../src/infrastructure/config.js";
import { createApp } from "../../src/infrastructure/http/app.js";
import { EventsBus } from "../../src/infrastructure/http/events-bus.js";
import { hashPassword } from "../../src/infrastructure/crypto/passwords.js";

const config = loadConfig({ MS_CRM_ENV: "test" });
const sql = postgres(config.databaseUrl, { max: 5, onnotice: () => {} });
const eventsBus = new EventsBus();
const app = createApp({ sql, config, eventsBus });

/**
 * Helper to create a tenant + user and return session cookie.
 * @param {string} slug
 * @param {string} email
 * @param {'OWNER' | 'STAFF'} role
 * @param {string} password
 * @param {string} [existingOrgId]
 */
async function setupActor(slug, email, role, password, existingOrgId) {
  /** @type {string} */
  let orgId = existingOrgId ?? "";
  if (!orgId) {
    const [org] = await sql`
      INSERT INTO crm.organizations (slug, name) VALUES (${slug}, ${`Org ${slug}`}) RETURNING id;
    `;
    orgId = String(org.id);
  }
  const [user] = await sql`
    INSERT INTO crm.users (email, password_verifier, display_name)
    VALUES (${email}, ${await hashPassword(password)}, ${`${role} User`})
    RETURNING id;
  `;
  await sql`
    INSERT INTO crm.members (organization_id, user_id, role, active)
    VALUES (${orgId}, ${user.id}, ${role}, true);
  `;
  const res = await app.request("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: config.origin },
    body: JSON.stringify({ email, password, organizationSlug: slug })
  });
  assert.equal(res.status, 200);
  const cookie = res.headers.get("set-cookie")?.split(";")[0] ?? "";
  return { orgId, userId: String(user.id), cookie };
}

test("Spec 004 [HTTP]: /api/memory/* full contract, RBAC, CSRF, 128 KiB limit & cross-tenant isolation", async (t) => {
  const tag = crypto.randomBytes(4).toString("hex");
  const pw = "MemPass!2026";
  const slugA = `mem-http-a-${tag}`;
  const slugB = `mem-http-b-${tag}`;

  const ownerA = await setupActor(slugA, `owner-a-${tag}@test.com`, "OWNER", pw);
  const staffA = await setupActor(slugA, `staff-a-${tag}@test.com`, "STAFF", pw, ownerA.orgId);
  const ownerB = await setupActor(slugB, `owner-b-${tag}@test.com`, "OWNER", pw);

  // Seed a conversation + session turn for Tenant A
  const [contactA] = await sql`
    INSERT INTO crm.contacts (organization_id, display_name, phone)
    VALUES (${ownerA.orgId}, 'سارة أحمد', '+201055551111') RETURNING id;
  `;
  const [convA] = await sql`
    INSERT INTO crm.conversations (organization_id, contact_id, channel, status)
    VALUES (${ownerA.orgId}, ${contactA.id}, 'whatsapp', 'open') RETURNING id;
  `;
  await sql`
    INSERT INTO memory.session_turns (
      organization_id, conversation_id, ordinal, role, body, memory_state, cost,
      model_name, tokens_in, tokens_out, latency_ms, channel_prefix, trace
    ) VALUES (
      ${ownerA.orgId}, ${convA.id}, 0, 'user', 'ما هي سياسة الاسترجاع؟', 'saved', 0.00045,
      'gpt-4o-mini', 320, 140, 280, 'whatsapp', '{"tool":"memory.search","hits":2}'::jsonb
    );
  `;

  /** @type {Array<{ event: string, data: any }>} */
  const sseEvents = [];
  const unsub = eventsBus.subscribe(ownerA.orgId, (event, data) => sseEvents.push({ event, data }));

  t.after(async () => {
    unsub();
    await sql`DELETE FROM memory.session_turns WHERE organization_id IN (${ownerA.orgId}, ${ownerB.orgId});`;
    await sql`DELETE FROM crm.conversations WHERE organization_id IN (${ownerA.orgId}, ${ownerB.orgId});`;
    await sql`DELETE FROM crm.contacts WHERE organization_id IN (${ownerA.orgId}, ${ownerB.orgId});`;
    await sql`DELETE FROM memory.vector_index_outbox WHERE organization_id IN (${ownerA.orgId}, ${ownerB.orgId});`;
    await sql`DELETE FROM memory.pipeline_runs WHERE organization_id IN (${ownerA.orgId}, ${ownerB.orgId});`;
    await sql`DELETE FROM memory.dataset_graph_metrics WHERE organization_id IN (${ownerA.orgId}, ${ownerB.orgId});`;
    await sql`DELETE FROM memory.graph_edges WHERE organization_id IN (${ownerA.orgId}, ${ownerB.orgId});`;
    await sql`DELETE FROM memory.graph_nodes WHERE organization_id IN (${ownerA.orgId}, ${ownerB.orgId});`;
    await sql`DELETE FROM memory.document_chunks WHERE organization_id IN (${ownerA.orgId}, ${ownerB.orgId});`;
    await sql`DELETE FROM memory.documents WHERE organization_id IN (${ownerA.orgId}, ${ownerB.orgId});`;
    await sql`DELETE FROM memory.skills WHERE organization_id IN (${ownerA.orgId}, ${ownerB.orgId});`;
    await sql`DELETE FROM memory.memory_api_keys WHERE organization_id IN (${ownerA.orgId}, ${ownerB.orgId});`;
    await sql`DELETE FROM memory.datasets WHERE organization_id IN (${ownerA.orgId}, ${ownerB.orgId});`;
    await sql`DELETE FROM crm.sessions WHERE organization_id IN (${ownerA.orgId}, ${ownerB.orgId});`;
    await sql`DELETE FROM crm.members WHERE organization_id IN (${ownerA.orgId}, ${ownerB.orgId});`;
    await sql`DELETE FROM crm.users WHERE id IN (${ownerA.userId}, ${staffA.userId}, ${ownerB.userId});`;
    await sql`DELETE FROM crm.organizations WHERE id IN (${ownerA.orgId}, ${ownerB.orgId});`;
    await sql.end({ timeout: 2 });
  });

  /**
   * @param {string} cookie
   * @param {Record<string, string>} [extra]
   */
  const headers = (cookie, extra = {}) => ({
    Cookie: cookie,
    Origin: config.origin,
    "Content-Type": "application/json",
    ...extra
  });

  let datasetId = "";
  let docId = "";
  let skillId = "";
  let keyId = "";

  await t.test("Unauthenticated requests return 401 and CSRF Origin mismatch returns 403", async () => {
    const r401 = await app.request("/api/memory/overview");
    assert.equal(r401.status, 401);

    const r403 = await app.request("/api/memory/datasets", {
      method: "POST",
      headers: { Cookie: ownerA.cookie, Origin: "https://evil.example", "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Evil" })
    });
    assert.equal(r403.status, 403);
  });

  await t.test("Dataset CRUD: STAFF denied 403, OWNER creates 201 + SSE, Tenant B gets 404", async () => {
    const staffDeny = await app.request("/api/memory/datasets", {
      method: "POST",
      headers: headers(staffA.cookie),
      body: JSON.stringify({ name: "Unauthorized DS" })
    });
    assert.equal(staffDeny.status, 403);

    const createRes = await app.request("/api/memory/datasets", {
      method: "POST",
      headers: headers(ownerA.cookie),
      body: JSON.stringify({ name: "سياسات المبيعات", description: "Sales & Support KB" })
    });
    assert.equal(createRes.status, 201);
    const created = await createRes.json();
    datasetId = created.id;
    assert.equal(created.processingStatus, "ready");
    assert.ok(sseEvents.some((e) => e.event === "memory.dataset_updated" && e.data.id === datasetId));

    const listStaff = await app.request("/api/memory/datasets", { headers: { Cookie: staffA.cookie } });
    assert.equal(listStaff.status, 200);
    const listBody = await listStaff.json();
    assert.ok(listBody.items.some((/** @type {{ id: string }} */ d) => d.id === datasetId));

    const crossDelete = await app.request(`/api/memory/datasets/${datasetId}`, {
      method: "DELETE",
      headers: headers(ownerB.cookie)
    });
    assert.equal(crossDelete.status, 404);
  });

  await t.test("Document ingest supports >16 KiB up to 128 KiB and rejects >128 KiB with 413", async () => {
    const largeContent = ("سياسة الدعم الفني عبر WhatsApp وتشمل اتفاقية مستوى الخدمة SLA. ").repeat(450); // ~27 KB > 16 KB
    const ingestRes = await app.request(`/api/memory/datasets/${datasetId}/documents`, {
      method: "POST",
      headers: headers(ownerA.cookie),
      body: JSON.stringify({
        title: "Large Bilingual Policy",
        content: largeContent,
        mimeType: "text/markdown"
      })
    });
    assert.equal(ingestRes.status, 201);
    const ingested = await ingestRes.json();
    docId = ingested.document.id;
    assert.ok(ingested.chunksCreated >= 2);
    assert.ok(ingested.nodesCreated >= 2);
    assert.ok(sseEvents.some((e) => e.event === "memory.graph_grew"));
    assert.ok(sseEvents.some((e) => e.event === "memory.pipeline_run"));

    // Verify > 128 KiB rejected with 413
    const tooBig = "x".repeat(135000);
    const r413 = await app.request(`/api/memory/datasets/${datasetId}/documents`, {
      method: "POST",
      headers: headers(ownerA.cookie, { "Content-Length": String(Buffer.byteLength(JSON.stringify({ title: "Big", content: tooBig }))) }),
      body: JSON.stringify({ title: "Big", content: tooBig })
    });
    assert.equal(r413.status, 413);

    // Non-ingest /api/* still enforces 16 KiB limit
    const smallLimit413 = await app.request("/api/memory/datasets", {
      method: "POST",
      headers: headers(ownerA.cookie),
      body: JSON.stringify({ name: "Ok", description: "y".repeat(20000) })
    });
    assert.equal(smallLimit413.status, 413);

    const docsRes = await app.request(`/api/memory/datasets/${datasetId}/documents?limit=10`, {
      headers: { Cookie: staffA.cookie }
    });
    assert.equal(docsRes.status, 200);
    const docs = await docsRes.json();
    assert.equal(docs.items.length, 1);

    const chunksRes = await app.request(`/api/memory/datasets/${datasetId}/documents/${docId}/chunks`, {
      headers: { Cookie: staffA.cookie }
    });
    assert.equal(chunksRes.status, 200);
    assert.ok((await chunksRes.json()).items.length >= 2);
  });

  await t.test("Overview, graph summary/modes/governance/path/impact, and hybrid search", async () => {
    const ovRes = await app.request("/api/memory/overview", { headers: { Cookie: staffA.cookie } });
    assert.equal(ovRes.status, 200);
    const ov = await ovRes.json();
    assert.equal(ov.estimatedSavings.isEstimated, true);
    assert.equal(ov.counts.datasets, 1);
    assert.ok(ov.recentRuns.length >= 1);

    const sumRes = await app.request("/api/memory/graph/summary", { headers: { Cookie: staffA.cookie } });
    assert.equal(sumRes.status, 200);
    assert.equal((await sumRes.json()).totals.numDocuments, 1);

    const gRes = await app.request(`/api/memory/graph?datasetId=${datasetId}&mode=business`, {
      headers: { Cookie: staffA.cookie }
    });
    assert.equal(gRes.status, 200);
    const graphPayload = await gRes.json();
    assert.ok(graphPayload.nodes.length >= 2);
    assert.ok(graphPayload.colorMaps.byType);

    const govRes = await app.request("/api/memory/graph/governance", { headers: { Cookie: staffA.cookie } });
    assert.equal(govRes.status, 200);
    assert.equal((await govRes.json()).mode, "governance");

    const fromId = graphPayload.nodes[0].id;
    const toId = graphPayload.nodes[graphPayload.nodes.length - 1].id;
    const pathRes = await app.request(`/api/memory/graph/path?datasetId=${datasetId}&fromId=${fromId}&toId=${toId}&maxHops=4`, {
      headers: { Cookie: staffA.cookie }
    });
    assert.equal(pathRes.status, 200);

    const impactRes = await app.request(`/api/memory/graph/impact/${fromId}?maxHops=3`, {
      headers: { Cookie: staffA.cookie }
    });
    assert.equal(impactRes.status, 200);
    assert.equal((await impactRes.json()).rootNodeId, fromId);

    // Cross-tenant graph dataset access returns 404
    const crossGraph = await app.request(`/api/memory/graph?datasetId=${datasetId}`, {
      headers: { Cookie: ownerB.cookie }
    });
    assert.equal(crossGraph.status, 404);

    // Hybrid search (Arabic + fallback engine)
    const searchRes = await app.request("/api/memory/search", {
      method: "POST",
      headers: headers(staffA.cookie),
      body: JSON.stringify({ query: "WhatsApp SLA", mode: "hybrid", datasetId })
    });
    assert.equal(searchRes.status, 200);
    const sr = await searchRes.json();
    assert.equal(sr.engine, "postgres_fts_graph");
    assert.ok(sr.results.length >= 1);
  });

  await t.test("Sessions, stats, detail, skills CRUD & one-time Memory API keys", async () => {
    const sessRes = await app.request("/api/memory/sessions?range=30d&limit=10", { headers: { Cookie: staffA.cookie } });
    assert.equal(sessRes.status, 200);
    const sess = await sessRes.json();
    assert.equal(sess.items.length, 1);

    const statsRes = await app.request("/api/memory/sessions/stats?range=30d", { headers: { Cookie: staffA.cookie } });
    assert.equal(statsRes.status, 200);
    assert.equal((await statsRes.json()).totalTokensIn, 320);

    const detRes = await app.request(`/api/memory/sessions/${convA.id}`, { headers: { Cookie: staffA.cookie } });
    assert.equal(detRes.status, 200);
    assert.equal((await detRes.json()).turns.length, 1);

    // Skills CRUD
    const skStaff = await app.request("/api/memory/skills", {
      method: "POST",
      headers: headers(staffA.cookie),
      body: JSON.stringify({ name: "Nope", body: "Nope" })
    });
    assert.equal(skStaff.status, 403);

    const skCreate = await app.request("/api/memory/skills", {
      method: "POST",
      headers: headers(ownerA.cookie),
      body: JSON.stringify({
        name: "Sales Qualification",
        body: "Ask budget, timeline, and channel.",
        datasetId,
        version: "1.2.0",
        maintainer: "Alice",
        tags: ["sales", "ar"],
        declaredTools: ["crm.lookup_contact"]
      })
    });
    assert.equal(skCreate.status, 201);
    skillId = (await skCreate.json()).id;

    const skPatch = await app.request(`/api/memory/skills/${skillId}`, {
      method: "PATCH",
      headers: headers(ownerA.cookie),
      body: JSON.stringify({ version: "1.3.0" })
    });
    assert.equal(skPatch.status, 200);
    assert.equal((await skPatch.json()).version, "1.3.0");

    const skDel = await app.request(`/api/memory/skills/${skillId}`, {
      method: "DELETE",
      headers: headers(ownerA.cookie)
    });
    assert.equal(skDel.status, 200);

    // Memory API keys (OWNER only)
    const keyStaff = await app.request("/api/memory/api-keys", { headers: { Cookie: staffA.cookie } });
    assert.equal(keyStaff.status, 403);

    const keyCreate = await app.request("/api/memory/api-keys", {
      method: "POST",
      headers: headers(ownerA.cookie),
      body: JSON.stringify({ label: "External Agent", datasetId, scopes: ["read", "search"] })
    });
    assert.equal(keyCreate.status, 201);
    const keyBody = await keyCreate.json();
    keyId = keyBody.apiKey.id;
    assert.match(keyBody.token, /^mscrm_mem_[0-9a-f]{64}$/);

    const keyList = await app.request("/api/memory/api-keys", { headers: { Cookie: ownerA.cookie } });
    assert.equal(keyList.status, 200);
    const keys = (await keyList.json()).items;
    assert.equal(keys.length, 1);
    assert.equal("token" in keys[0], false);
    assert.equal("key_digest" in keys[0], false);

    // Active X-API-Key works on POST /api/memory/search without cookie or Origin
    const apiKeySearch = await app.request("/api/memory/search", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-API-Key": keyBody.token },
      body: JSON.stringify({ query: "WhatsApp", mode: "hybrid" })
    });
    assert.equal(apiKeySearch.status, 200);
    assert.equal((await apiKeySearch.json()).datasetId, datasetId);

    // Dataset-scoped X-API-Key blocks querying a different datasetId
    const wrongDsSearch = await app.request("/api/memory/search", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-API-Key": keyBody.token },
      body: JSON.stringify({ query: "WhatsApp", mode: "text", datasetId: "00000000-0000-0000-0000-000000000999" })
    });
    assert.equal(wrongDsSearch.status, 403);

    // X-API-Key cannot bypass CSRF/cookie auth on mutations
    const apiKeyMutate = await app.request("/api/memory/datasets", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-API-Key": keyBody.token },
      body: JSON.stringify({ name: "ShouldFail" })
    });
    assert.equal(apiKeyMutate.status, 403);

    const keyRevoke = await app.request(`/api/memory/api-keys/${keyId}`, {
      method: "DELETE",
      headers: headers(ownerA.cookie)
    });
    assert.equal(keyRevoke.status, 200);
    assert.equal((await keyRevoke.json()).revoked, true);

    // Revoked X-API-Key is rejected immediately
    const revokedSearch = await app.request("/api/memory/search", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-API-Key": keyBody.token },
      body: JSON.stringify({ query: "WhatsApp", mode: "text" })
    });
    assert.equal(revokedSearch.status, 401);
  });
});
