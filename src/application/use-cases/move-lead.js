// src/application/use-cases/move-lead.js
// Use case for atomically moving a lead across pipeline stages and publishing events


/**
 * Moves a lead to a new stage and emits a live change event post-commit.
 *
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} params.leadId
 * @param {string} params.targetStageId
 * @param {string} params.actorUserId
 * @param {import('../ports/operations.js').Operations} params.operations
 * @param {{publish: (org: string, name: string, event: import('../ports/events.port.js').CrmChangeEvent) => void}} [params.eventsBus]
 * @returns {Promise<{ moved: boolean, lead: any }>}
 */
export async function moveLeadStageUseCase({
  organizationId,
  leadId,
  targetStageId,
  actorUserId,
  operations,
  eventsBus
}) {
  const result = await operations.moveLeadStageAtomic({
    organizationId,
    leadId,
    targetStageId,
    actorUserId
  });

  if (result.moved && eventsBus) {
    eventsBus.publish(organizationId, "crm.changed", {
      resource: "pipeline",
      id: leadId
    });
  }

  return { moved: result.moved, lead: result.lead };
}
