// src/application/use-cases/memory-sessions-skills.js
// Application use cases for Memory Sessions/Telemetry, Procedural Skills, and Memory API Keys.

const VALID_RANGES = new Set(["24h", "7d", "30d", "all"]);
const VALID_SCOPES = new Set(["read", "write", "search", "graph"]);

/**
 * @param {string | undefined} raw
 * @returns {string}
 */
function normalizeRange(raw) {
  const val = (raw || "7d").toLowerCase();
  return VALID_RANGES.has(val) ? val : "7d";
}

/**
 * @param {{ memoryRepo: import('../ports/memory.port.js').MemoryRepositoryPort }} deps
 * @param {{ organizationId: string, range?: string, limit: number, cursor?: [string, string] }} input
 */
export async function listSessionsUseCase({ memoryRepo }, { organizationId, range, limit, cursor }) {
  return memoryRepo.listSessions({
    organizationId,
    range: normalizeRange(range),
    limit,
    cursor
  });
}

/**
 * @param {{ memoryRepo: import('../ports/memory.port.js').MemoryRepositoryPort }} deps
 * @param {{ organizationId: string, range?: string }} input
 */
export async function getSessionStatsUseCase({ memoryRepo }, { organizationId, range }) {
  return memoryRepo.getSessionStats({
    organizationId,
    range: normalizeRange(range)
  });
}

/**
 * @param {{ memoryRepo: import('../ports/memory.port.js').MemoryRepositoryPort }} deps
 * @param {{ organizationId: string, conversationId: string }} input
 */
export async function getSessionDetailUseCase({ memoryRepo }, { organizationId, conversationId }) {
  return memoryRepo.getSessionDetail({ organizationId, conversationId });
}

/**
 * @param {{ memoryRepo: import('../ports/memory.port.js').MemoryRepositoryPort }} deps
 * @param {{ organizationId: string, q?: string, datasetId?: string | null, includeInactive?: boolean }} input
 */
export async function listSkillsUseCase({ memoryRepo }, { organizationId, q, datasetId = null, includeInactive = false }) {
  return memoryRepo.listSkills({ organizationId, q, datasetId, includeInactive });
}

/**
 * @param {{ memoryRepo: import('../ports/memory.port.js').MemoryRepositoryPort }} deps
 * @param {{ organizationId: string, name: string, body: string, datasetId?: string | null, version?: string, maintainer?: string | null, tags?: string[], declaredTools?: string[], isActive?: boolean }} input
 */
export async function createSkillUseCase({ memoryRepo }, input) {
  const tags = Array.isArray(input.tags) ? input.tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 20) : [];
  const declaredTools = Array.isArray(input.declaredTools) ? input.declaredTools.map((t) => String(t).trim()).filter(Boolean).slice(0, 30) : [];

  return memoryRepo.createSkill({
    organizationId: input.organizationId,
    datasetId: input.datasetId || null,
    name: input.name.trim().slice(0, 120),
    body: input.body.trim().slice(0, 65536),
    version: (input.version || "1.0.0").trim().slice(0, 32),
    maintainer: input.maintainer ? input.maintainer.trim().slice(0, 160) : null,
    tags,
    declaredTools,
    isActive: typeof input.isActive === "boolean" ? input.isActive : true
  });
}

/**
 * @param {{ memoryRepo: import('../ports/memory.port.js').MemoryRepositoryPort }} deps
 * @param {{ organizationId: string, skillId: string, patch: Record<string, any> }} input
 */
export async function updateSkillUseCase({ memoryRepo }, { organizationId, skillId, patch }) {
  /** @type {Record<string, any>} */
  const cleanPatch = {};
  if (typeof patch.name === "string" && patch.name.trim()) cleanPatch.name = patch.name.trim().slice(0, 120);
  if (typeof patch.body === "string" && patch.body.trim()) cleanPatch.body = patch.body.trim().slice(0, 65536);
  if (typeof patch.version === "string" && patch.version.trim()) cleanPatch.version = patch.version.trim().slice(0, 32);
  if ("maintainer" in patch) cleanPatch.maintainer = patch.maintainer ? String(patch.maintainer).trim().slice(0, 160) : null;
  if ("datasetId" in patch) cleanPatch.datasetId = patch.datasetId || null;
  if (Array.isArray(patch.tags)) cleanPatch.tags = patch.tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 20);
  if (Array.isArray(patch.declaredTools)) cleanPatch.declaredTools = patch.declaredTools.map((t) => String(t).trim()).filter(Boolean).slice(0, 30);
  if (typeof patch.isActive === "boolean") cleanPatch.isActive = patch.isActive;

  return memoryRepo.updateSkill({ organizationId, skillId, patch: cleanPatch });
}

/**
 * @param {{ memoryRepo: import('../ports/memory.port.js').MemoryRepositoryPort }} deps
 * @param {{ organizationId: string, skillId: string }} input
 */
export async function deleteSkillUseCase({ memoryRepo }, { organizationId, skillId }) {
  return memoryRepo.deleteSkill({ organizationId, skillId });
}

/**
 * @param {{ memoryRepo: import('../ports/memory.port.js').MemoryRepositoryPort }} deps
 * @param {{ organizationId: string }} input
 */
export async function listMemoryApiKeysUseCase({ memoryRepo }, { organizationId }) {
  return memoryRepo.listMemoryApiKeys({ organizationId });
}

/**
 * @param {{ memoryRepo: import('../ports/memory.port.js').MemoryRepositoryPort }} deps
 * @param {{ organizationId: string, label: string, datasetId?: string | null, scopes?: string[], expiresAt?: string | null }} input
 */
export async function createMemoryApiKeyUseCase({ memoryRepo }, input) {
  const rawScopes = Array.isArray(input.scopes) && input.scopes.length > 0 ? input.scopes : ["read"];
  const scopes = Array.from(new Set(rawScopes.map((s) => String(s).trim().toLowerCase()).filter((s) => VALID_SCOPES.has(s))));
  if (scopes.length === 0) scopes.push("read");

  return memoryRepo.createMemoryApiKey({
    organizationId: input.organizationId,
    label: input.label.trim().slice(0, 160),
    datasetId: input.datasetId || null,
    scopes,
    expiresAt: input.expiresAt || null
  });
}

/**
 * @param {{ memoryRepo: import('../ports/memory.port.js').MemoryRepositoryPort }} deps
 * @param {{ organizationId: string, keyId: string }} input
 */
export async function revokeMemoryApiKeyUseCase({ memoryRepo }, { organizationId, keyId }) {
  return memoryRepo.revokeMemoryApiKey({ organizationId, keyId });
}
