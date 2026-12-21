import { listConversations, listMessages, ingestMessageAtomic, updateConversationStatus } from "./db/repositories/inbox.js";
import { listStages, listLeadsByStage, moveLeadStageAtomic } from "./db/repositories/pipeline.js";
import { listContacts } from "./db/repositories/contacts.js";
import { listBookings } from "./db/repositories/bookings.js";
import { getResultsCounts } from "./db/repositories/results.js";
import { findUserByEmailAndSlug, findSessionByTokenDigest, createSession, revokeSession } from "./db/repositories/auth.js";
import { verifyPassword, generateOpaqueToken, hashToken, DUMMY_VERIFIER } from "./crypto/passwords.js";

/** @param {import("postgres").Sql} sql @returns {import("../application/ports/operations.js").Operations} */
export function createOperations(sql) {
  return {
    listConversations: listConversations.bind(null, sql),
    listMessages: listMessages.bind(null, sql),
    listStages: listStages.bind(null, sql),
    listLeadsByStage: listLeadsByStage.bind(null, sql),
    listContacts: listContacts.bind(null, sql),
    listBookings: listBookings.bind(null, sql),
    getResultsCounts: getResultsCounts.bind(null, sql),
    ingestMessageAtomic: ingestMessageAtomic.bind(null, sql),
    updateConversationStatus: updateConversationStatus.bind(null, sql),
    findUserByEmailAndSlug: findUserByEmailAndSlug.bind(null, sql),
    findSessionByTokenDigest: findSessionByTokenDigest.bind(null, sql),
    createSession: createSession.bind(null, sql),
    revokeSession: revokeSession.bind(null, sql),
    verifyPassword,
    generateOpaqueToken,
    hashToken,
    DUMMY_VERIFIER,
    moveLeadStageAtomic: moveLeadStageAtomic.bind(null, sql)
  };
}
