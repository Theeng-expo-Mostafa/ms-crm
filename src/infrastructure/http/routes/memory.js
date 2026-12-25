// src/infrastructure/http/routes/memory.js
// Hono HTTP routes for Spec 004 Memory & GraphRAG (/api/memory/*).
// Clean Architecture: validates HTTP inputs, delegates strictly to use cases, emits post-commit SSE events.

import { Hono } from "hono";
import { jsonSuccess, jsonError, isUuid, pagination, page } from "../transport.js";
import { createMemoryRepository } from "../../db/repositories/memory.js";
import { createPostgresGraphAdapter } from "../../memory/postgres-graph.js";
import { createLanceDbVectorAdapter } from "../../memory/vector-lancedb.js";
import {
  getMemoryOverviewUseCase,
  listDatasetsUseCase,
  createDatasetUseCase,
  deleteDatasetUseCase,
  listDocumentsUseCase,
  listChunksUseCase,
  ingestDocumentUseCase,
  deleteDocumentUseCase
} from "../../../application/use-cases/memory-datasets.js";
import {
  getGraphSummaryUseCase,
  getDatasetGraphUseCase,
  getGovernanceGraphUseCase,
  traceShortestPathUseCase,
  getImpactNeighborhoodUseCase
} from "../../../application/use-cases/memory-graph.js";
import { searchMemoryUseCase } from "../../../application/use-cases/memory-search.js";
import {
  listSessionsUseCase,
  getSessionStatsUseCase,
  getSessionDetailUseCase,
  listSkillsUseCase,
  createSkillUseCase,
  updateSkillUseCase,
  deleteSkillUseCase,
  listMemoryApiKeysUseCase,
  createMemoryApiKeyUseCase,
  revokeMemoryApiKeyUseCase
} from "../../../application/use-cases/memory-sessions-skills.js";

/**
 * Checks whether the authenticated session member is OWNER.
 * @param {import('hono').Context} c
 * @returns {boolean}
 */
function isOwner(c) {
  const member = /** @type {any} */ (c).get("member");
  return member?.role === "OWNER";
}

/**
 * Creates the /api/memory Hono router.
 *
 * @param {Object} deps
 * @param {import('postgres').Sql} deps.sql
 * @param {(orgId: string, event: string, data: any) => void} [deps.publishEvent]
 * @param {import('../../../application/ports/memory.port.js').MemoryVectorPort} [deps.vectorPort]
 * @returns {Hono}
 */
export function createMemoryRoutes({ sql, publishEvent, vectorPort = createLanceDbVectorAdapter() }) {
  const router = new Hono();
  const memoryRepo = createMemoryRepository(sql);
  const graphQuery = createPostgresGraphAdapter(sql);
  const baseDeps = { memoryRepo, graphQuery, vectorPort, publishEvent };

  // ---------------------------------------------------------------------------
  // 1. Overview
  // ---------------------------------------------------------------------------
  router.get("/overview", async (c) => {
    const org = /** @type {any} */ (c).get("organization");
    const overview = await getMemoryOverviewUseCase(baseDeps, { organizationId: org.id });
    return jsonSuccess(c, overview);
  });

  // ---------------------------------------------------------------------------
  // 2. Datasets & Documents
  // ---------------------------------------------------------------------------
  router.get("/datasets", async (c) => {
    const org = /** @type {any} */ (c).get("organization");
    const q = c.req.query("q");
    const status = c.req.query("status");
    const items = await listDatasetsUseCase(baseDeps, { organizationId: org.id, q, status });
    return jsonSuccess(c, { items });
  });

  router.post("/datasets", async (c) => {
    if (!isOwner(c)) return jsonError(c, "FORBIDDEN_OWNER_REQUIRED", 403);
    const org = /** @type {any} */ (c).get("organization");
    const body = await c.req.json().catch(() => ({}));
    if (typeof body.name !== "string" || !body.name.trim() || body.name.trim().length > 160) {
      return jsonError(c, "INVALID_DATASET_NAME", 400);
    }
    if (body.description !== undefined && body.description !== null && (typeof body.description !== "string" || body.description.length > 4096)) {
      return jsonError(c, "INVALID_DATASET_DESCRIPTION", 400);
    }
    const dataset = await createDatasetUseCase(baseDeps, {
      organizationId: org.id,
      name: body.name,
      description: body.description ?? null
    });
    return jsonSuccess(c, dataset, 201);
  });

  router.delete("/datasets/:id", async (c) => {
    if (!isOwner(c)) return jsonError(c, "FORBIDDEN_OWNER_REQUIRED", 403);
    const org = /** @type {any} */ (c).get("organization");
    const id = c.req.param("id");
    if (!isUuid(id)) return jsonError(c, "INVALID_ID", 400);
    const res = await deleteDatasetUseCase(baseDeps, { organizationId: org.id, datasetId: id });
    if (!res) return jsonError(c, "NOT_FOUND", 404);
    return jsonSuccess(c, res);
  });

  router.get("/datasets/:id/documents", async (c) => {
    const org = /** @type {any} */ (c).get("organization");
    const id = c.req.param("id");
    if (!isUuid(id)) return jsonError(c, "INVALID_ID", 400);
    const { limit, cursor, scope } = pagination(c);
    const rows = await listDocumentsUseCase(baseDeps, { organizationId: org.id, datasetId: id, limit, cursor: /** @type {[string, string] | undefined} */ (cursor) });
    if (!rows) return jsonError(c, "NOT_FOUND", 404);
    return jsonSuccess(c, page(rows, limit, scope));
  });

  router.post("/datasets/:id/documents", async (c) => {
    if (!isOwner(c)) return jsonError(c, "FORBIDDEN_OWNER_REQUIRED", 403);
    const org = /** @type {any} */ (c).get("organization");
    const id = c.req.param("id");
    if (!isUuid(id)) return jsonError(c, "INVALID_ID", 400);

    const body = await c.req.json().catch(() => ({}));
    const rawContent = typeof body.content === "string" ? body.content : "";
    if (typeof body.title !== "string" || !body.title.trim() || body.title.trim().length > 256) {
      return jsonError(c, "INVALID_DOCUMENT_TITLE", 400);
    }
    if (!rawContent.trim() || rawContent.length > 100000) {
      return jsonError(c, "INVALID_DOCUMENT_CONTENT", 400);
    }
    if (body.sourceRef !== undefined && body.sourceRef !== null && (typeof body.sourceRef !== "string" || body.sourceRef.length > 1024)) {
      return jsonError(c, "INVALID_SOURCE_REF", 400);
    }
    if (body.mimeType !== undefined && body.mimeType !== null && (typeof body.mimeType !== "string" || body.mimeType.length > 128)) {
      return jsonError(c, "INVALID_MIME_TYPE", 400);
    }

    try {
      const result = await ingestDocumentUseCase(baseDeps, {
        organizationId: org.id,
        datasetId: id,
        title: body.title,
        sourceRef: body.sourceRef ?? undefined,
        content: rawContent,
        mimeType: body.mimeType ?? "text/plain"
      });
      if (!result) return jsonError(c, "NOT_FOUND", 404);
      return jsonSuccess(c, result, 201);
    } catch (err) {
      if (err instanceof Error && err.message === "EMPTY_DOCUMENT_CONTENT") {
        return jsonError(c, "INVALID_DOCUMENT_CONTENT", 400);
      }
      throw err;
    }
  });

  router.delete("/datasets/:id/documents/:docId", async (c) => {
    if (!isOwner(c)) return jsonError(c, "FORBIDDEN_OWNER_REQUIRED", 403);
    const org = /** @type {any} */ (c).get("organization");
    const id = c.req.param("id");
    const docId = c.req.param("docId");
    if (!isUuid(id) || !isUuid(docId)) return jsonError(c, "INVALID_ID", 400);
    const res = await deleteDocumentUseCase(baseDeps, { organizationId: org.id, datasetId: id, documentId: docId });
    if (!res) return jsonError(c, "NOT_FOUND", 404);
    return jsonSuccess(c, res);
  });

  router.get("/datasets/:id/documents/:docId/chunks", async (c) => {
    const org = /** @type {any} */ (c).get("organization");
    const id = c.req.param("id");
    const docId = c.req.param("docId");
    if (!isUuid(id) || !isUuid(docId)) return jsonError(c, "INVALID_ID", 400);
    const items = await listChunksUseCase(baseDeps, { organizationId: org.id, datasetId: id, documentId: docId });
    if (!items) return jsonError(c, "NOT_FOUND", 404);
    return jsonSuccess(c, { items });
  });

  // ---------------------------------------------------------------------------
  // 3. Knowledge Graph & Cycle-Safe Traversal
  // ---------------------------------------------------------------------------
  router.get("/graph/summary", async (c) => {
    const org = /** @type {any} */ (c).get("organization");
    const summary = await getGraphSummaryUseCase(baseDeps, { organizationId: org.id });
    return jsonSuccess(c, summary);
  });

  router.get("/graph/governance", async (c) => {
    const org = /** @type {any} */ (c).get("organization");
    const graph = await getGovernanceGraphUseCase(baseDeps, { organizationId: org.id });
    return jsonSuccess(c, graph);
  });

  router.get("/graph/path", async (c) => {
    const org = /** @type {any} */ (c).get("organization");
    const datasetId = c.req.query("datasetId");
    const fromId = c.req.query("fromId");
    const toId = c.req.query("toId");
    const maxHops = Number(c.req.query("maxHops") ?? 4);

    if (!datasetId || !isUuid(datasetId) || !fromId || !isUuid(fromId) || !toId || !isUuid(toId)) {
      return jsonError(c, "INVALID_PATH_PARAMS", 400);
    }

    const result = await traceShortestPathUseCase(baseDeps, {
      organizationId: org.id,
      datasetId,
      fromId,
      toId,
      maxHops
    });
    return jsonSuccess(c, result);
  });

  router.get("/graph/impact/:nodeId", async (c) => {
    const org = /** @type {any} */ (c).get("organization");
    const nodeId = c.req.param("nodeId");
    if (!isUuid(nodeId)) return jsonError(c, "INVALID_ID", 400);
    const maxHops = Number(c.req.query("maxHops") ?? 3);

    const result = await getImpactNeighborhoodUseCase(baseDeps, {
      organizationId: org.id,
      nodeId,
      maxHops
    });
    if (!result) return jsonError(c, "NOT_FOUND", 404);
    return jsonSuccess(c, result);
  });

  router.get("/graph", async (c) => {
    const org = /** @type {any} */ (c).get("organization");
    const datasetIdRaw = c.req.query("datasetId");
    let datasetId = null;
    if (datasetIdRaw) {
      if (!isUuid(datasetIdRaw)) return jsonError(c, "INVALID_DATASET_ID", 400);
      const exists = await memoryRepo.datasetExists(org.id, datasetIdRaw);
      if (!exists) return jsonError(c, "NOT_FOUND", 404);
      datasetId = datasetIdRaw;
    }
    const maxNodes = Number(c.req.query("maxNodes") ?? 1000);
    const mode = c.req.query("mode") || "business";

    const graph = await getDatasetGraphUseCase(baseDeps, {
      organizationId: org.id,
      datasetId,
      maxNodes,
      mode
    });
    return jsonSuccess(c, graph);
  });

  // ---------------------------------------------------------------------------
  // 4. Hybrid Search / Recall
  // ---------------------------------------------------------------------------
  router.post("/search", async (c) => {
    const org = /** @type {any} */ (c).get("organization");
    const body = await c.req.json().catch(() => ({}));
    if (typeof body.query !== "string" || !body.query.trim() || body.query.length > 500) {
      return jsonError(c, "INVALID_SEARCH_QUERY", 400);
    }
    const apiKey = /** @type {any} */ (c).get("memoryApiKey");
    let datasetId = apiKey?.datasetId || null;
    if (body.datasetId !== undefined && body.datasetId !== null && body.datasetId !== "") {
      if (!isUuid(body.datasetId)) return jsonError(c, "INVALID_DATASET_ID", 400);
      if (apiKey?.datasetId && apiKey.datasetId !== body.datasetId) {
        return jsonError(c, "FORBIDDEN_DATASET_SCOPE", 403);
      }
      const exists = await memoryRepo.datasetExists(org.id, body.datasetId);
      if (!exists) return jsonError(c, "NOT_FOUND", 404);
      datasetId = body.datasetId;
    }
    const mode = body.mode === "text" || body.mode === "graph" || body.mode === "hybrid" ? body.mode : "hybrid";
    const limit = body.limit !== undefined ? Number(body.limit) : 10;

    const result = await searchMemoryUseCase(baseDeps, {
      organizationId: org.id,
      query: body.query,
      mode,
      datasetId,
      limit
    });
    return jsonSuccess(c, result);
  });

  // ---------------------------------------------------------------------------
  // 5. Sessions & Telemetry
  // ---------------------------------------------------------------------------
  router.get("/sessions/stats", async (c) => {
    const org = /** @type {any} */ (c).get("organization");
    const range = c.req.query("range") || "7d";
    const stats = await getSessionStatsUseCase(baseDeps, { organizationId: org.id, range });
    return jsonSuccess(c, stats);
  });

  router.get("/sessions", async (c) => {
    const org = /** @type {any} */ (c).get("organization");
    const range = c.req.query("range") || "7d";
    const { limit, cursor, scope } = pagination(c);
    const rows = await listSessionsUseCase(baseDeps, { organizationId: org.id, range, limit, cursor: /** @type {[string, string] | undefined} */ (cursor) });
    return jsonSuccess(c, page(rows, limit, scope));
  });

  router.get("/sessions/:id", async (c) => {
    const org = /** @type {any} */ (c).get("organization");
    const id = c.req.param("id");
    if (!isUuid(id)) return jsonError(c, "INVALID_ID", 400);
    const detail = await getSessionDetailUseCase(baseDeps, { organizationId: org.id, conversationId: id });
    if (!detail) return jsonError(c, "NOT_FOUND", 404);
    return jsonSuccess(c, detail);
  });

  // ---------------------------------------------------------------------------
  // 6. Procedural Skills
  // ---------------------------------------------------------------------------
  router.get("/skills", async (c) => {
    const org = /** @type {any} */ (c).get("organization");
    const q = c.req.query("q");
    const datasetIdRaw = c.req.query("datasetId");
    const includeInactive = c.req.query("includeInactive") === "true";
    let datasetId = null;
    if (datasetIdRaw) {
      if (!isUuid(datasetIdRaw)) return jsonError(c, "INVALID_DATASET_ID", 400);
      datasetId = datasetIdRaw;
    }
    const items = await listSkillsUseCase(baseDeps, {
      organizationId: org.id,
      q,
      datasetId,
      includeInactive
    });
    return jsonSuccess(c, { items });
  });

  router.post("/skills", async (c) => {
    if (!isOwner(c)) return jsonError(c, "FORBIDDEN_OWNER_REQUIRED", 403);
    const org = /** @type {any} */ (c).get("organization");
    const body = await c.req.json().catch(() => ({}));
    if (typeof body.name !== "string" || !body.name.trim() || body.name.length > 120) {
      return jsonError(c, "INVALID_SKILL_NAME", 400);
    }
    if (typeof body.body !== "string" || !body.body.trim() || body.body.length > 65536) {
      return jsonError(c, "INVALID_SKILL_BODY", 400);
    }
    if (body.datasetId !== undefined && body.datasetId !== null && body.datasetId !== "") {
      if (!isUuid(body.datasetId)) return jsonError(c, "INVALID_DATASET_ID", 400);
      const exists = await memoryRepo.datasetExists(org.id, body.datasetId);
      if (!exists) return jsonError(c, "NOT_FOUND", 404);
    }

    const skill = await createSkillUseCase(baseDeps, {
      organizationId: org.id,
      datasetId: body.datasetId || null,
      name: body.name,
      body: body.body,
      version: typeof body.version === "string" ? body.version : "1.0.0",
      maintainer: typeof body.maintainer === "string" ? body.maintainer : null,
      tags: body.tags,
      declaredTools: body.declaredTools,
      isActive: body.isActive
    });
    return jsonSuccess(c, skill, 201);
  });

  router.patch("/skills/:id", async (c) => {
    if (!isOwner(c)) return jsonError(c, "FORBIDDEN_OWNER_REQUIRED", 403);
    const org = /** @type {any} */ (c).get("organization");
    const id = c.req.param("id");
    if (!isUuid(id)) return jsonError(c, "INVALID_ID", 400);
    const body = await c.req.json().catch(() => ({}));
    if (body.datasetId !== undefined && body.datasetId !== null && body.datasetId !== "") {
      if (!isUuid(body.datasetId)) return jsonError(c, "INVALID_DATASET_ID", 400);
      const exists = await memoryRepo.datasetExists(org.id, body.datasetId);
      if (!exists) return jsonError(c, "NOT_FOUND", 404);
    }

    const updated = await updateSkillUseCase(baseDeps, { organizationId: org.id, skillId: id, patch: body });
    if (!updated) return jsonError(c, "NOT_FOUND", 404);
    return jsonSuccess(c, updated);
  });

  router.delete("/skills/:id", async (c) => {
    if (!isOwner(c)) return jsonError(c, "FORBIDDEN_OWNER_REQUIRED", 403);
    const org = /** @type {any} */ (c).get("organization");
    const id = c.req.param("id");
    if (!isUuid(id)) return jsonError(c, "INVALID_ID", 400);
    const deleted = await deleteSkillUseCase(baseDeps, { organizationId: org.id, skillId: id });
    if (!deleted) return jsonError(c, "NOT_FOUND", 404);
    return jsonSuccess(c, { deleted: true, id });
  });

  // ---------------------------------------------------------------------------
  // 7. Memory API Keys (OWNER only; plaintext returned strictly once)
  // ---------------------------------------------------------------------------
  router.get("/api-keys", async (c) => {
    if (!isOwner(c)) return jsonError(c, "FORBIDDEN_OWNER_REQUIRED", 403);
    const org = /** @type {any} */ (c).get("organization");
    const items = await listMemoryApiKeysUseCase(baseDeps, { organizationId: org.id });
    return jsonSuccess(c, { items });
  });

  router.post("/api-keys", async (c) => {
    if (!isOwner(c)) return jsonError(c, "FORBIDDEN_OWNER_REQUIRED", 403);
    const org = /** @type {any} */ (c).get("organization");
    const body = await c.req.json().catch(() => ({}));
    if (typeof body.label !== "string" || !body.label.trim() || body.label.trim().length > 160) {
      return jsonError(c, "INVALID_API_KEY_LABEL", 400);
    }
    if (body.datasetId !== undefined && body.datasetId !== null && body.datasetId !== "") {
      if (!isUuid(body.datasetId)) return jsonError(c, "INVALID_DATASET_ID", 400);
      const exists = await memoryRepo.datasetExists(org.id, body.datasetId);
      if (!exists) return jsonError(c, "NOT_FOUND", 404);
    }
    let expiresAt = null;
    if (body.expiresAt !== undefined && body.expiresAt !== null && body.expiresAt !== "") {
      const parsed = new Date(body.expiresAt);
      if (isNaN(parsed.getTime()) || parsed.getTime() <= Date.now()) {
        return jsonError(c, "INVALID_EXPIRES_AT", 400);
      }
      expiresAt = parsed.toISOString();
    }

    const result = await createMemoryApiKeyUseCase(baseDeps, {
      organizationId: org.id,
      label: body.label,
      datasetId: body.datasetId || null,
      scopes: body.scopes,
      expiresAt
    });
    return jsonSuccess(c, result, 201);
  });

  router.delete("/api-keys/:id", async (c) => {
    if (!isOwner(c)) return jsonError(c, "FORBIDDEN_OWNER_REQUIRED", 403);
    const org = /** @type {any} */ (c).get("organization");
    const id = c.req.param("id");
    if (!isUuid(id)) return jsonError(c, "INVALID_ID", 400);
    const res = await revokeMemoryApiKeyUseCase(baseDeps, { organizationId: org.id, keyId: id });
    if (!res) return jsonError(c, "NOT_FOUND", 404);
    return jsonSuccess(c, res);
  });

  return router;
}
