import { createOperations } from "../../src/infrastructure/operations.js";
// tests/integration/auth.test.js
// Integration test suite for Authentication and Session lifecycle (T033)

import test from "node:test";
import assert from "node:assert/strict";
import postgres from "postgres";
import { loadConfig } from "../../src/infrastructure/config.js";
import { hashPassword } from "../../src/infrastructure/crypto/passwords.js";
import { login, validateSession, logout } from "../../src/application/use-cases/manage-session.js";

const config = loadConfig({ MS_CRM_ENV: "test" });
const sql = postgres(config.databaseUrl, { max: 5, onnotice: () => {} });
const operations = createOperations(sql);

test("T033 [Integration]: Authentication and Session Security Contract", async (t) => {
  // Test fixture setup
  const slug = `auth-test-${Date.now()}`;
  const [org] = await sql`
    INSERT INTO crm.organizations (slug, name)
    VALUES (${slug}, 'Auth Test Org')
    RETURNING id, slug;
  `;

  const email = `test-${Date.now()}@example.com`;
  const plainPassword = "CorrectHorseBatteryStaple!2026";
  const passwordVerifier = await hashPassword(plainPassword);

  const [user] = await sql`
    INSERT INTO crm.users (email, password_verifier, display_name)
    VALUES (${email}, ${passwordVerifier}, 'Auth User')
    RETURNING id, email, display_name;
  `;

  const [member] = await sql`
    INSERT INTO crm.members (organization_id, user_id, role, active)
    VALUES (${org.id}, ${user.id}, 'STAFF', true)
    RETURNING id;
  `;

  t.after(async () => {
    await sql`DELETE FROM crm.sessions WHERE organization_id = ${org.id};`;
    await sql`DELETE FROM crm.members WHERE organization_id = ${org.id};`;
    await sql`DELETE FROM crm.users WHERE id = ${user.id};`;
    await sql`DELETE FROM crm.organizations WHERE id = ${org.id};`;
    await sql.end({ timeout: 2 });
  });

  await t.test("Valid login creates session and returns session DTO", async () => {
    const res = await login({
      email,
      password: plainPassword,
      organizationSlug: slug,
      operations
    });

    assert.ok(res.token, "Opaque token must be returned");
    assert.equal(res.session.user.id, user.id);
    assert.equal(res.session.organization.id, org.id);
    assert.equal(res.session.role, "STAFF");
    assert.ok(new Date(res.session.expiresAt).getTime() > Date.now());

    // Validate token
    const valid = await validateSession({ token: res.token, operations });
    assert.ok(valid, "Session must be valid");
    assert.equal(valid.user.id, user.id);
  });

  await t.test("Invalid password throws INVALID_CREDENTIALS", async () => {
    await assert.rejects(
      login({
        email,
        password: "WrongPassword123",
        organizationSlug: slug,
        operations
      }),
      /INVALID_CREDENTIALS/
    );
  });

  await t.test("Inactive member throws INVALID_CREDENTIALS", async () => {
    // Temporarily deactivate member
    await sql`UPDATE crm.members SET active = false WHERE id = ${member.id};`;

    await assert.rejects(
      login({
        email,
        password: plainPassword,
        organizationSlug: slug,
        operations
      }),
      /INVALID_CREDENTIALS/
    );

    // Restore member
    await sql`UPDATE crm.members SET active = true WHERE id = ${member.id};`;
  });

  await t.test("Logout revokes session and subsequent validation returns null", async () => {
    const res = await login({
      email,
      password: plainPassword,
      organizationSlug: slug,
      operations
    });

    const revoked = await logout({ token: res.token, operations });
    assert.equal(revoked, true);

    const validAfterRevoke = await validateSession({ token: res.token, operations });
    assert.equal(validAfterRevoke, null, "Revoked session must not validate");
  });
});
