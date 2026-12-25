// tests/unit/architecture.test.js
// Clean Architecture & DDIA Inward Dependency & Framework Isolation Tests
// Constraints:
// - Domain layer must NOT import from infrastructure, application, web, or external frameworks
// - Application layer must NOT import from web or HTTP transport
// - Package dependencies must NOT contain banned heavy ORMs or frontend runtimes (React, Next.js, Redis, TypeORM, Prisma, NestJS)
// - No runtime imports from _references/ or Cognee

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

/**
 * @param {string} dir
 * @param {string} [ext]
 * @returns {string[]}
 */
function getAllFiles(dir, ext = ".js") {
  /** @type {string[]} */
  const results = [];
  if (!fs.existsSync(dir)) return results;
  const list = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of list) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...getAllFiles(fullPath, ext));
    } else if (entry.isFile() && fullPath.endsWith(ext)) {
      results.push(fullPath);
    }
  }
  return results;
}

test("Clean Architecture: Domain layer has zero outer layer imports and zero framework dependencies", () => {
  const domainFiles = getAllFiles(path.resolve("src/domain"));
  assert.ok(domainFiles.length > 0, "Domain files must exist");

  const bannedImportPatterns = [
    /from\s+["'].*infrastructure.*["']/,
    /from\s+["'].*application.*["']/,
    /from\s+["'].*web.*["']/,
    /from\s+["']hono["']/,
    /from\s+["']postgres["']/,
    /from\s+["']express["']/,
    /from\s+["']@nestjs.*["']/,
    /from\s+["']@whiskeysockets\/baileys["']/
  ];

  for (const file of domainFiles) {
    const content = fs.readFileSync(file, "utf8");
    for (const pattern of bannedImportPatterns) {
      assert.strictEqual(
        pattern.test(content),
        false,
        `Domain file ${path.basename(file)} violates Clean Architecture by matching banned pattern: ${pattern}`
      );
    }
  }

  // Strict check for src/domain/wa: zero Date.now() and zero node:crypto
  const waDomainFiles = getAllFiles(path.resolve("src/domain/wa"));
  assert.ok(waDomainFiles.length > 0, "WA Domain files must exist");
  for (const file of waDomainFiles) {
    const rawContent = fs.readFileSync(file, "utf8");
    // Strip comments to only analyze executable code
    const codeOnly = rawContent.replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, "");
    assert.strictEqual(
      /\bDate\.now\(\)/.test(codeOnly),
      false,
      `WA Domain file ${path.basename(file)} must not call Date.now() directly; time must be injected.`
    );
    assert.strictEqual(
      /from\s+["']node:crypto["']/.test(codeOnly),
      false,
      `WA Domain file ${path.basename(file)} must not import node:crypto; domain logic must be pure.`
    );
  }
});

test("Clean Architecture: Application Ports have zero external framework dependencies", () => {
  const portFiles = getAllFiles(path.resolve("src/application/ports"));
  assert.ok(portFiles.length > 0, "Application port files must exist");

  const bannedPortPatterns = [
    /from\s+["']postgres["']/,
    /from\s+["']hono["']/,
    /from\s+["']@whiskeysockets\/baileys["']/,
    /from\s+["'].*infrastructure.*["']/
  ];

  for (const file of portFiles) {
    const content = fs.readFileSync(file, "utf8");
    for (const pattern of bannedPortPatterns) {
      assert.strictEqual(
        pattern.test(content),
        false,
        `Port file ${path.basename(file)} contains prohibited external import: ${pattern}`
      );
    }
  }
});

test("Clean Architecture: Application layer does not depend on Web or HTTP transport layer", () => {
  const appFiles = getAllFiles(path.resolve("src/application"));
  assert.ok(appFiles.length > 0, "Application files must exist");

  const bannedPatterns = [
    /(?:from\s+|import\()[\x22\x27][^\x22\x27]*(?:infrastructure|postgres)/,
    /from\s+["'].*\/web\/.*["']/,
    /from\s+["'].*\/http\/transport.*["']/,
    /from\s+["'].*\/http\/routes.*["']/
  ];

  for (const file of appFiles) {
    const content = fs.readFileSync(file, "utf8");
    for (const pattern of bannedPatterns) {
      assert.strictEqual(
        pattern.test(content),
        false,
        `Application file ${path.basename(file)} violates inward dependency rule by importing transport/web: ${pattern}`
      );
    }
  }
});

test("Dependency Governance: No banned packages in package.json", () => {
  const pkgJsonPath = path.resolve("package.json");
  const pkg = JSON.parse(fs.readFileSync(pkgJsonPath, "utf8"));
  const allDeps = {
    ...pkg.dependencies,
    ...pkg.devDependencies
  };

  const bannedLibs = [
    "react",
    "react-dom",
    "next",
    "@nestjs/core",
    "@nestjs/common",
    "redis",
    "ioredis",
    "typeorm",
    "@prisma/client",
    "prisma",
    "sequelize"
  ];

  for (const lib of bannedLibs) {
    assert.strictEqual(
      Boolean(allDeps[lib]),
      false,
      `Banned library '${lib}' found in package.json dependencies`
    );
  }
});

test("Reference Isolation: Zero runtime source files import from _references/ or Cognee", () => {
  const srcFiles = getAllFiles(path.resolve("src"));
  assert.ok(srcFiles.length > 0, "Source files must exist");

  const bannedPatterns = [
    /_references/,
    /vocero-crm/,
    /Programs[\/\\]cognee/,
    /\bcognee\b/
  ];

  for (const file of srcFiles) {
    const content = fs.readFileSync(file, "utf8");
    const importLines = content.split("\n").filter((line) => line.trim().startsWith("import "));
    for (const line of importLines) {
      for (const pattern of bannedPatterns) {
        assert.strictEqual(
          pattern.test(line),
          false,
          `Source file ${path.basename(file)} illegal runtime reference import: ${line}`
        );
      }
    }
  }
});

test("Baileys Isolation: No static import of Baileys; only dynamic import allowed in baileys-engine.js", () => {
  const srcFiles = getAllFiles(path.resolve("src"));
  for (const file of srcFiles) {
    const content = fs.readFileSync(file, "utf8");
    const normalizedPath = file.replace(/\\/g, "/");

    // Static import is strictly banned everywhere
    const staticImportPattern = /import\s+.*from\s+["']@whiskeysockets\/baileys["']/;
    assert.strictEqual(
      staticImportPattern.test(content),
      false,
      `File ${path.basename(file)} contains static import of @whiskeysockets/baileys. Only dynamic import() is permitted.`
    );

    // If file references baileys dynamically, it MUST be baileys-engine.js
    if (content.includes("@whiskeysockets/baileys")) {
      assert.ok(
        normalizedPath.endsWith("src/infrastructure/channels/baileys-engine.js"),
        `File ${path.basename(file)} must not reference @whiskeysockets/baileys; only baileys-engine.js is permitted.`
      );
    }
  }
});

test("Clean Architecture: Memory domain layer has zero Date.now() and zero node:crypto", () => {
  const memDomainFiles = getAllFiles(path.resolve("src/domain/memory"));
  assert.ok(memDomainFiles.length > 0, "Memory domain files must exist");
  for (const file of memDomainFiles) {
    const rawContent = fs.readFileSync(file, "utf8");
    const codeOnly = rawContent.replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, "");
    assert.strictEqual(
      /\bDate\.now\(\)/.test(codeOnly),
      false,
      `Memory domain file ${path.basename(file)} must not call Date.now() directly.`
    );
    assert.strictEqual(
      /from\s+["']node:crypto["']/.test(codeOnly),
      false,
      `Memory domain file ${path.basename(file)} must not import node:crypto.`
    );
  }
});

test("LanceDB Isolation: No static import of @lancedb/lancedb; only dynamic import allowed in vector-lancedb.js", () => {
  const srcFiles = getAllFiles(path.resolve("src"));
  for (const file of srcFiles) {
    const content = fs.readFileSync(file, "utf8");
    const normalizedPath = file.replace(/\\/g, "/");

    const staticImportPattern = /import\s+.*from\s+["']@lancedb\/lancedb["']/;
    assert.strictEqual(
      staticImportPattern.test(content),
      false,
      `File ${path.basename(file)} contains static import of @lancedb/lancedb. Only dynamic import() is permitted.`
    );

    if (content.includes("@lancedb/lancedb")) {
      assert.ok(
        normalizedPath.endsWith("src/infrastructure/memory/vector-lancedb.js"),
        `File ${path.basename(file)} must not reference @lancedb/lancedb; only vector-lancedb.js is permitted.`
      );
    }
  }
});

