import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { loadConfig } from "../src/infrastructure/config.js";

const config = loadConfig({ MS_CRM_ENV: "test" });
const sql = postgres(config.databaseUrl, { max: 1, onnotice: () => {} });
const org = randomUUID();
const contact = randomUUID();
const conversation = randomUUID();

/** @param {Record<string, any>} node @returns {Record<string, any>[]} */
function nodes(node) {
  return [node, ...(node.Plans ?? []).flatMap(nodes)];
}

/** @param {Record<string, any>} row @param {string} index */
function inspect(row, index) {
  const plan = row["QUERY PLAN"][0];
  const scan = nodes(plan.Plan).find(node => node["Index Name"] === index);
  assert.ok(scan, "Expected planner to select " + index);
  console.log(index, scan["Node Type"], "heap fetches", scan["Heap Fetches"] ?? "n/a", "execution ms", plan["Execution Time"]);
  return { scan, ms: Number(plan["Execution Time"]) };
}

try {
  await sql.begin(async tx => {
    await tx`INSERT INTO crm.organizations(id,slug,name) VALUES (${org},${org},'DDIA verification')`;
    await tx`INSERT INTO crm.contacts(id,organization_id,display_name) VALUES (${contact},${org},'Test')`;
    await tx`INSERT INTO crm.conversations(id,organization_id,contact_id,channel) VALUES (${conversation},${org},${contact},'whatsapp')`;
    await tx`
      INSERT INTO crm.conversations(id,organization_id,contact_id,channel,last_message_at)
      SELECT gen_random_uuid(), ${org}, ${contact},
        CASE WHEN n % 4 = 0 THEN 'whatsapp'
             WHEN n % 4 = 1 THEN 'instagram'
             WHEN n % 4 = 2 THEN 'messenger'
             ELSE 'tiktok' END,
        now() - (n || ' seconds')::interval
      FROM generate_series(1, 32768) n`;
    await tx`INSERT INTO crm.messages(organization_id,conversation_id,channel,external_message_id,direction,body,status)
      SELECT ${org},${conversation},'whatsapp','ddia-' || n,'inbound','sample','pending' FROM generate_series(1,8192) n`;
  });
  await sql`VACUUM (ANALYZE) crm.messages`;
  await sql`VACUUM (ANALYZE) crm.conversations`;
  const [read] = await sql`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) SELECT conversation_id, status FROM crm.messages
    WHERE organization_id = ${org} AND external_message_id = 'ddia-4096' AND status = 'pending'`;
  const covered = inspect(read, "idx_messages_org_ext_status");
  assert.equal(covered.scan["Node Type"], "Index Only Scan");
  assert.equal(covered.scan["Heap Fetches"], 0);
  console.log("Covering-read target <0.5 ms:", covered.ms < 0.5 ? "met" : "missed");
  const [recency] = await sql`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
    SELECT id, last_message_at FROM crm.conversations
    WHERE organization_id = ${org} AND channel = 'whatsapp'
    ORDER BY last_message_at DESC
    LIMIT 25`;
  const recencyScan = inspect(recency, "idx_conversations_org_channel_last");
  assert.ok(["Index Scan", "Index Only Scan"].includes(recencyScan.scan["Node Type"]));
  console.log("Recency-read target <0.5 ms:", recencyScan.ms < 0.5 ? "met" : "missed");
  const [ack] = await sql`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) UPDATE crm.messages SET status='sent'
    WHERE organization_id = ${org} AND channel='whatsapp' AND external_message_id='ddia-4096' AND status='pending'`;
  const plan = ack["QUERY PLAN"][0];
  assert.ok(nodes(plan.Plan).some(node => ["idx_messages_external_dedupe", "idx_messages_org_ext_status"].includes(node["Index Name"]) && node["Actual Rows"] === 1));
  console.log("Scoped ACK execution ms", plan["Execution Time"]);
} finally {
  try {
    await sql.begin(async tx => {
      await tx`DELETE FROM crm.messages WHERE organization_id=${org}`;
      await tx`DELETE FROM crm.conversations WHERE organization_id=${org}`;
      await tx`DELETE FROM crm.contacts WHERE organization_id=${org}`;
      await tx`DELETE FROM crm.organizations WHERE id=${org}`;
    });
  } finally {
    await sql.end();
  }
}
