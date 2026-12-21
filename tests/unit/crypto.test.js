// tests/unit/crypto.test.js
// Unit tests for AES-256-GCM envelope and password scrypt hashing (T033)

import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { encryptEnvelope, decryptEnvelope, buildCanonicalAad } from "../../src/infrastructure/crypto/aes-256-gcm.js";
import { hashPassword, verifyPassword, generateOpaqueToken, hashToken, DUMMY_VERIFIER } from "../../src/infrastructure/crypto/passwords.js";

test("T033 [Unit]: Cryptographic primitives and Tamper Resistance", async (t) => {
  const testKid = "key-v1";
  const testKey = Buffer.alloc(32, 0x3a); // 32-byte key
  const keys = { [testKid]: testKey };

  const validContext = {
    schemaQualifiedTable: "crm.ai_credentials",
    field: "secret_envelope",
    organizationId: "11111111-1111-1111-1111-111111111111",
    recordId: "22222222-2222-2222-2222-222222222222"
  };

  await t.test("AES-256-GCM: Round-trip encryption and decryption", () => {
    const plaintext = "sk-live-super-secret-token-12345";
    const envelope = encryptEnvelope(plaintext, testKid, testKey, validContext);

    assert.equal(envelope.v, 1);
    assert.equal(envelope.kid, testKid);
    assert.ok(envelope.nonce);
    assert.ok(envelope.tag);
    assert.ok(envelope.ciphertext);

    const decrypted = decryptEnvelope(envelope, keys, validContext);
    assert.equal(decrypted, plaintext);
  });

  await t.test("AES-256-GCM: Tampered ciphertext or tag fails closed", () => {
    const plaintext = "confidential-data";
    const envelope = encryptEnvelope(plaintext, testKid, testKey, validContext);

    // Tamper ciphertext
    const tamperedCipher = {
      ...envelope,
      ciphertext: Buffer.from("corrupted-bytes").toString("base64url")
    };
    assert.throws(
      () => decryptEnvelope(tamperedCipher, keys, validContext),
      /Decryption failed/
    );

    // Tamper auth tag
    const tamperedTag = {
      ...envelope,
      tag: Buffer.alloc(16, 0xff).toString("base64url")
    };
    assert.throws(
      () => decryptEnvelope(tamperedTag, keys, validContext),
      /Decryption failed/
    );
  });

  await t.test("AES-256-GCM: Cross-tenant context substitution fails closed", () => {
    const envelope = encryptEnvelope("tenant-a-secret", testKid, testKey, validContext);

    const crossTenantContext = {
      ...validContext,
      organizationId: "99999999-9999-9999-9999-999999999999" // Different tenant
    };

    assert.throws(
      () => decryptEnvelope(envelope, keys, crossTenantContext),
      /Decryption failed/,
      "Mismatched organizationId in AAD must fail closed"
    );
  });

  await t.test("AES-256-GCM: Unknown key ID fails closed", () => {
    const envelope = encryptEnvelope("secret", testKid, testKey, validContext);
    assert.throws(
      () => decryptEnvelope(envelope, {}, validContext),
      /unknown or invalid key ID/
    );
  });

  await t.test("Passwords & Tokens: scrypt bounded profile and opaque tokens", async () => {
    const token = generateOpaqueToken();
    assert.ok(token.length >= 40); // 32 bytes base64url is 43 chars
    const digest = hashToken(token);
    assert.equal(digest.length, 32);

    const pass = "StrongP@ssw0rd!2026";
    const verifier = await hashPassword(pass);
    assert.ok(verifier.startsWith("scrypt$N=131072,r=8,p=1$"));

    const isMatch = await verifyPassword(pass, verifier);
    assert.equal(isMatch, true);

    const isWrong = await verifyPassword("WrongPassword", verifier);
    assert.equal(isWrong, false);

    // Dummy verifier timing test
    const dummyCheck = await verifyPassword("AnyPassword", DUMMY_VERIFIER);
    assert.equal(dummyCheck, false);
  });
});
