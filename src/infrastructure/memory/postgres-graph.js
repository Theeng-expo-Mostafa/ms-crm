// src/infrastructure/memory/postgres-graph.js
// PostgreSQL 18.6 Graph Query Adapter (implements GraphQueryPort).
// Uses pre-computed memory.dataset_graph_metrics for summaries and native WITH RECURSIVE ... CYCLE
// for bounded shortest-path and impact-neighborhood traversals.

import {
  normalizeGraphMode,
  selectNodeIdsForMode,
  classifyNodeShape,
  pickDeterministicColor
} from "../../domain/memory/metrics.js";

/**
 * Creates the PostgreSQL Graph Query Adapter.
 * @param {import('postgres').Sql} sql
 */
export function createPostgresGraphAdapter(sql) {
  return {
    /**
     * Reads pre-computed dataset graph metrics without traversing edges (O(datasets)).
     * @param {string} organizationId
     */
    async getBrainsSummary(organizationId) {
      const rows = await sql`
        SELECT
          d.id AS dataset_id,
          d.name,
          coalesce(m.num_documents, 0)::int AS num_documents,
          coalesce(m.num_chunks, 0)::int AS num_chunks,
          coalesce(m.num_nodes, 0)::int AS num_nodes,
          coalesce(m.num_edges, 0)::int AS num_edges,
          coalesce(m.total_tokens, 0)::int AS total_tokens,
          coalesce(m.computed_at, d.updated_at) AS computed_at
        FROM memory.datasets d
        LEFT JOIN memory.dataset_graph_metrics m
          ON m.organization_id = d.organization_id AND m.dataset_id = d.id
        WHERE d.organization_id = ${organizationId}
        ORDER BY d.updated_at DESC, d.id DESC;
      `;

      const datasets = rows.map((r) => ({
        datasetId: r.dataset_id,
        name: r.name,
        numDocuments: Number(r.num_documents),
        numChunks: Number(r.num_chunks),
        numNodes: Number(r.num_nodes),
        numEdges: Number(r.num_edges),
        totalTokens: Number(r.total_tokens),
        computedAt: new Date(r.computed_at).toISOString()
      }));

      const totals = datasets.reduce(
        (acc, ds) => ({
          numDocuments: acc.numDocuments + ds.numDocuments,
          numChunks: acc.numChunks + ds.numChunks,
          numNodes: acc.numNodes + ds.numNodes,
          numEdges: acc.numEdges + ds.numEdges,
          totalTokens: acc.totalTokens + ds.totalTokens
        }),
        { numDocuments: 0, numChunks: 0, numNodes: 0, numEdges: 0, totalTokens: 0 }
      );

      return { datasets, totals };
    },

    /**
     * Fetches a bounded knowledge graph payload filtered by dataset and mode.
     * @param {{ organizationId: string, datasetId?: string | null, maxNodes?: number, mode?: string }} params
     */
    async getDatasetGraph({ organizationId, datasetId = null, maxNodes = 1000, mode: rawMode }) {
      const mode = normalizeGraphMode(rawMode);
      const safeMax = Math.max(1, Math.min(2000, Math.floor(maxNodes || 1000)));

      const allNodeRows = await sql`
        SELECT
          n.id,
          n.dataset_id,
          d.name AS dataset_name,
          n.label,
          n.entity_type,
          n.node_kind,
          n.importance,
          n.source_chunk_id,
          n.community_id,
          n.properties
        FROM memory.graph_nodes n
        JOIN memory.datasets d
          ON d.organization_id = n.organization_id AND d.id = n.dataset_id
        WHERE n.organization_id = ${organizationId}
          ${datasetId ? sql`AND n.dataset_id = ${datasetId}` : sql``}
        ORDER BY n.importance DESC, n.created_at DESC
        LIMIT ${safeMax + 250};
      `;

      const modeCandidates = allNodeRows.map((r) => ({
        id: r.id,
        nodeKind: r.node_kind,
        entityType: r.entity_type
      }));
      const selectedIds = selectNodeIdsForMode(modeCandidates, mode);

      const filteredRows = allNodeRows.filter((r) => selectedIds.has(r.id));
      const truncated = filteredRows.length > safeMax;
      const finalRows = filteredRows.slice(0, safeMax);
      const finalIds = finalRows.map((r) => r.id);

      const edgeRows = finalIds.length > 0
        ? await sql`
            SELECT
              id, dataset_id, from_node_id, to_node_id,
              relation_type, edge_class, weight, explanation, provenance_document_id
            FROM memory.graph_edges
            WHERE organization_id = ${organizationId}
              ${datasetId ? sql`AND dataset_id = ${datasetId}` : sql``}
              AND from_node_id = ANY(${finalIds})
              AND to_node_id = ANY(${finalIds});
          `
        : [];

      /** @type {Map<string, number>} */
      const degreeMap = new Map();
      for (const e of edgeRows) {
        degreeMap.set(e.from_node_id, (degreeMap.get(e.from_node_id) || 0) + 1);
        degreeMap.set(e.to_node_id, (degreeMap.get(e.to_node_id) || 0) + 1);
      }

      /** @type {Record<string, string>} */
      const byType = {};
      /** @type {Record<string, string>} */
      const bySource = {};

      const nodes = finalRows.map((r) => {
        const typeColor = byType[r.entity_type] || (byType[r.entity_type] = pickDeterministicColor(r.entity_type));
        if (!bySource[r.dataset_id]) {
          bySource[r.dataset_id] = pickDeterministicColor(r.dataset_name || r.dataset_id);
        }
        return {
          id: r.id,
          datasetId: r.dataset_id,
          datasetName: r.dataset_name,
          label: r.label,
          entityType: r.entity_type,
          nodeKind: r.node_kind,
          importance: Number(r.importance),
          sourceChunkId: r.source_chunk_id,
          communityId: r.community_id,
          properties: r.properties || {},
          degree: degreeMap.get(r.id) || 0,
          shape: classifyNodeShape(r.node_kind, r.entity_type),
          color: typeColor
        };
      });

      const links = edgeRows.map((e) => ({
        id: e.id,
        datasetId: e.dataset_id,
        source: e.from_node_id,
        target: e.to_node_id,
        relationType: e.relation_type,
        edgeClass: e.edge_class,
        weight: Number(e.weight),
        explanation: e.explanation,
        provenanceDocumentId: e.provenance_document_id
      }));

      return {
        datasetId,
        mode,
        nodes,
        links,
        colorMaps: { byType, bySource },
        truncated
      };
    },

    /**
     * Projects tenant governance structure (organization, members, roles, datasets, skills).
     * @param {string} organizationId
     */
    async getGovernanceGraph(organizationId) {
      const [org] = await sql`SELECT id, name, slug FROM crm.organizations WHERE id = ${organizationId};`;
      const members = await sql`
        SELECT u.id, u.display_name, u.email, m.role
        FROM crm.members m
        JOIN crm.users u ON u.id = m.user_id
        WHERE m.organization_id = ${organizationId} AND m.active = true;
      `;
      const datasets = await sql`
        SELECT id, name, processing_status FROM memory.datasets WHERE organization_id = ${organizationId};
      `;
      const skills = await sql`
        SELECT id, name, dataset_id, is_active FROM memory.skills WHERE organization_id = ${organizationId} AND is_active = true;
      `;

      /** @type {any[]} */
      const nodes = [];
      /** @type {any[]} */
      const links = [];
      /** @type {Record<string, string>} */
      const byType = {};
      /** @type {Record<string, string>} */
      const bySource = { governance: "#38bdf8" };

      /**
       * @param {string} id
       * @param {string} label
       * @param {string} entityType
       * @param {string} nodeKind
       * @param {number} importance
       * @param {Record<string, any>} [props]
       */
      const addNode = (id, label, entityType, nodeKind, importance, props = {}) => {
        const color = byType[entityType] || (byType[entityType] = pickDeterministicColor(entityType));
        nodes.push({
          id,
          datasetId: organizationId,
          datasetName: org?.name || "Organization",
          label,
          entityType,
          nodeKind,
          importance,
          sourceChunkId: null,
          communityId: null,
          properties: props,
          degree: 0,
          shape: classifyNodeShape(nodeKind, entityType),
          color
        });
      };

      /**
       * @param {string} id
       * @param {string} source
       * @param {string} target
       * @param {string} relationType
       * @param {string} [edgeClass]
       * @param {number} [weight]
       */
      const addLink = (id, source, target, relationType, edgeClass = "structural", weight = 0.9) => {
        links.push({
          id,
          datasetId: organizationId,
          source,
          target,
          relationType,
          edgeClass,
          weight,
          explanation: null,
          provenanceDocumentId: null
        });
      };

      if (org) {
        addNode(`org:${org.id}`, org.name, "Organization", "entity", 1.0, { slug: org.slug });
      }

      const rolesSeen = new Set();
      for (const m of members) {
        if (!rolesSeen.has(m.role)) {
          rolesSeen.add(m.role);
          addNode(`role:${m.role}`, m.role, "Role", "context", 0.8);
          if (org) addLink(`e:org-role:${m.role}`, `org:${org.id}`, `role:${m.role}`, "has_role");
        }
        addNode(`member:${m.id}`, m.display_name, "Person", "entity", 0.7, { email: m.email, role: m.role });
        addLink(`e:role-member:${m.id}`, `role:${m.role}`, `member:${m.id}`, "grants_access");
      }

      for (const d of datasets) {
        addNode(`dataset:${d.id}`, d.name, "Dataset", "document", 0.85, { status: d.processing_status });
        if (org) addLink(`e:org-ds:${d.id}`, `org:${org.id}`, `dataset:${d.id}`, "owns_dataset");
      }

      for (const s of skills) {
        addNode(`skill:${s.id}`, s.name, "Skill", "summary", 0.65);
        if (s.dataset_id) {
          addLink(`e:ds-skill:${s.id}`, `dataset:${s.dataset_id}`, `skill:${s.id}`, "has_skill", "semantic", 0.8);
        } else if (org) {
          addLink(`e:org-skill:${s.id}`, `org:${org.id}`, `skill:${s.id}`, "has_skill", "semantic", 0.75);
        }
      }

      const deg = new Map();
      for (const l of links) {
        deg.set(l.source, (deg.get(l.source) || 0) + 1);
        deg.set(l.target, (deg.get(l.target) || 0) + 1);
      }
      for (const n of nodes) n.degree = deg.get(n.id) || 0;

      return {
        datasetId: null,
        mode: "governance",
        nodes,
        links,
        colorMaps: { byType, bySource },
        truncated: false
      };
    },

    /**
     * Cycle-safe bounded shortest path traversal using PostgreSQL 18 WITH RECURSIVE ... CYCLE.
     * Treats graph edges as undirected for exploratory mindmap pathfinding.
     * @param {{ organizationId: string, datasetId: string, fromId: string, toId: string, maxHops?: number }} params
     */
    async traceShortestPath({ organizationId, datasetId, fromId, toId, maxHops = 4 }) {
      const safeHops = Math.max(1, Math.min(4, Math.floor(maxHops || 4)));

      if (fromId === toId) {
        const [single] = await sql`
          SELECT id, label, entity_type, node_kind
          FROM memory.graph_nodes
          WHERE organization_id = ${organizationId} AND dataset_id = ${datasetId} AND id = ${fromId};
        `;
        if (!single) return { found: false, hops: 0, nodeIds: [], edgeIds: [], nodes: [], edges: [] };
        return {
          found: true,
          hops: 0,
          nodeIds: [single.id],
          edgeIds: [],
          nodes: [{ id: single.id, label: single.label, entityType: single.entity_type, nodeKind: single.node_kind }],
          edges: []
        };
      }

      const [hit] = await sql`
        WITH RECURSIVE walk (node_id, depth, edge_ids, visited_nodes) AS (
          SELECT
            n.id,
            0,
            ARRAY[]::uuid[],
            ARRAY[n.id]
          FROM memory.graph_nodes n
          WHERE n.organization_id = ${organizationId}
            AND n.dataset_id = ${datasetId}
            AND n.id = ${fromId}
          UNION ALL
          SELECT
            CASE WHEN e.from_node_id = w.node_id THEN e.to_node_id ELSE e.from_node_id END AS next_node_id,
            w.depth + 1,
            w.edge_ids || e.id,
            w.visited_nodes || (CASE WHEN e.from_node_id = w.node_id THEN e.to_node_id ELSE e.from_node_id END)
          FROM walk w
          JOIN memory.graph_edges e
            ON e.organization_id = ${organizationId}
           AND e.dataset_id = ${datasetId}
           AND (e.from_node_id = w.node_id OR e.to_node_id = w.node_id)
          WHERE w.depth < ${safeHops}
            AND NOT ((CASE WHEN e.from_node_id = w.node_id THEN e.to_node_id ELSE e.from_node_id END) = ANY(w.visited_nodes))
        )
        CYCLE node_id SET is_cycle USING cycle_path
        SELECT depth, visited_nodes AS node_ids, edge_ids
        FROM walk
        WHERE node_id = ${toId} AND NOT is_cycle
        ORDER BY depth ASC
        LIMIT 1;
      `;

      if (!hit) {
        return { found: false, hops: 0, nodeIds: [], edgeIds: [], nodes: [], edges: [] };
      }

      const nodeIds = /** @type {string[]} */ (hit.node_ids);
      const edgeIds = /** @type {string[]} */ (hit.edge_ids);

      const nodeRows = await sql`
        SELECT id, label, entity_type, node_kind
        FROM memory.graph_nodes
        WHERE organization_id = ${organizationId} AND dataset_id = ${datasetId} AND id = ANY(${nodeIds});
      `;
      const edgeRows = edgeIds.length > 0
        ? await sql`
            SELECT id, from_node_id, to_node_id, relation_type, weight
            FROM memory.graph_edges
            WHERE organization_id = ${organizationId} AND dataset_id = ${datasetId} AND id = ANY(${edgeIds});
          `
        : [];

      const nodeMap = new Map(nodeRows.map((r) => [r.id, r]));
      const edgeMap = new Map(edgeRows.map((r) => [r.id, r]));

      return {
        found: true,
        hops: Number(hit.depth),
        nodeIds,
        edgeIds,
        nodes: nodeIds.flatMap((id) => {
          const r = nodeMap.get(id);
          return r ? [{ id: r.id, label: r.label, entityType: r.entity_type, nodeKind: r.node_kind }] : [];
        }),
        edges: edgeIds.flatMap((id) => {
          const e = edgeMap.get(id);
          return e ? [{ id: e.id, source: e.from_node_id, target: e.to_node_id, relationType: e.relation_type, weight: Number(e.weight) }] : [];
        })
      };
    },

    /**
     * Cycle-safe bounded impact neighborhood traversal ("what breaks without this record?").
     * @param {{ organizationId: string, nodeId: string, maxHops?: number }} params
     */
    async getImpactNeighborhood({ organizationId, nodeId, maxHops = 3 }) {
      const safeHops = Math.max(1, Math.min(3, Math.floor(maxHops || 3)));

      const [root] = await sql`
        SELECT id, dataset_id FROM memory.graph_nodes
        WHERE organization_id = ${organizationId} AND id = ${nodeId};
      `;
      if (!root) return null;

      const rows = await sql`
        WITH RECURSIVE walk (node_id, depth) AS (
          SELECT n.id, 0
          FROM memory.graph_nodes n
          WHERE n.organization_id = ${organizationId}
            AND n.dataset_id = ${root.dataset_id}
            AND n.id = ${nodeId}
          UNION ALL
          SELECT
            CASE WHEN e.from_node_id = w.node_id THEN e.to_node_id ELSE e.from_node_id END AS next_node_id,
            w.depth + 1
          FROM walk w
          JOIN memory.graph_edges e
            ON e.organization_id = ${organizationId}
           AND e.dataset_id = ${root.dataset_id}
           AND (e.from_node_id = w.node_id OR e.to_node_id = w.node_id)
          WHERE w.depth < ${safeHops}
        )
        CYCLE node_id SET is_cycle USING cycle_path
        SELECT node_id, min(depth)::int AS depth
        FROM walk
        WHERE NOT is_cycle
        GROUP BY node_id
        ORDER BY depth ASC;
      `;

      const nodeIds = rows.map((r) => r.node_id);
      const depthMap = new Map(rows.map((r) => [r.node_id, Number(r.depth)]));

      const nodeRows = await sql`
        SELECT id, dataset_id, label, entity_type, node_kind
        FROM memory.graph_nodes
        WHERE organization_id = ${organizationId} AND dataset_id = ${root.dataset_id} AND id = ANY(${nodeIds});
      `;

      const edgeRows = await sql`
        SELECT id, from_node_id, to_node_id, relation_type, weight
        FROM memory.graph_edges
        WHERE organization_id = ${organizationId}
          AND dataset_id = ${root.dataset_id}
          AND from_node_id = ANY(${nodeIds})
          AND to_node_id = ANY(${nodeIds});
      `;

      const nodes = nodeRows
        .map((r) => ({
          id: r.id,
          datasetId: r.dataset_id,
          label: r.label,
          entityType: r.entity_type,
          nodeKind: r.node_kind,
          depth: depthMap.get(r.id) ?? 0
        }))
        .sort((a, b) => a.depth - b.depth);

      return {
        rootNodeId: nodeId,
        maxHops: safeHops,
        affectedCount: Math.max(0, nodes.length - 1),
        nodes,
        edges: edgeRows.map((e) => ({
          id: e.id,
          source: e.from_node_id,
          target: e.to_node_id,
          relationType: e.relation_type,
          weight: Number(e.weight)
        }))
      };
    },

    /**
     * Finds matching knowledge graph nodes for hybrid/graph search expansion.
     * @param {{ organizationId: string, query: string, datasetId?: string | null, limit?: number }} params
     */
    async findMatchingNodes({ organizationId, query, datasetId = null, limit = 10 }) {
      const clean = query.trim();
      if (!clean) return [];
      const terms = clean.split(/\s+/).filter((t) => t.length >= 2).slice(0, 6);
      const pattern = `%${clean}%`;
      const termPatterns = terms.map((t) => `%${t}%`);
      const safeLimit = Math.max(1, Math.min(30, Math.floor(limit)));

      const rows = await sql`
        SELECT id, label, entity_type, node_kind, source_chunk_id
        FROM memory.graph_nodes
        WHERE organization_id = ${organizationId}
          ${datasetId ? sql`AND dataset_id = ${datasetId}` : sql``}
          AND (
            label ILIKE ${pattern}
            OR entity_type ILIKE ${pattern}
            ${termPatterns.length > 0 ? sql`OR label ILIKE ANY(${termPatterns})` : sql``}
          )
        ORDER BY importance DESC, created_at DESC
        LIMIT ${safeLimit};
      `;

      return rows.map((r) => ({
        id: r.id,
        label: r.label,
        entityType: r.entity_type,
        nodeKind: r.node_kind,
        sourceChunkId: r.source_chunk_id
      }));
    }
  };
}
