// src/application/use-cases/wa-dispatch.js
// Outbound Message Dispatch Use Case
// Coordinates send policy evaluation, deterministic guard verification, transactional outbox idempotency, and network delivery.
// Clean Architecture: Pure application layer, zero infrastructure imports, repository injected via deps.

import crypto from "node:crypto";
import { evaluateSendPolicy } from "../../domain/wa/send-policy.js";

/**
 * Dispatches an outbound message to a chat under strict policy and safety guard.
 * Releases DB transactions before network I/O.
 *
 * @param {Object} deps
 * @param {any} deps.sql
 * @param {Record<string, import('../ports/channel.port.js').ChannelPort>} deps.channelAdapters
 * @param {import('../ports/wa-gateway.port.js').IDeterministicGuard} [deps.deterministicGuard]
 * @param {import('../ports/wa-gateway.port.js').IClock} [deps.clock]
 * @param {(orgId: string, eventName: string, data: any) => void} [deps.publishEvent]
 * @param {Object} params
 * @param {string} params.organizationId
 * @param {string} params.conversationId
 * @param {string} params.actorUserId
 * @param {'human' | 'agent' | 'automation'} params.senderType
 * @param {string} [params.text]
 * @param {string} [params.templateId]
 * @param {string} params.idempotencyKey
 * @returns {Promise<{ operationId: string, state: string, messageId?: string }>}
 */
export async function dispatchOutboundMessageUseCase(deps, {
  organizationId,
  conversationId,
  actorUserId,
  senderType,
  text,
  templateId,
  idempotencyKey
}) {
  const anyDeps = /** @type {any} */ (deps);
  const { sql, channelAdapters, deterministicGuard, clock, publishEvent } = deps;
  const dispatchRepo = anyDeps.dispatchRepo;
  const now = clock ? clock.now() : new Date();

  // 1. Fetch conversation details & latest inbound message for 24h CSW evaluation
  const [conv] = await sql`
    SELECT c.*, 
      (
        SELECT provider_occurred_at
        FROM crm.messages m
        WHERE m.organization_id = ${organizationId}
          AND m.conversation_id = c.id
          AND m.direction = 'inbound'
          AND m.provider_occurred_at IS NOT NULL
        ORDER BY m.provider_occurred_at DESC
        LIMIT 1
      ) AS last_inbound_at
    FROM crm.conversations c
    WHERE c.organization_id = ${organizationId}
      AND c.id = ${conversationId};
  `;

  if (!conv) {
    const error = new Error(`Conversation not found: ${conversationId}`);
    // @ts-ignore
    error.statusCode = 404;
    throw error;
  }

  // 2. Fetch template if templateId provided
  /** @type {any} */
  let templateEntity = null;
  if (templateId) {
    const [tmpl] = await sql`
      SELECT *
      FROM wa_engine.wa_templates
      WHERE organization_id = ${organizationId}
        AND id = ${templateId};
    `;
    templateEntity = tmpl;
  }

  // 3. Deterministic Safety Guard check for AI agents & automations
  let hasGuardVerification = false;
  if (senderType === "agent" || senderType === "automation") {
    if (deterministicGuard && text) {
      const guardResult = await deterministicGuard.verifyOutbound(text, {
        organizationId,
        conversationId,
        senderType
      });
      if (!guardResult.allowed) {
        const error = new Error(`Deterministic guard rejected outbound message: ${guardResult.reason}`);
        // @ts-ignore
        error.statusCode = 422;
        // @ts-ignore
        error.code = "GUARD_REJECTED";
        throw error;
      }
      hasGuardVerification = true;
    }
  } else {
    hasGuardVerification = true;
  }

  // 4. Pure Domain Policy Evaluation
  const policy = evaluateSendPolicy({
    channel: conv.channel,
    senderType,
    text,
    template: templateEntity,
    hasGuardVerification,
    lastInboundAt: conv.last_inbound_at,
    now,
    isBaileysChannel: Boolean(conv.wa_session_id)
  });

  if (!policy.canSend) {
    const error = new Error(`Send policy violation: ${policy.reasonCode}`);
    // @ts-ignore
    error.statusCode = 422;
    // @ts-ignore
    error.code = policy.reasonCode;
    throw error;
  }

  // 5. Enqueue Outbox Task with Idempotency Key
  const eventKey = crypto
    .createHash("sha256")
    .update(`${organizationId}:${conversationId}:${idempotencyKey}`)
    .digest("hex");

  const enqueueResult = await dispatchRepo.enqueueGatewayTask(sql, {
    organizationId,
    eventKey,
    eventType: "gateway.send",
    payload: {
      conversationId,
      actorUserId,
      channel: conv.channel,
      text,
      templateId,
      recipientRef: conv.provider_chat_ref
    }
  });

  const task = enqueueResult.task;

  // 6. Execute network send (outside DB transaction)
  const adapter = channelAdapters[conv.channel];
  if (!adapter) {
    throw new Error(`No channel adapter configured for ${conv.channel}`);
  }

  try {
    const sendResult = await adapter.send({
      organizationId,
      channel: conv.channel,
      accountRef: conv.wa_session_id || conv.channel_credential_id,
      recipientRef: conv.provider_chat_ref,
      text,
      templateId,
      idempotencyKey
    });

    // Mark task succeeded
    await dispatchRepo.completeGatewayTask(sql, {
      organizationId,
      taskId: task.id
    });

    if (publishEvent) {
      publishEvent(organizationId, "wa.message.sent", {
        conversationId,
        messageId: sendResult.messageId
      });
    }

    return {
      operationId: task.id,
      state: "sent",
      messageId: sendResult.messageId
    };
  } catch (sendErr) {
    // On network failure or ambiguous error, fail task to unconfirmed / retry
    await dispatchRepo.failGatewayTask(sql, {
      organizationId,
      taskId: task.id,
      maxRetries: 3
    });

    return {
      operationId: task.id,
      state: "unconfirmed"
    };
  }
}
