// src/infrastructure/db/repositories/memory.js
// Tenant-scoped PostgreSQL 18.6 repository for Memory & GraphRAG (Spec 004).
// DDIA invariants:
// - Zero dual writes: ingestDocumentTx writes doc, chunks, graph, pipeline_runs, vector_index_outbox, and metrics in ONE transaction.
// - Fenced work queue: claimVectorOutboxBatch uses FOR UPDATE SKIP LOCKED + monotonic lease_epoch.
// - Delete tombstones: deleteDatasetTx / deleteDocumentTx enqueue outbox 'delete' ops before removing source rows.
// - Keyset cursor pagination on documents and sessions.
// - API key plaintext returned strictly once; only 32-byte SHA-256 digest stored.

import crypto from "node:crypto";

/**
 * Computes SHA-256 digest as a 32-byte Buffer.
 * @param {string} text
 * @returns {Buffer}
 */
function sha256Buffer(text) {
  return crypto.createHash("sha256").update(text, "utf8").digest();
}

/**
 * Converts a range string ('24h'|'7d'|'30d'|'all') to an ISO cutoff string or null.
 * @param {string} range
 * @returns {string | null}
 */
function rangeToCutoffIso(range) {
  const now = Date.now();
  if (range === "24h") return new Date(now - 24 * 3600 * 1000).toISOString();
  if (range === "7d") return new Date(now - 7 * 24 * 3600 * 1000).toISOString();
  if (range === "30d") return new Date(now - 30 * 24 * 3600 * 1000).toISOString();
  return null;
}

/**
 * Recomputes memory.dataset_graph_metrics inside an active transaction or connection.
 * @param {any} tx
 * @param {string} organizationId
 * @param {string} datasetId
 */
async function refreshDatasetMetrics(tx, organizationId, datasetId) {
  await tx`
    INSERT INTO memory.dataset_graph_metrics (
      organization_id, dataset_id, num_documents, num_chunks, num_nodes, num_edges, total_tokens, computed_at
    )
    VALUES (
      ${organizationId},
      ${datasetId},
      (SELECT count(*)::int FROM memory.documents WHERE organization_id = ${organizationId} AND dataset_id = ${datasetId}),
      (SELECT count(*)::int FROM memory.document_chunks WHERE organization_id = ${organizationId} AND dataset_id = ${datasetId}),
      (SELECT count(*)::int FROM memory.graph_nodes WHERE organization_id = ${organizationId} AND dataset_id = ${datasetId}),
      (SELECT count(*)::int FROM memory.graph_edges WHERE organization_id = ${organizationId} AND dataset_id = ${datasetId}),
      (SELECT coalesce(sum(token_count), 0)::int FROM memory.document_chunks WHERE organization_id = ${organizationId} AND dataset_id = ${datasetId}),
      now()
    )
    ON CONFLICT (organization_id, dataset_id) DO UPDATE SET
      num_documents = EXCLUDED.num_documents,
      num_chunks = EXCLUDED.num_chunks,
      num_nodes = EXCLUDED.num_nodes,
      num_edges = EXCLUDED.num_edges,
      total_tokens = EXCLUDED.total_tokens,
      computed_at = now();
  `;
}

/**
 * Creates the PostgreSQL MemoryRepository implementing MemoryRepositoryPort.
 * @param {import('postgres').Sql} sql
 */
export function createMemoryRepository(sql) {
  return {
    /**
     * @param {{ organizationId: string }} params
     */
    async getOverviewSnapshot({ organizationId }) {
      const [datasetAgg] = await sql`
        SELECT
          count(*)::int AS datasets
        FROM memory.datasets
        WHERE organization_id = ${organizationId};
      `;

      const [metricsAgg] = await sql`
        SELECT
          coalesce(sum(num_documents), 0)::int AS documents,
          coalesce(sum(num_chunks), 0)::int AS chunks,
          coalesce(sum(num_nodes), 0)::int AS nodes,
          coalesce(sum(num_edges), 0)::int AS edges,
          coalesce(sum(total_tokens), 0)::int AS chunk_tokens
        FROM memory.dataset_graph_metrics
        WHERE organization_id = ${organizationId};
      `;

      const [chunkFallback] = await sql`
        SELECT
          count(*)::int AS chunks,
          coalesce(sum(token_count), 0)::int AS chunk_tokens
        FROM memory.document_chunks
        WHERE organization_id = ${organizationId};
      `;

      const [outboxAgg] = await sql`
        SELECT
          count(DISTINCT chunk_id) FILTER (WHERE op = 'upsert' AND state = 'done')::int AS indexed_chunks,
          count(DISTINCT chunk_id) FILTER (WHERE op = 'upsert' AND state IN ('pending', 'leased', 'retry'))::int AS pending_chunks
        FROM memory.vector_index_outbox
        WHERE organization_id = ${organizationId};
      `;

      const [sessionAgg] = await sql`
        SELECT
          count(DISTINCT conversation_id)::int AS sessions,
          coalesce(sum(tokens_in), 0)::int AS tokens_in,
          coalesce(sum(tokens_out), 0)::int AS tokens_out
        FROM memory.session_turns
        WHERE organization_id = ${organizationId};
      `;

      const [skillAgg] = await sql`
        SELECT count(*)::int AS skills
        FROM memory.skills
        WHERE organization_id = ${organizationId} AND is_active = true;
      `;

      const recentRunRows = await sql`
        SELECT
          pr.id,
          pr.dataset_id,
          d.name AS dataset_name,
          pr.pipeline_type,
          pr.status,
          pr.chunks_processed,
          pr.nodes_created,
          pr.edges_created,
          pr.tokens_used,
          pr.duration_ms,
          pr.error_reason,
          pr.created_at,
          pr.completed_at
        FROM memory.pipeline_runs pr
        JOIN memory.datasets d
          ON d.organization_id = pr.organization_id AND d.id = pr.dataset_id
        WHERE pr.organization_id = ${organizationId}
        ORDER BY pr.created_at DESC, pr.id DESC
        LIMIT 8;
      `;

      const totalChunks = Math.max(Number(metricsAgg?.chunks || 0), Number(chunkFallback?.chunks || 0));
      const chunkTokens = Math.max(Number(metricsAgg?.chunk_tokens || 0), Number(chunkFallback?.chunk_tokens || 0));
      const indexedChunks = Math.min(totalChunks, Number(outboxAgg?.indexed_chunks || 0));
      const pendingChunks = Math.max(0, Number(outboxAgg?.pending_chunks || 0));

      return {
        datasets: Number(datasetAgg?.datasets || 0),
        documents: Number(metricsAgg?.documents || 0),
        chunks: totalChunks,
        chunkTokens,
        indexedChunks,
        pendingChunks,
        nodes: Number(metricsAgg?.nodes || 0),
        edges: Number(metricsAgg?.edges || 0),
        sessions: Number(sessionAgg?.sessions || 0),
        skills: Number(skillAgg?.skills || 0),
        totalTokensIn: Number(sessionAgg?.tokens_in || 0),
        totalTokensOut: Number(sessionAgg?.tokens_out || 0),
        recentRuns: recentRunRows.map((r) => ({
          id: r.id,
          datasetId: r.dataset_id,
          datasetName: r.dataset_name,
          pipelineType: r.pipeline_type,
          status: r.status,
          chunksProcessed: Number(r.chunks_processed),
          nodesCreated: Number(r.nodes_created),
          edgesCreated: Number(r.edges_created),
          tokensUsed: Number(r.tokens_used),
          durationMs: Number(r.duration_ms),
          errorReason: r.error_reason,
          createdAt: new Date(r.created_at).toISOString(),
          completedAt: r.completed_at ? new Date(r.completed_at).toISOString() : null
        }))
      };
    },

    /**
     * @param {{ organizationId: string, q?: string, status?: string }} params
     */
    async listDatasets({ organizationId, q, status }) {
      const searchPattern = q && q.trim() ? `%${q.trim()}%` : null;
      const validStatus = status && ["ready", "processing", "error"].includes(status) ? status : null;

      const rows = await sql`
        SELECT
          d.id,
          d.name,
          d.description,
          d.processing_status,
          d.error_reason,
          d.created_at,
          d.updated_at,
          coalesce(m.num_documents, 0)::int AS doc_count,
          coalesce(m.num_chunks, 0)::int AS chunk_count,
          coalesce(m.num_nodes, 0)::int AS num_nodes,
          coalesce(m.num_edges, 0)::int AS num_edges
        FROM memory.datasets d
        LEFT JOIN memory.dataset_graph_metrics m
          ON m.organization_id = d.organization_id AND m.dataset_id = d.id
        WHERE d.organization_id = ${organizationId}
          ${validStatus ? sql`AND d.processing_status = ${validStatus}` : sql``}
          ${searchPattern ? sql`AND (d.name ILIKE ${searchPattern} OR coalesce(d.description, '') ILIKE ${searchPattern})` : sql``}
        ORDER BY d.updated_at DESC, d.id DESC;
      `;

      return rows.map((r) => ({
        id: r.id,
        name: r.name,
        description: r.description,
        processingStatus: r.processing_status,
        errorReason: r.error_reason,
        docCount: Number(r.doc_count),
        chunkCount: Number(r.chunk_count),
        numNodes: Number(r.num_nodes),
        numEdges: Number(r.num_edges),
        createdAt: new Date(r.created_at).toISOString(),
        updatedAt: new Date(r.updated_at).toISOString()
      }));
    },

    /**
     * @param {{ organizationId: string, name: string, description?: string | null }} params
     */
    async createDataset({ organizationId, name, description = null }) {
      return sql.begin(async (tx) => {
        const [row] = await tx`
          INSERT INTO memory.datasets (organization_id, name, description, processing_status)
          VALUES (${organizationId}, ${name}, ${description ?? null}, 'ready')
          RETURNING id, name, description, processing_status, error_reason, created_at, updated_at;
        `;

        await tx`
          INSERT INTO memory.dataset_graph_metrics (
            organization_id, dataset_id, num_documents, num_chunks, num_nodes, num_edges, total_tokens
          ) VALUES (${organizationId}, ${row.id}, 0, 0, 0, 0, 0)
          ON CONFLICT (organization_id, dataset_id) DO NOTHING;
        `;

        return {
          id: row.id,
          name: row.name,
          description: row.description,
          processingStatus: row.processing_status,
          errorReason: row.error_reason,
          docCount: 0,
          chunkCount: 0,
          numNodes: 0,
          numEdges: 0,
          createdAt: new Date(row.created_at).toISOString(),
          updatedAt: new Date(row.updated_at).toISOString()
        };
      });
    },

    /**
     * Safely deletes a dataset inside one transaction after enqueuing vector delete tombstones.
     * @param {{ organizationId: string, datasetId: string }} params
     */
    async deleteDataset({ organizationId, datasetId }) {
      return sql.begin(async (tx) => {
        const [ds] = await tx`
          SELECT id FROM memory.datasets
          WHERE organization_id = ${organizationId} AND id = ${datasetId}
          FOR UPDATE;
        `;
        if (!ds) return null;

        const chunks = await tx`
          SELECT id, document_id, chunk_hash, embedding_version
          FROM memory.document_chunks
          WHERE organization_id = ${organizationId} AND dataset_id = ${datasetId};
        `;

        for (const ch of chunks) {
          await tx`
            INSERT INTO memory.vector_index_outbox (
              organization_id, dataset_id, document_id, chunk_id, chunk_hash, embedding_version, op, state
            ) VALUES (
              ${organizationId}, ${datasetId}, ${ch.document_id}, ${ch.id}, ${ch.chunk_hash}, ${ch.embedding_version || 'v1'}, 'delete', 'pending'
            );
          `;
        }

        // Unlink skills and API keys scoped to this dataset rather than failing FK RESTRICT
        await tx`
          UPDATE memory.skills SET dataset_id = NULL, updated_at = now()
          WHERE organization_id = ${organizationId} AND dataset_id = ${datasetId};
        `;
        await tx`
          UPDATE memory.memory_api_keys SET dataset_id = NULL
          WHERE organization_id = ${organizationId} AND dataset_id = ${datasetId};
        `;

        await tx`DELETE FROM memory.graph_edges WHERE organization_id = ${organizationId} AND dataset_id = ${datasetId};`;
        await tx`DELETE FROM memory.graph_nodes WHERE organization_id = ${organizationId} AND dataset_id = ${datasetId};`;
        await tx`DELETE FROM memory.document_chunks WHERE organization_id = ${organizationId} AND dataset_id = ${datasetId};`;
        await tx`DELETE FROM memory.documents WHERE organization_id = ${organizationId} AND dataset_id = ${datasetId};`;
        await tx`DELETE FROM memory.pipeline_runs WHERE organization_id = ${organizationId} AND dataset_id = ${datasetId};`;
        await tx`DELETE FROM memory.dataset_graph_metrics WHERE organization_id = ${organizationId} AND dataset_id = ${datasetId};`;
        await tx`DELETE FROM memory.datasets WHERE organization_id = ${organizationId} AND id = ${datasetId};`;

        return { deleted: true, id: datasetId, enqueuedDeletes: chunks.length };
      });
    },

    /**
     * Keyset-paginated list of documents for a dataset.
     * @param {{ organizationId: string, datasetId: string, limit: number, cursor?: [string, string] }} params
     */
    async listDocuments({ organizationId, datasetId, limit, cursor }) {
      const [ds] = await sql`
        SELECT id FROM memory.datasets WHERE organization_id = ${organizationId} AND id = ${datasetId};
      `;
      if (!ds) return null;

      const fetchLimit = limit + 1;
      const rows = await sql`
        SELECT
          doc.id,
          doc.dataset_id,
          doc.title,
          doc.source_ref,
          doc.mime_type,
          doc.token_count,
          doc.status,
          doc.created_at,
          (SELECT count(*)::int FROM memory.document_chunks c WHERE c.organization_id = doc.organization_id AND c.document_id = doc.id) AS chunk_count
        FROM memory.documents doc
        WHERE doc.organization_id = ${organizationId}
          AND doc.dataset_id = ${datasetId}
          ${cursor ? sql`AND (doc.created_at, doc.id) < (${cursor[0]}::timestamptz, ${cursor[1]}::uuid)` : sql``}
        ORDER BY doc.created_at DESC, doc.id DESC
        LIMIT ${fetchLimit};
      `;

      return rows.map((r) => {
        const createdIso = new Date(r.created_at).toISOString();
        return {
          sortKey: createdIso,
          id: r.id,
          datasetId: r.dataset_id,
          title: r.title,
          sourceRef: r.source_ref,
          mimeType: r.mime_type,
          tokenCount: Number(r.token_count),
          chunkCount: Number(r.chunk_count),
          status: r.status,
          createdAt: createdIso
        };
      });
    },

    /**
     * Lists ordered chunks for a document.
     * @param {{ organizationId: string, datasetId: string, documentId: string }} params
     */
    async listChunks({ organizationId, datasetId, documentId }) {
      const [doc] = await sql`
        SELECT id FROM memory.documents
        WHERE organization_id = ${organizationId} AND dataset_id = ${datasetId} AND id = ${documentId};
      `;
      if (!doc) return null;

      const rows = await sql`
        SELECT id, document_id, dataset_id, ordinal, body, token_count, embedding_version, created_at
        FROM memory.document_chunks
        WHERE organization_id = ${organizationId} AND dataset_id = ${datasetId} AND document_id = ${documentId}
        ORDER BY ordinal ASC;
      `;

      return rows.map((r) => ({
        id: r.id,
        documentId: r.document_id,
        datasetId: r.dataset_id,
        ordinal: Number(r.ordinal),
        body: r.body,
        tokenCount: Number(r.token_count),
        embeddingVersion: r.embedding_version,
        createdAt: new Date(r.created_at).toISOString()
      }));
    },

    /**
     * Atomically ingests a document + chunks + deterministic graph nodes/edges + pipeline_runs
     * + vector_index_outbox + refreshed dataset_graph_metrics in ONE PostgreSQL transaction.
     *
     * @param {Object} params
     * @param {string} params.organizationId
     * @param {string} params.datasetId
     * @param {string} params.title
     * @param {string} params.sourceRef
     * @param {string} params.content
     * @param {string} params.mimeType
     * @param {number} params.totalTokens
     * @param {Array<{ ordinal: number, body: string, tokenCount: number }>} params.chunks
     * @param {Array<{ label: string, entityType: string, nodeKind: string, importance: number, chunkOrdinal: number }>} params.entities
     * @param {Array<{ fromLabel: string, fromType: string, toLabel: string, toType: string, relationType: string, edgeClass: string, weight: number, explanation: string }>} params.edges
     */
    async ingestDocumentTx({
      organizationId,
      datasetId,
      title,
      sourceRef,
      content,
      mimeType,
      totalTokens,
      chunks,
      entities,
      edges
    }) {
      const startMs = Date.now();
      const contentHash = sha256Buffer(content);

      return sql.begin(async (tx) => {
        const [ds] = await tx`
          SELECT id FROM memory.datasets
          WHERE organization_id = ${organizationId} AND id = ${datasetId}
          FOR UPDATE;
        `;
        if (!ds) return null;

        // 1. Insert document
        const [docRow] = await tx`
          INSERT INTO memory.documents (
            organization_id, dataset_id, title, source_ref, mime_type, content_hash, token_count, status
          ) VALUES (
            ${organizationId}, ${datasetId}, ${title}, ${sourceRef}, ${mimeType}, ${contentHash}, ${totalTokens}, 'ready'
          )
          RETURNING id, dataset_id, title, source_ref, mime_type, token_count, status, created_at;
        `;
        const docId = docRow.id;

        // 2. Document graph node
        let nodesCreated = 0;
        let edgesCreated = 0;

        const [docNode] = await tx`
          INSERT INTO memory.graph_nodes (
            organization_id, dataset_id, entity_type, label, node_kind, importance, properties
          ) VALUES (
            ${organizationId}, ${datasetId}, 'Document', ${title.slice(0, 256)}, 'document', 0.85,
            ${tx.json({ documentId: docId, sourceRef, mimeType, tokenCount: totalTokens })}
          )
          RETURNING id;
        `;
        nodesCreated++;

        // 3. Chunks + chunk nodes + structural edges + vector_index_outbox
        /** @type {Map<number, { chunkId: string, nodeId: string }>} */
        const chunkRefByOrdinal = new Map();

        for (const chunk of chunks) {
          const chunkHash = sha256Buffer(chunk.body);
          const [chRow] = await tx`
            INSERT INTO memory.document_chunks (
              organization_id, dataset_id, document_id, ordinal, body, chunk_hash, token_count, embedding_version
            ) VALUES (
              ${organizationId}, ${datasetId}, ${docId}, ${chunk.ordinal}, ${chunk.body}, ${chunkHash}, ${chunk.tokenCount}, 'v1'
            )
            RETURNING id;
          `;

          const chunkLabel = `${title.slice(0, 220)} #${chunk.ordinal + 1}`;
          const [chNode] = await tx`
            INSERT INTO memory.graph_nodes (
              organization_id, dataset_id, source_chunk_id, entity_type, label, node_kind, importance, properties
            ) VALUES (
              ${organizationId}, ${datasetId}, ${chRow.id}, 'Chunk', ${chunkLabel}, 'chunk', 0.4,
              ${tx.json({ documentId: docId, ordinal: chunk.ordinal, tokenCount: chunk.tokenCount })}
            )
            RETURNING id;
          `;
          nodesCreated++;

          const [hasChunkEdge] = await tx`
            INSERT INTO memory.graph_edges (
              organization_id, dataset_id, from_node_id, to_node_id, relation_type, edge_class, weight, explanation, provenance_document_id
            ) VALUES (
              ${organizationId}, ${datasetId}, ${docNode.id}, ${chNode.id}, 'has_chunk', 'structural', 1.0,
              ${`Chunk ${chunk.ordinal + 1} of ${title.slice(0, 120)}`}, ${docId}
            )
            ON CONFLICT (organization_id, dataset_id, from_node_id, to_node_id, relation_type) DO NOTHING
            RETURNING id;
          `;
          if (hasChunkEdge) edgesCreated++;

          await tx`
            INSERT INTO memory.vector_index_outbox (
              organization_id, dataset_id, document_id, chunk_id, chunk_hash, embedding_version, op, state
            ) VALUES (
              ${organizationId}, ${datasetId}, ${docId}, ${chRow.id}, ${chunkHash}, 'v1', 'upsert', 'pending'
            );
          `;

          chunkRefByOrdinal.set(chunk.ordinal, { chunkId: chRow.id, nodeId: chNode.id });
        }

        // 4. Extracted entities (deduplicated per dataset + type + lower(label))
        /** @type {Map<string, string>} */
        const entityNodeIds = new Map();

        for (const ent of entities) {
          const chRef = chunkRefByOrdinal.get(ent.chunkOrdinal);
          const safeLabel = ent.label.slice(0, 256);
          const [entRow] = await tx`
            INSERT INTO memory.graph_nodes (
              organization_id, dataset_id, source_chunk_id, entity_type, label, node_kind, importance, properties
            ) VALUES (
              ${organizationId}, ${datasetId}, ${chRef?.chunkId ?? null}, ${ent.entityType.slice(0, 80)}, ${safeLabel}, 'entity', ${ent.importance},
              ${tx.json({ documentId: docId })}
            )
            ON CONFLICT (organization_id, dataset_id, entity_type, lower(label)) WHERE node_kind = 'entity'
            DO UPDATE SET
              importance = GREATEST(memory.graph_nodes.importance, EXCLUDED.importance)
            RETURNING id, (xmax = 0) AS inserted;
          `;
          if (entRow.inserted) nodesCreated++;

          const key = `${ent.entityType}::${ent.label.toLowerCase()}`;
          entityNodeIds.set(key, entRow.id);

          if (chRef) {
            const [mentionEdge] = await tx`
              INSERT INTO memory.graph_edges (
                organization_id, dataset_id, from_node_id, to_node_id, relation_type, edge_class, weight, explanation, provenance_document_id
              ) VALUES (
                ${organizationId}, ${datasetId}, ${chRef.nodeId}, ${entRow.id}, 'mentions', 'structural', 0.8,
                ${`Mentioned in ${title.slice(0, 100)} #${ent.chunkOrdinal + 1}`}, ${docId}
              )
              ON CONFLICT (organization_id, dataset_id, from_node_id, to_node_id, relation_type) DO NOTHING
              RETURNING id;
            `;
            if (mentionEdge) edgesCreated++;
          }
        }

        // 5. Semantic co-occurrence edges
        for (const edge of edges) {
          const fromId = entityNodeIds.get(`${edge.fromType}::${edge.fromLabel.toLowerCase()}`);
          const toId = entityNodeIds.get(`${edge.toType}::${edge.toLabel.toLowerCase()}`);
          if (!fromId || !toId || fromId === toId) continue;

          const [semEdge] = await tx`
            INSERT INTO memory.graph_edges (
              organization_id, dataset_id, from_node_id, to_node_id, relation_type, edge_class, weight, explanation, provenance_document_id
            ) VALUES (
              ${organizationId}, ${datasetId}, ${fromId}, ${toId}, ${edge.relationType.slice(0, 80)}, ${edge.edgeClass}, ${edge.weight}, ${edge.explanation.slice(0, 4096)}, ${docId}
            )
            ON CONFLICT (organization_id, dataset_id, from_node_id, to_node_id, relation_type)
            DO UPDATE SET weight = LEAST(1.0, GREATEST(memory.graph_edges.weight, EXCLUDED.weight))
            RETURNING id, (xmax = 0) AS inserted;
          `;
          if (semEdge?.inserted) edgesCreated++;
        }

        // 6. Pipeline run telemetry
        const durationMs = Math.max(1, Date.now() - startMs);
        const [runRow] = await tx`
          INSERT INTO memory.pipeline_runs (
            organization_id, dataset_id, pipeline_type, status,
            chunks_processed, nodes_created, edges_created, tokens_used, duration_ms, completed_at
          ) VALUES (
            ${organizationId}, ${datasetId}, 'cognify', 'completed',
            ${chunks.length}, ${nodesCreated}, ${edgesCreated}, ${totalTokens}, ${durationMs}, now()
          )
          RETURNING id, dataset_id, pipeline_type, status, chunks_processed, nodes_created, edges_created, tokens_used, duration_ms, error_reason, created_at, completed_at;
        `;

        // 7. Refresh derived dataset_graph_metrics & touch dataset updated_at
        await refreshDatasetMetrics(tx, organizationId, datasetId);
        await tx`
          UPDATE memory.datasets
          SET updated_at = now(), processing_status = 'ready', error_reason = NULL
          WHERE organization_id = ${organizationId} AND id = ${datasetId};
        `;

        return {
          document: {
            id: docRow.id,
            datasetId: docRow.dataset_id,
            title: docRow.title,
            sourceRef: docRow.source_ref,
            mimeType: docRow.mime_type,
            tokenCount: Number(docRow.token_count),
            chunkCount: chunks.length,
            status: docRow.status,
            createdAt: new Date(docRow.created_at).toISOString()
          },
          pipelineRun: {
            id: runRow.id,
            datasetId: runRow.dataset_id,
            pipelineType: runRow.pipeline_type,
            status: runRow.status,
            chunksProcessed: Number(runRow.chunks_processed),
            nodesCreated: Number(runRow.nodes_created),
            edgesCreated: Number(runRow.edges_created),
            tokensUsed: Number(runRow.tokens_used),
            durationMs: Number(runRow.duration_ms),
            errorReason: runRow.error_reason,
            createdAt: new Date(runRow.created_at).toISOString(),
            completedAt: runRow.completed_at ? new Date(runRow.completed_at).toISOString() : null
          },
          chunksCreated: chunks.length,
          nodesCreated,
          edgesCreated,
          outboxEnqueued: chunks.length
        };
      });
    },

    /**
     * Deletes a single document, its chunks, provenance edges, exclusive nodes, and enqueues outbox deletes.
     * @param {{ organizationId: string, datasetId: string, documentId: string }} params
     */
    async deleteDocumentTx({ organizationId, datasetId, documentId }) {
      return sql.begin(async (tx) => {
        const [doc] = await tx`
          SELECT id FROM memory.documents
          WHERE organization_id = ${organizationId} AND dataset_id = ${datasetId} AND id = ${documentId}
          FOR UPDATE;
        `;
        if (!doc) return null;

        const chunks = await tx`
          SELECT id, chunk_hash, embedding_version
          FROM memory.document_chunks
          WHERE organization_id = ${organizationId} AND dataset_id = ${datasetId} AND document_id = ${documentId};
        `;

        for (const ch of chunks) {
          await tx`
            INSERT INTO memory.vector_index_outbox (
              organization_id, dataset_id, document_id, chunk_id, chunk_hash, embedding_version, op, state
            ) VALUES (
              ${organizationId}, ${datasetId}, ${documentId}, ${ch.id}, ${ch.chunk_hash}, ${ch.embedding_version || 'v1'}, 'delete', 'pending'
            );
          `;
        }

        // Remove provenance edges first
        await tx`
          DELETE FROM memory.graph_edges
          WHERE organization_id = ${organizationId} AND dataset_id = ${datasetId}
            AND provenance_document_id = ${documentId};
        `;

        const chunkIds = chunks.map((c) => c.id);

        // Identify nodes created exclusively for this document (document node, chunk nodes, and entities whose source_chunk_id belongs to this doc)
        const removableNodes = await tx`
          SELECT id FROM memory.graph_nodes
          WHERE organization_id = ${organizationId} AND dataset_id = ${datasetId}
            AND (
              (node_kind = 'document' AND properties->>'documentId' = ${documentId})
              ${chunkIds.length > 0 ? sql`OR (node_kind = 'chunk' AND source_chunk_id = ANY(${chunkIds}))` : sql``}
              ${chunkIds.length > 0 ? sql`OR (node_kind = 'entity' AND source_chunk_id = ANY(${chunkIds}))` : sql``}
            );
        `;
        const removableNodeIds = removableNodes.map((n) => n.id);

        // Check which entity nodes are still referenced by edges from OTHER documents — preserve them by clearing source_chunk_id!
        /** @type {Set<string>} */
        const keepNodeIds = new Set();
        if (removableNodeIds.length > 0) {
          const stillLinked = await tx`
            SELECT DISTINCT n.id
            FROM memory.graph_nodes n
            JOIN memory.graph_edges e
              ON e.organization_id = n.organization_id
             AND e.dataset_id = n.dataset_id
             AND (e.from_node_id = n.id OR e.to_node_id = n.id)
            WHERE n.organization_id = ${organizationId}
              AND n.dataset_id = ${datasetId}
              AND n.node_kind = 'entity'
              AND n.id = ANY(${removableNodeIds});
          `;
          for (const row of stillLinked) keepNodeIds.add(row.id);

          const toDeleteIds = removableNodeIds.filter((id) => !keepNodeIds.has(id));
          if (keepNodeIds.size > 0) {
            await tx`
              UPDATE memory.graph_nodes SET source_chunk_id = NULL
              WHERE organization_id = ${organizationId} AND id = ANY(${Array.from(keepNodeIds)});
            `;
          }
          if (toDeleteIds.length > 0) {
            await tx`
              DELETE FROM memory.graph_edges
              WHERE organization_id = ${organizationId} AND dataset_id = ${datasetId}
                AND (from_node_id = ANY(${toDeleteIds}) OR to_node_id = ANY(${toDeleteIds}));
            `;
            await tx`
              DELETE FROM memory.graph_nodes
              WHERE organization_id = ${organizationId} AND dataset_id = ${datasetId}
                AND id = ANY(${toDeleteIds});
            `;
          }
        }

        await tx`
          DELETE FROM memory.document_chunks
          WHERE organization_id = ${organizationId} AND dataset_id = ${datasetId} AND document_id = ${documentId};
        `;
        await tx`
          DELETE FROM memory.documents
          WHERE organization_id = ${organizationId} AND dataset_id = ${datasetId} AND id = ${documentId};
        `;

        await refreshDatasetMetrics(tx, organizationId, datasetId);
        await tx`
          UPDATE memory.datasets SET updated_at = now()
          WHERE organization_id = ${organizationId} AND id = ${datasetId};
        `;

        return { deleted: true, id: documentId, datasetId, enqueuedDeletes: chunks.length };
      });
    },

    /**
     * Claims a batch of vector outbox items using FOR UPDATE SKIP LOCKED and monotonic lease_epoch fencing.
     * @param {{ organizationId?: string, limit?: number, leaseSeconds?: number }} params
     */
    async claimVectorOutboxBatch({ organizationId, limit = 10, leaseSeconds = 30 } = {}) {
      const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
      const safeLease = Math.max(5, Math.min(300, Math.floor(leaseSeconds)));

      const rows = await sql`
        WITH claimable AS (
          SELECT id
          FROM memory.vector_index_outbox
          WHERE state IN ('pending', 'retry')
            AND next_attempt_at <= now()
            ${organizationId ? sql`AND organization_id = ${organizationId}` : sql``}
          ORDER BY next_attempt_at ASC, created_at ASC, id ASC
          LIMIT ${safeLimit}
          FOR UPDATE SKIP LOCKED
        )
        UPDATE memory.vector_index_outbox o
        SET
          state = 'leased',
          lease_epoch = o.lease_epoch + 1,
          attempts = o.attempts + 1,
          leased_until = now() + make_interval(secs => ${safeLease})
        FROM claimable
        WHERE o.id = claimable.id
        RETURNING o.id, o.organization_id, o.dataset_id, o.document_id, o.chunk_id, o.chunk_hash, o.embedding_version, o.op, o.lease_epoch, o.attempts;
      `;

      return rows.map((r) => ({
        id: r.id,
        organizationId: r.organization_id,
        datasetId: r.dataset_id,
        documentId: r.document_id,
        chunkId: r.chunk_id,
        chunkHashHex: r.chunk_hash ? Buffer.from(r.chunk_hash).toString("hex") : null,
        embeddingVersion: r.embedding_version,
        op: r.op,
        leaseEpoch: Number(r.lease_epoch),
        attempts: Number(r.attempts)
      }));
    },

    /**
     * Completes or retries a claimed outbox row ONLY if lease_epoch matches (prevents stale worker overwrites).
     * @param {{ organizationId: string, id: string, leaseEpoch: number, ok: boolean, error?: string }} params
     */
    async finishVectorOutboxItem({ organizationId, id, leaseEpoch, ok, error }) {
      if (ok) {
        const rows = await sql`
          UPDATE memory.vector_index_outbox
          SET state = 'done', processed_at = now(), leased_until = NULL, last_error = NULL
          WHERE organization_id = ${organizationId}
            AND id = ${id}
            AND state = 'leased'
            AND lease_epoch = ${leaseEpoch}
          RETURNING id;
        `;
        return rows.length === 1;
      }

      const rows = await sql`
        UPDATE memory.vector_index_outbox
        SET
          state = CASE WHEN attempts >= 5 THEN 'failed' ELSE 'retry' END,
          next_attempt_at = now() + interval '15 seconds',
          leased_until = NULL,
          last_error = ${(error || "unknown error").slice(0, 1024)}
        WHERE organization_id = ${organizationId}
          AND id = ${id}
          AND state = 'leased'
          AND lease_epoch = ${leaseEpoch}
        RETURNING id;
      `;
      return rows.length === 1;
    },

    /**
     * Bilingual Arabic/English full-text search using PostgreSQL GIN index on document_chunks.search_tsv.
     * Falls back to parameterized ILIKE only when FTS yields zero rows.
     * @param {{ organizationId: string, query: string, datasetId?: string | null, limit: number }} params
     */
    async searchChunksFts({ organizationId, query, datasetId = null, limit }) {
      const cleanQuery = query.trim();
      if (!cleanQuery) return [];
      const safeLimit = Math.max(1, Math.min(50, Math.floor(limit)));

      let rows = await sql`
        WITH q AS (SELECT plainto_tsquery('simple', ${cleanQuery}) AS tsq)
        SELECT
          c.id AS chunk_id,
          c.document_id,
          c.dataset_id,
          ds.name AS dataset_name,
          doc.title,
          doc.source_ref,
          c.ordinal,
          left(c.body, 360) AS snippet,
          ts_rank_cd(c.search_tsv, q.tsq)::float8 AS score
        FROM q, memory.document_chunks c
        JOIN memory.documents doc
          ON doc.organization_id = c.organization_id AND doc.id = c.document_id
        JOIN memory.datasets ds
          ON ds.organization_id = c.organization_id AND ds.id = c.dataset_id
        WHERE c.organization_id = ${organizationId}
          ${datasetId ? sql`AND c.dataset_id = ${datasetId}` : sql``}
          AND c.search_tsv @@ q.tsq
        ORDER BY score DESC, c.created_at DESC
        LIMIT ${safeLimit};
      `;

      if (rows.length === 0) {
        const pattern = `%${cleanQuery}%`;
        rows = await sql`
          SELECT
            c.id AS chunk_id,
            c.document_id,
            c.dataset_id,
            ds.name AS dataset_name,
            doc.title,
            doc.source_ref,
            c.ordinal,
            left(c.body, 360) AS snippet,
            0.35::float8 AS score
          FROM memory.document_chunks c
          JOIN memory.documents doc
            ON doc.organization_id = c.organization_id AND doc.id = c.document_id
          JOIN memory.datasets ds
            ON ds.organization_id = c.organization_id AND ds.id = c.dataset_id
          WHERE c.organization_id = ${organizationId}
            ${datasetId ? sql`AND c.dataset_id = ${datasetId}` : sql``}
            AND (c.body ILIKE ${pattern} OR doc.title ILIKE ${pattern})
          ORDER BY c.created_at DESC
          LIMIT ${safeLimit};
        `;
      }

      if (rows.length === 0) return [];

      const chunkIds = rows.map((r) => r.chunk_id);
      const citeRows = await sql`
        SELECT source_chunk_id, id, label, entity_type
        FROM memory.graph_nodes
        WHERE organization_id = ${organizationId}
          AND source_chunk_id = ANY(${chunkIds})
          AND node_kind = 'entity';
      `;

      /** @type {Map<string, Array<{ nodeId: string, label: string, entityType: string }>>} */
      const citesByChunk = new Map();
      for (const cr of citeRows) {
        const list = citesByChunk.get(cr.source_chunk_id) || [];
        list.push({ nodeId: cr.id, label: cr.label, entityType: cr.entity_type });
        citesByChunk.set(cr.source_chunk_id, list);
      }

      return rows.map((r) => ({
        chunkId: r.chunk_id,
        documentId: r.document_id,
        datasetId: r.dataset_id,
        datasetName: r.dataset_name,
        title: r.title,
        sourceRef: r.source_ref,
        ordinal: Number(r.ordinal),
        snippet: r.snippet,
        score: Number(Number(r.score || 0).toFixed(4)),
        source: /** @type {'fts'} */ ("fts"),
        citations: citesByChunk.get(r.chunk_id) || []
      }));
    },

    /**
     * Fetches chunk DTOs by IDs strictly within the organization.
     * @param {{ organizationId: string, chunkIds: string[] }} params
     */
    async getChunksByIds({ organizationId, chunkIds }) {
      if (!chunkIds.length) return [];
      const rows = await sql`
        SELECT
          c.id AS chunk_id,
          c.document_id,
          c.dataset_id,
          ds.name AS dataset_name,
          doc.title,
          doc.source_ref,
          c.ordinal,
          left(c.body, 360) AS snippet
        FROM memory.document_chunks c
        JOIN memory.documents doc
          ON doc.organization_id = c.organization_id AND doc.id = c.document_id
        JOIN memory.datasets ds
          ON ds.organization_id = c.organization_id AND ds.id = c.dataset_id
        WHERE c.organization_id = ${organizationId}
          AND c.id = ANY(${chunkIds});
      `;
      return rows.map((r) => ({
        chunkId: r.chunk_id,
        documentId: r.document_id,
        datasetId: r.dataset_id,
        datasetName: r.dataset_name,
        title: r.title,
        sourceRef: r.source_ref,
        ordinal: Number(r.ordinal),
        snippet: r.snippet,
        score: 0.5,
        source: /** @type {'graph'} */ ("graph"),
        citations: []
      }));
    },

    /**
     * Keyset-paginated session turns grouped by conversation_id.
     * @param {{ organizationId: string, range: string, limit: number, cursor?: [string, string] }} params
     */
    async listSessions({ organizationId, range, limit, cursor }) {
      const cutoff = rangeToCutoffIso(range);
      const fetchLimit = limit + 1;

      const rows = await sql`
        WITH grouped AS (
          SELECT
            st.conversation_id,
            max(st.created_at) AS last_turn_at,
            min(st.created_at) AS created_at,
            count(*)::int AS turn_count,
            coalesce(sum(st.tokens_in), 0)::int AS tokens_in,
            coalesce(sum(st.tokens_out), 0)::int AS tokens_out,
            coalesce(sum(st.cost), 0)::float8 AS total_cost,
            coalesce(avg(nullif(st.latency_ms, 0)), 0)::int AS avg_latency_ms,
            count(*) FILTER (WHERE st.memory_state = 'saved')::int AS memory_saved_count,
            max(st.channel_prefix) AS channel_prefix,
            max(st.model_name) AS model_name
          FROM memory.session_turns st
          WHERE st.organization_id = ${organizationId}
            ${cutoff ? sql`AND st.created_at >= ${cutoff}::timestamptz` : sql``}
          GROUP BY st.conversation_id
        )
        SELECT
          g.*,
          coalesce(ct.display_name, 'Session ' || left(g.conversation_id::text, 8)) AS title,
          coalesce(conv.status, 'open') AS conv_status
        FROM grouped g
        LEFT JOIN crm.conversations conv
          ON conv.organization_id = ${organizationId} AND conv.id = g.conversation_id
        LEFT JOIN crm.contacts ct
          ON ct.organization_id = ${organizationId} AND ct.id = conv.contact_id
        WHERE 1 = 1
          ${cursor ? sql`AND (g.last_turn_at, g.conversation_id) < (${cursor[0]}::timestamptz, ${cursor[1]}::uuid)` : sql``}
        ORDER BY g.last_turn_at DESC, g.conversation_id DESC
        LIMIT ${fetchLimit};
      `;

      return rows.map((r) => {
        const sortKey = new Date(r.last_turn_at).toISOString();
        return {
          sortKey,
          id: r.conversation_id,
          conversationId: r.conversation_id,
          title: r.title,
          channelPrefix: r.channel_prefix || null,
          modelName: r.model_name || null,
          turnCount: Number(r.turn_count),
          tokensIn: Number(r.tokens_in),
          tokensOut: Number(r.tokens_out),
          estimatedCostUsd: Number(Number(r.total_cost || 0).toFixed(6)),
          avgLatencyMs: Number(r.avg_latency_ms),
          memorySavedCount: Number(r.memory_saved_count),
          status: r.memory_saved_count > 0 ? "saved" : (r.conv_status === "closed" ? "completed" : "active"),
          lastTurnAt: sortKey,
          createdAt: new Date(r.created_at).toISOString()
        };
      });
    },

    /**
     * Aggregated session stats for the requested time window.
     * @param {{ organizationId: string, range: string }} params
     */
    async getSessionStats({ organizationId, range }) {
      const cutoff = rangeToCutoffIso(range);
      const [row] = await sql`
        SELECT
          count(DISTINCT conversation_id)::int AS session_count,
          count(*)::int AS turn_count,
          count(*) FILTER (WHERE memory_state = 'saved')::int AS saved_memory_count,
          count(*) FILTER (WHERE coalesce((trace->>'error'), '') = '')::int AS ok_turns,
          coalesce(sum(tokens_in), 0)::int AS total_tokens_in,
          coalesce(sum(tokens_out), 0)::int AS total_tokens_out,
          coalesce(sum(cost), 0)::float8 AS total_cost,
          coalesce(avg(nullif(latency_ms, 0)), 0)::int AS avg_latency_ms
        FROM memory.session_turns
        WHERE organization_id = ${organizationId}
          ${cutoff ? sql`AND created_at >= ${cutoff}::timestamptz` : sql``};
      `;

      const turnCount = Number(row?.turn_count || 0);
      const okTurns = Number(row?.ok_turns || 0);

      return {
        range,
        sessionCount: Number(row?.session_count || 0),
        turnCount,
        savedMemoryCount: Number(row?.saved_memory_count || 0),
        successRate: turnCount > 0 ? Number((okTurns / turnCount).toFixed(4)) : 1,
        totalTokensIn: Number(row?.total_tokens_in || 0),
        totalTokensOut: Number(row?.total_tokens_out || 0),
        estimatedCostUsd: Number(Number(row?.total_cost || 0).toFixed(6)),
        avgLatencyMs: Number(row?.avg_latency_ms || 0)
      };
    },

    /**
     * Full ordered turn history & traces for a conversationId.
     * @param {{ organizationId: string, conversationId: string }} params
     */
    async getSessionDetail({ organizationId, conversationId }) {
      const [conv] = await sql`
        SELECT id, channel, status
        FROM crm.conversations
        WHERE organization_id = ${organizationId} AND id = ${conversationId};
      `;
      if (!conv) return null;

      const turns = await sql`
        SELECT
          id, ordinal, role, body, memory_state, model_name,
          tokens_in, tokens_out, latency_ms, cost, channel_prefix, trace, created_at
        FROM memory.session_turns
        WHERE organization_id = ${organizationId} AND conversation_id = ${conversationId}
        ORDER BY ordinal ASC;
      `;

      return {
        id: conv.id,
        conversationId: conv.id,
        channelPrefix: turns.find((t) => t.channel_prefix)?.channel_prefix || conv.channel,
        status: conv.status,
        turns: turns.map((t) => ({
          id: t.id,
          ordinal: Number(t.ordinal),
          role: t.role,
          body: t.body,
          memoryState: t.memory_state,
          modelName: t.model_name,
          tokensIn: Number(t.tokens_in),
          tokensOut: Number(t.tokens_out),
          latencyMs: Number(t.latency_ms),
          cost: Number(t.cost),
          trace: t.trace || {},
          createdAt: new Date(t.created_at).toISOString()
        }))
      };
    },

    /**
     * Lists procedural skills with optional search and dataset filter.
     * @param {{ organizationId: string, q?: string, datasetId?: string | null, includeInactive?: boolean }} params
     */
    async listSkills({ organizationId, q, datasetId = null, includeInactive = false }) {
      const searchPattern = q && q.trim() ? `%${q.trim()}%` : null;
      const rows = await sql`
        SELECT
          s.id,
          s.dataset_id,
          d.name AS dataset_name,
          s.name,
          s.body,
          s.version,
          s.maintainer,
          s.tags,
          s.declared_tools,
          s.is_active,
          s.updated_at
        FROM memory.skills s
        LEFT JOIN memory.datasets d
          ON d.organization_id = s.organization_id AND d.id = s.dataset_id
        WHERE s.organization_id = ${organizationId}
          ${includeInactive ? sql`` : sql`AND s.is_active = true`}
          ${datasetId ? sql`AND s.dataset_id = ${datasetId}` : sql``}
          ${searchPattern ? sql`AND (s.name ILIKE ${searchPattern} OR coalesce(s.maintainer, '') ILIKE ${searchPattern} OR s.body ILIKE ${searchPattern} OR array_to_string(s.tags, ' ') ILIKE ${searchPattern})` : sql``}
        ORDER BY d.name ASC NULLS LAST, s.updated_at DESC;
      `;

      return rows.map((r) => ({
        id: r.id,
        datasetId: r.dataset_id,
        datasetName: r.dataset_name,
        name: r.name,
        body: r.body,
        version: r.version,
        maintainer: r.maintainer,
        tags: Array.isArray(r.tags) ? r.tags : [],
        declaredTools: Array.isArray(r.declared_tools) ? r.declared_tools : [],
        isActive: Boolean(r.is_active),
        updatedAt: new Date(r.updated_at).toISOString()
      }));
    },

    /**
     * Creates a procedural skill.
     * @param {{ organizationId: string, datasetId?: string | null, name: string, body: string, version: string, maintainer?: string | null, tags: string[], declaredTools: string[], isActive: boolean }} params
     */
    async createSkill({ organizationId, datasetId = null, name, body, version, maintainer = null, tags, declaredTools, isActive }) {
      const [r] = await sql`
        INSERT INTO memory.skills (
          organization_id, dataset_id, name, body, version, maintainer, tags, declared_tools, is_active, updated_at
        ) VALUES (
          ${organizationId}, ${datasetId}, ${name}, ${body}, ${version}, ${maintainer}, ${tags}, ${declaredTools}, ${isActive}, now()
        )
        RETURNING id, dataset_id, name, body, version, maintainer, tags, declared_tools, is_active, updated_at;
      `;

      let datasetName = null;
      if (r.dataset_id) {
        const [d] = await sql`SELECT name FROM memory.datasets WHERE organization_id = ${organizationId} AND id = ${r.dataset_id};`;
        datasetName = d?.name ?? null;
      }

      return {
        id: r.id,
        datasetId: r.dataset_id,
        datasetName,
        name: r.name,
        body: r.body,
        version: r.version,
        maintainer: r.maintainer,
        tags: Array.isArray(r.tags) ? r.tags : [],
        declaredTools: Array.isArray(r.declared_tools) ? r.declared_tools : [],
        isActive: Boolean(r.is_active),
        updatedAt: new Date(r.updated_at).toISOString()
      };
    },

    /**
     * Updates a procedural skill partially.
     * @param {{ organizationId: string, skillId: string, patch: Record<string, any> }} params
     */
    async updateSkill({ organizationId, skillId, patch }) {
      const [existing] = await sql`
        SELECT id, dataset_id, name, body, version, maintainer, tags, declared_tools, is_active
        FROM memory.skills
        WHERE organization_id = ${organizationId} AND id = ${skillId};
      `;
      if (!existing) return null;

      const nextDatasetId = "datasetId" in patch ? patch.datasetId : existing.dataset_id;
      const nextName = patch.name ?? existing.name;
      const nextBody = patch.body ?? existing.body;
      const nextVersion = patch.version ?? existing.version;
      const nextMaintainer = "maintainer" in patch ? patch.maintainer : existing.maintainer;
      const nextTags = patch.tags ?? existing.tags;
      const nextTools = patch.declaredTools ?? existing.declared_tools;
      const nextActive = typeof patch.isActive === "boolean" ? patch.isActive : existing.is_active;

      const [r] = await sql`
        UPDATE memory.skills
        SET
          dataset_id = ${nextDatasetId},
          name = ${nextName},
          body = ${nextBody},
          version = ${nextVersion},
          maintainer = ${nextMaintainer},
          tags = ${nextTags},
          declared_tools = ${nextTools},
          is_active = ${nextActive},
          updated_at = now()
        WHERE organization_id = ${organizationId} AND id = ${skillId}
        RETURNING id, dataset_id, name, body, version, maintainer, tags, declared_tools, is_active, updated_at;
      `;

      let datasetName = null;
      if (r.dataset_id) {
        const [d] = await sql`SELECT name FROM memory.datasets WHERE organization_id = ${organizationId} AND id = ${r.dataset_id};`;
        datasetName = d?.name ?? null;
      }

      return {
        id: r.id,
        datasetId: r.dataset_id,
        datasetName,
        name: r.name,
        body: r.body,
        version: r.version,
        maintainer: r.maintainer,
        tags: Array.isArray(r.tags) ? r.tags : [],
        declaredTools: Array.isArray(r.declared_tools) ? r.declared_tools : [],
        isActive: Boolean(r.is_active),
        updatedAt: new Date(r.updated_at).toISOString()
      };
    },

    /**
     * Deletes a skill by ID scoped to organization.
     * @param {{ organizationId: string, skillId: string }} params
     */
    async deleteSkill({ organizationId, skillId }) {
      const rows = await sql`
        DELETE FROM memory.skills
        WHERE organization_id = ${organizationId} AND id = ${skillId}
        RETURNING id;
      `;
      return rows.length === 1;
    },

    /**
     * Lists non-sensitive Memory API key metadata (never exposes key_digest or plaintext).
     * @param {{ organizationId: string }} params
     */
    async listMemoryApiKeys({ organizationId }) {
      const rows = await sql`
        SELECT
          k.id,
          k.label,
          k.dataset_id,
          d.name AS dataset_name,
          k.scopes,
          k.expires_at,
          k.revoked_at,
          k.created_at
        FROM memory.memory_api_keys k
        LEFT JOIN memory.datasets d
          ON d.organization_id = k.organization_id AND d.id = k.dataset_id
        WHERE k.organization_id = ${organizationId}
        ORDER BY k.created_at DESC, k.id DESC;
      `;

      return rows.map((r) => ({
        id: r.id,
        label: r.label,
        datasetId: r.dataset_id,
        datasetName: r.dataset_name,
        scopes: Array.isArray(r.scopes) ? r.scopes : [],
        expiresAt: r.expires_at ? new Date(r.expires_at).toISOString() : null,
        revokedAt: r.revoked_at ? new Date(r.revoked_at).toISOString() : null,
        createdAt: new Date(r.created_at).toISOString()
      }));
    },

    /**
     * Creates a new Memory API key returning the raw token strictly ONCE.
     * Stores only its 32-byte SHA-256 digest.
     * @param {{ organizationId: string, label: string, datasetId?: string | null, scopes: string[], expiresAt?: string | null }} params
     */
    async createMemoryApiKey({ organizationId, label, datasetId = null, scopes, expiresAt = null }) {
      const rawBytes = crypto.randomBytes(32);
      const token = `mscrm_mem_${rawBytes.toString("hex")}`;
      const digest = sha256Buffer(token);

      const [r] = await sql`
        INSERT INTO memory.memory_api_keys (
          organization_id, dataset_id, key_digest, label, scopes, expires_at
        ) VALUES (
          ${organizationId}, ${datasetId}, ${digest}, ${label}, ${scopes}, ${expiresAt ? new Date(expiresAt).toISOString() : null}
        )
        RETURNING id, label, dataset_id, scopes, expires_at, revoked_at, created_at;
      `;

      return {
        apiKey: {
          id: r.id,
          label: r.label,
          datasetId: r.dataset_id,
          datasetName: null,
          scopes: Array.isArray(r.scopes) ? r.scopes : [],
          expiresAt: r.expires_at ? new Date(r.expires_at).toISOString() : null,
          revokedAt: r.revoked_at ? new Date(r.revoked_at).toISOString() : null,
          createdAt: new Date(r.created_at).toISOString()
        },
        token
      };
    },

    /**
     * Revokes a Memory API key idempotently.
     * @param {{ organizationId: string, keyId: string }} params
     */
    async revokeMemoryApiKey({ organizationId, keyId }) {
      const [r] = await sql`
        UPDATE memory.memory_api_keys
        SET revoked_at = coalesce(revoked_at, now())
        WHERE organization_id = ${organizationId} AND id = ${keyId}
        RETURNING id, revoked_at;
      `;
      if (!r) return null;
      return {
        revoked: true,
        id: r.id,
        revokedAt: new Date(r.revoked_at).toISOString()
      };
    },

    /**
     * Helper to verify dataset existence inside tenant scope.
     * @param {string} organizationId
     * @param {string} datasetId
     * @returns {Promise<boolean>}
     */
    async datasetExists(organizationId, datasetId) {
      const [row] = await sql`
        SELECT id FROM memory.datasets WHERE organization_id = ${organizationId} AND id = ${datasetId};
      `;
      return Boolean(row);
    },

    /**
     * Looks up an active, non-expired Memory API key by plaintext token digest.
     * Returns organization context and scope metadata only (never exposes digest).
     * @param {string} rawToken
     */
    async findActiveMemoryApiKeyByToken(rawToken) {
      if (typeof rawToken !== "string" || !rawToken.startsWith("mscrm_mem_")) return null;
      const digest = sha256Buffer(rawToken);
      const [row] = await sql`
        SELECT k.id, k.organization_id, k.dataset_id, k.scopes, o.slug AS org_slug, o.name AS org_name
        FROM memory.memory_api_keys k
        JOIN crm.organizations o ON o.id = k.organization_id
        WHERE k.key_digest = ${digest}
          AND k.revoked_at IS NULL
          AND (k.expires_at IS NULL OR k.expires_at > now());
      `;
      if (!row) return null;
      return {
        id: row.id,
        organization: { id: row.organization_id, slug: row.org_slug, name: row.org_name },
        datasetId: row.dataset_id,
        scopes: Array.isArray(row.scopes) ? row.scopes : []
      };
    }
  };
}
