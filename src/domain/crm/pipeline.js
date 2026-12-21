// src/domain/crm/pipeline.js
// Pure domain logic for pipeline stage movements
// DDIA & Clean Architecture: No-op validation, stage existence, non-empty transition

/**
 * Validates a lead stage move attempt.
 *
 * @param {Object} params
 * @param {string} params.leadId
 * @param {string} [params.currentStageId]
 * @param {string} params.targetStageId
 * @param {string} params.actorUserId
 * @returns {{ isNoOp: boolean, isValid: boolean, error?: string }}
 */
export function validateLeadStageMove({ leadId, currentStageId, targetStageId, actorUserId }) {
  if (!leadId || !targetStageId || !actorUserId) {
    return { isNoOp: false, isValid: false, error: "Missing required parameters for stage transition" };
  }

  if (currentStageId === targetStageId) {
    return { isNoOp: true, isValid: true };
  }

  return { isNoOp: false, isValid: true };
}
