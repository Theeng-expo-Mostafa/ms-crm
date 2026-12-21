// src/infrastructure/db/repositories/pipeline.js
// Pipeline stages, leads, atomic stage transition and outbox emission
// DDIA: Transactional locking (FOR UPDATE), append-only history, atomic outbox write

import { validateLeadStageMove } from "../../../domain/crm/pipeline.js";

/**
 * Lists pipeline stages for an organization in ascending position order.
 *
 * @param {import('postgres').Sql} sql
 * @param {Object} params
 * @param {string} params.organizationId
 * @returns {Promise<Array<any>>}
 */
export async function listStages(sql, { organizationId }) {
  return sql`
    SELECT *
    FROM crm.pipeline_stages
    WHERE organization_id = ${organizationId}
    ORDER BY position ASC;
  `;
}

/**
 * Lists leads in a specific stage ordered by created_at DESC.
 *
 * @param {import('postgres').Sql} sql
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} params.stageId
 * @param {number} [params.limit]
 * @param {string[]} [params.cursor]
 * @returns {Promise<Array<any>>}
 */
export async function listLeadsByStage(sql, { organizationId, stageId, limit = 50, cursor }) {
  return cursor
    ? sql`
        SELECT l.*, l.created_at::text AS sort_key, c.display_name AS contact_name, c.phone AS contact_phone
        FROM crm.leads l
        JOIN crm.contacts c ON c.organization_id = l.organization_id AND c.id = l.contact_id
        WHERE l.organization_id = ${organizationId}
          AND l.stage_id = ${stageId}
          AND (l.created_at, l.id) < (${cursor[0]}, ${cursor[1]})
        ORDER BY l.created_at DESC, l.id DESC
        LIMIT ${limit};
      `
    : sql`
        SELECT l.*, l.created_at::text AS sort_key, c.display_name AS contact_name, c.phone AS contact_phone
        FROM crm.leads l
        JOIN crm.contacts c ON c.organization_id = l.organization_id AND c.id = l.contact_id
        WHERE l.organization_id = ${organizationId}
          AND l.stage_id = ${stageId}
        ORDER BY l.created_at DESC, l.id DESC
        LIMIT ${limit};
      `;
}

/**
 * Moves a lead to a new stage atomically:
 * 1. Locks the lead row FOR UPDATE
 * 2. Checks if destination is identical (no-op)
 * 3. Updates lead stage
 * 4. Appends to lead_stage_events (append-only)
 * 5. Inserts an outbox row in the same transaction
 *
 * @param {import('postgres').Sql} sql
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} params.leadId
 * @param {string} params.targetStageId
 * @param {string} params.actorUserId
 * @returns {Promise<{ moved: boolean, isNoOp: boolean, lead: any, event?: any, outbox?: any }>}
 */
export async function moveLeadStageAtomic(sql, { organizationId, leadId, targetStageId, actorUserId }) {
  return sql.begin(async (tx) => {
    // 1. Lock the lead
    const [lead] = await tx`
      SELECT *
      FROM crm.leads
      WHERE organization_id = ${organizationId}
        AND id = ${leadId}
      FOR UPDATE;
    `;

    if (!lead) {
      throw new Error(`Lead not found or tenant mismatch: ${leadId}`);
    }

    const validation = validateLeadStageMove({
      leadId,
      currentStageId: lead.stage_id,
      targetStageId,
      actorUserId
    });

    if (!validation.isValid) {
      throw new Error(validation.error ?? "Invalid stage move");
    }

    if (validation.isNoOp) {
      return { moved: false, isNoOp: true, lead };
    }

    // Verify target stage exists in the same tenant
    const [targetStage] = await tx`
      SELECT id, name
      FROM crm.pipeline_stages
      WHERE organization_id = ${organizationId}
        AND id = ${targetStageId};
    `;

    if (!targetStage) {
      throw new Error(`Target stage not found in organization: ${targetStageId}`);
    }

    const previousStageId = lead.stage_id;

    // 2. Update lead stage
    const [updatedLead] = await tx`
      UPDATE crm.leads
      SET stage_id = ${targetStageId}
      WHERE organization_id = ${organizationId}
        AND id = ${leadId}
      RETURNING *;
    `;

    // 3. Append to lead_stage_events (immutable)
    const [stageEvent] = await tx`
      INSERT INTO crm.lead_stage_events (
        organization_id,
        lead_id,
        from_stage_id,
        to_stage_id,
        actor_user_id
      ) VALUES (
        ${organizationId},
        ${leadId},
        ${previousStageId},
        ${targetStageId},
        ${actorUserId}
      )
      RETURNING *;
    `;

    // 4. Insert transactional outbox event
    const eventKey = `lead_stage_event:${stageEvent.id}`;
    const [outboxRow] = await tx`
      INSERT INTO crm.dispatch_outbox (
        organization_id,
        event_key,
        event_type,
        payload,
        state
      ) VALUES (
        ${organizationId},
        ${eventKey},
        'lead.stage_moved',
        ${{
          leadId,
          fromStageId: previousStageId,
          toStageId: targetStageId,
          actorUserId,
          eventId: stageEvent.id,
          movedAt: stageEvent.created_at
        }},
        'pending'
      )
      RETURNING *;
    `;

    return {
      moved: true,
      isNoOp: false,
      lead: updatedLead,
      event: stageEvent,
      outbox: outboxRow
    };
  });
}
