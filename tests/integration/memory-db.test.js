// tests/integration/memory-db.test.js
// PostgreSQL 18.6 Integration Tests for Spec 004 Memory & GraphRAG (migrations 016–017, DDIA invariants).

import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import postgres from "postgres";
import { loadConfig } from "../../src/infrastructure/config.js";
import { runMigrations } from "../../src/infrastructure/db/migrate.js";
import { createMemoryRepository } from "../../src/infrastructure/db/repositories/memory.js";
import { createPostgresGraphAdapter } from "../../src/infrastructure/memory/postgres-graph.js";
import { chunkText, extractEntitiesAndEdges, estimateTokens } from "../../src/domain/memory/chunker.js";

const config = loadConfig({ MS_CRM_ENV: "test" });

test("Spec 004 [DB]: Migrations 016–017, Atomic Ingest, CYCLE Traversal, SKIP LOCKED Outbox & Bilingual GIN FTS", async (t) => {
  await runMigrations({
    databaseUrl: config.migrationDatabaseUrl,
    strictVersionCheck: true,
    expectedServerVersion: 180006
  });

  const sql = postgres(config.databaseUrl, { max: 5, onnotice: () => {} });
  const repo = createMemoryRepository(sql);
  const graph = createPostgresGraphAdapter(sql);

  const suffix = crypto.randomBytes(4).toString("hex");
  const [orgA] = await sql`INSERT INTO crm.organizations (slug, name) VALUES (${`mem-db-a-${suffix}`}, 'Memory Org A') RETURNING id;`;
  const [orgB] = await sql`INSERT INTO crm.organizations (slug, name) VALUES (${`mem-db-b-${suffix}`}, 'Memory Org B') RETURNING id;`;

  t.after(async () => {
    await sql`DELETE FROM memory.vector_index_outbox WHERE organization_id IN (${orgA.id}, ${orgB.id});`;
    await sql`DELETE FROM memory.pipeline_runs WHERE organization_id IN (${orgA.id}, ${orgB.id});`;
    await sql`DELETE FROM memory.dataset_graph_metrics WHERE organization_id IN (${orgA.id}, ${orgB.id});`;
    await sql`DELETE FROM memory.graph_edges WHERE organization_id IN (${orgA.id}, ${orgB.id});`;
    await sql`DELETE FROM memory.graph_nodes WHERE organization_id IN (${orgA.id}, ${orgB.id});`;
    await sql`DELETE FROM memory.document_chunks WHERE organization_id IN (${orgA.id}, ${orgB.id});`;
    await sql`DELETE FROM memory.documents WHERE organization_id IN (${orgA.id}, ${orgB.id});`;
    await sql`DELETE FROM memory.skills WHERE organization_id IN (${orgA.id}, ${orgB.id});`;
    await sql`DELETE FROM memory.memory_api_keys WHERE organization_id IN (${orgA.id}, ${orgB.id});`;
    await sql`DELETE FROM memory.datasets WHERE organization_id IN (${orgA.id}, ${orgB.id});`;
    await sql`DELETE FROM crm.organizations WHERE id IN (${orgA.id}, ${orgB.id});`;
    await sql.end({ timeout: 2 });
  });

  let dsAId = "";
  let docAId = "";

  await t.test("Atomic ingestDocumentTx writes doc, chunks, graph, pipeline_runs, outbox & metrics in ONE tx", async () => {
    const ds = await repo.createDataset({
      organizationId: orgA.id,
      name: "Bilingual KB",
      description: "Arabic and English policies"
    });
    dsAId = ds.id;

    const text = "سياسة الاسترجاع لباقة الأعمال عبر واتساب: استرداد كامل خلال 14 يوماً.\n\n# Enterprise SLA\nGuaranteed 99.9% uptime with PostgreSQL backups and WhatsApp support.";
    const chunks = chunkText(text);
    const { entities, edges } = extractEntitiesAndEdges(chunks);

    const res = await repo.ingestDocumentTx({
      organizationId: orgA.id,
      datasetId: dsAId,
      title: "Refund & SLA Policy",
      sourceRef: "manual:refund-sla",
      content: text,
      mimeType: "text/markdown",
      totalTokens: chunks.reduce((s, c) => s + c.tokenCount, 0) || estimateTokens(text),
      chunks,
      entities,
      edges
    });

    assert.ok(res);
    docAId = res.document.id;
    assert.ok(res.chunksCreated >= 1);
    assert.ok(res.nodesCreated >= 2);
    assert.equal(res.outboxEnqueued, res.chunksCreated);
    assert.equal(res.pipelineRun.status, "completed");

    const summary = await graph.getBrainsSummary(orgA.id);
    assert.equal(summary.datasets.length, 1);
    assert.equal(summary.totals.numDocuments, 1);
    assert.equal(summary.totals.numChunks, res.chunksCreated);
    assert.ok(summary.totals.numNodes >= 2);

    // Cross-tenant isolation: orgB sees 0 datasets and cannot ingest into orgA's dataset
    const dsBList = await repo.listDatasets({ organizationId: orgB.id });
    assert.equal(dsBList.length, 0);
    const denied = await repo.deleteDataset({ organizationId: orgB.id, datasetId: dsAId });
    assert.equal(denied, null);
  });

  await t.test("Bilingual GIN tsvector search finds both Arabic and English chunks strictly per tenant", async () => {
    const arHits = await repo.searchChunksFts({
      organizationId: orgA.id,
      query: "الاسترجاع واتساب",
      limit: 5
    });
    assert.ok(arHits.length >= 1, "Arabic GIN search should match chunk");
    assert.equal(arHits[0].documentId, docAId);

    const enHits = await repo.searchChunksFts({
      organizationId: orgA.id,
      query: "PostgreSQL uptime",
      limit: 5
    });
    assert.ok(enHits.length >= 1, "English GIN search should match chunk");

    const crossTenantHits = await repo.searchChunksFts({
      organizationId: orgB.id,
      query: "PostgreSQL",
      limit: 5
    });
    assert.equal(crossTenantHits.length, 0, "Cross-tenant search must return 0 hits");
  });

  await t.test("WITH RECURSIVE ... CYCLE terminates cleanly on cyclic graph A -> B -> C -> A", async () => {
    const ds = await repo.createDataset({ organizationId: orgA.id, name: "Cycle Test" });
    const [nA] = await sql`
      INSERT INTO memory.graph_nodes (organization_id, dataset_id, entity_type, label, node_kind)
      VALUES (${orgA.id}, ${ds.id}, 'Concept', 'NodeA', 'entity') RETURNING id;
    `;
    const [nB] = await sql`
      INSERT INTO memory.graph_nodes (organization_id, dataset_id, entity_type, label, node_kind)
      VALUES (${orgA.id}, ${ds.id}, 'Concept', 'NodeB', 'entity') RETURNING id;
    `;
    const [nC] = await sql`
      INSERT INTO memory.graph_nodes (organization_id, dataset_id, entity_type, label, node_kind)
      VALUES (${orgA.id}, ${ds.id}, 'Concept', 'NodeC', 'entity') RETURNING id;
    `;
    await sql`
      INSERT INTO memory.graph_edges (organization_id, dataset_id, from_node_id, to_node_id, relation_type, weight)
      VALUES
        (${orgA.id}, ${ds.id}, ${nA.id}, ${nB.id}, 'links_to', 0.9),
        (${orgA.id}, ${ds.id}, ${nB.id}, ${nC.id}, 'links_to', 0.8),
        (${orgA.id}, ${ds.id}, ${nC.id}, ${nA.id}, 'links_to', 0.7);
    `;

    const pathRes = await graph.traceShortestPath({
      organizationId: orgA.id,
      datasetId: ds.id,
      fromId: nA.id,
      toId: nC.id,
      maxHops: 4
    });
    assert.equal(pathRes.found, true);
    assert.equal(pathRes.hops, 1, "Undirected shortest path A-C should be 1 hop");

    const impact = await graph.getImpactNeighborhood({
      organizationId: orgA.id,
      nodeId: nA.id,
      maxHops: 3
    });
    assert.ok(impact);
    assert.equal(impact.affectedCount, 2, "Cycle-safe neighborhood should include B and C once");

    // Cross-tenant impact must return null
    const crossImpact = await graph.getImpactNeighborhood({
      organizationId: orgB.id,
      nodeId: nA.id,
      maxHops: 3
    });
    assert.equal(crossImpact, null);
  });

  await t.test("vector_index_outbox enforces FOR UPDATE SKIP LOCKED and monotonic lease_epoch fencing", async () => {
    const [claim1, claim2] = await Promise.all([
      repo.claimVectorOutboxBatch({ organizationId: orgA.id, limit: 1, leaseSeconds: 30 }),
      repo.claimVectorOutboxBatch({ organizationId: orgA.id, limit: 1, leaseSeconds: 30 })
    ]);

    assert.equal(claim1.length, 1);
    if (claim2.length === 1) {
      assert.notEqual(claim1[0].id, claim2[0].id, "SKIP LOCKED must prevent double-claiming the same row");
    }

    const row = claim1[0];
    assert.equal(row.leaseEpoch, 1);

    // Stale epoch (0) MUST fail to finish
    const staleOk = await repo.finishVectorOutboxItem({
      organizationId: orgA.id,
      id: row.id,
      leaseEpoch: row.leaseEpoch - 1,
      ok: true
    });
    assert.equal(staleOk, false, "Stale lease_epoch must be rejected");

    // Current epoch succeeds
    const freshOk = await repo.finishVectorOutboxItem({
      organizationId: orgA.id,
      id: row.id,
      leaseEpoch: row.leaseEpoch,
      ok: true
    });
    assert.equal(freshOk, true);
  });

  await t.test("deleteDocumentTx enqueues delete tombstones and refreshes metrics", async () => {
    const delRes = await repo.deleteDocumentTx({
      organizationId: orgA.id,
      datasetId: dsAId,
      documentId: docAId
    });
    assert.ok(delRes);
    assert.equal(delRes.deleted, true);
    assert.ok(delRes.enqueuedDeletes >= 1);

    const tombstones = await sql`
      SELECT count(*)::int AS c FROM memory.vector_index_outbox
      WHERE organization_id = ${orgA.id} AND document_id = ${docAId} AND op = 'delete';
    `;
    assert.equal(tombstones[0].c, delRes.enqueuedDeletes);
  });
});
