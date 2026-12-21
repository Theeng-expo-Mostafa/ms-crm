import { createOperations } from "../../operations.js";
// src/infrastructure/http/routes/pipeline.js
// Pipeline routes: stages, leads by stage, and atomic lead stage movement

import { Hono } from "hono";
import { listStages, listLeadsByStage } from "../../db/repositories/pipeline.js";
import { moveLeadStageUseCase } from "../../../application/use-cases/move-lead.js";
import { pagination, page, jsonSuccess, jsonError, isUuid } from "../transport.js";

/**
 * Creates pipeline router.
 *
 * @param {Object} params
 * @param {import('postgres').Sql} params.sql
 * @param {import('../events-bus.js').EventsBus} params.eventsBus
 * @returns {Hono}
 */
export function createPipelineRoutes({ sql, eventsBus }) {
  const operations = createOperations(sql);
  const router = new Hono();

  // GET /api/pipeline/stages
  router.get("/stages", async (c) => {
    const org = /** @type {any} */ (c).get("organization");
    const stages = await listStages(sql, { organizationId: org.id });

    const items = stages.map((s) => ({
      id: s.id,
      name: s.name,
      position: s.position
    }));

    return jsonSuccess(c, { items });
  });

  // GET /api/pipeline/stages/:id/leads
  router.get("/stages/:id/leads", async (c) => {
    const org = /** @type {any} */ (c).get("organization");
    const stageId = c.req.param("id");
    if (!isUuid(stageId)) {
      return jsonError(c, "INVALID_ID", 400);
    }
    const {limit, cursor, scope} = pagination(c);

    const leads = await listLeadsByStage(sql, {
      organizationId: org.id,
      stageId,
      limit: limit + 1,
      cursor
    });

    const items = leads.map((l) => ({
      id: l.id,
      contactId: l.contact_id,
      stageId: l.stage_id,
      title: l.title,
      sortKey: l.sort_key,
      createdAt: new Date(l.created_at).toISOString()
    }));
    return jsonSuccess(c, page(items, limit, scope));
  });

  // PATCH /api/pipeline/leads/:id/stage
  router.patch("/leads/:id/stage", async (c) => {
    const org = /** @type {any} */ (c).get("organization");
    const user = /** @type {any} */ (c).get("user");
    const leadId = c.req.param("id");
    if (!isUuid(leadId)) {
      return jsonError(c, "INVALID_ID", 400);
    }

    try {
      const body = await c.req.json();
      const { stageId } = body;

      if (!isUuid(stageId)) {
        return jsonError(c, "INVALID_STAGE_ID", 400);
      }

      const result = await moveLeadStageUseCase({
        organizationId: org.id,
        leadId,
        targetStageId: stageId,
        actorUserId: user.id,
        operations,
        eventsBus
      });

      return jsonSuccess(c, {
        lead: {
          id: result.lead.id,
          contactId: result.lead.contact_id,
          stageId: result.lead.stage_id,
          title: result.lead.title,
          createdAt: new Date(result.lead.created_at).toISOString()
        }
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes("Lead not found")) {
        return jsonError(c, "LEAD_NOT_FOUND", 404);
      }
      if (msg.includes("Target stage not found")) {
        return jsonError(c, "TARGET_STAGE_NOT_FOUND", 404);
      }
      return jsonError(c, "STAGE_MOVE_FAILED", 400);
    }
  });

  return router;
}
