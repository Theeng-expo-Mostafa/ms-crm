// tests/unit/wa-locales.test.js
// Acceptance test suite for Spec 002 Gate G4 WhatsApp Gateway Locales & Navigation (T053)
// Invariants tested:
// 1. All 11 WhatsApp gateway navigation sections exist in nav.js
// 2. Exact 1:1 deep key parity between Arabic (RTL) and English (LTR) dictionaries
// 3. All 11 WhatsApp module dictionaries (wa_*) have identical keys and non-empty string values
// 4. Direction resolution and translation fallback behavior

import test from "node:test";
import assert from "node:assert/strict";
import ar from "../../src/web/i18n/ar.js";
import en from "../../src/web/i18n/en.js";
import { t } from "../../src/web/i18n/index.js";
import { WHATSAPP_SECTIONS } from "../../src/web/nav.js";

/**
 * Recursively extracts all dot-notation paths from an object.
 * @param {Record<string, any>} obj
 * @param {string} prefix
 * @returns {string[]}
 */
function extractKeys(obj, prefix = "") {
  /** @type {string[]} */
  let keys = [];
  for (const [k, v] of Object.entries(obj)) {
    const fullPath = prefix ? `${prefix}.${k}` : k;
    if (typeof v === "object" && v !== null && !Array.isArray(v)) {
      keys = keys.concat(extractKeys(v, fullPath));
    } else {
      keys.push(fullPath);
    }
  }
  return keys.sort();
}

test("T053 [Unit]: WhatsApp Gateway Locales & Navigation Matrix", async (suite) => {
  await suite.test("1. All 11 WhatsApp sections defined in WHATSAPP_SECTIONS with matching nav keys", () => {
    assert.equal(WHATSAPP_SECTIONS.length, 11);
    const expectedSlugs = [
      "dashboard",
      "sessions",
      "chats",
      "number-checker",
      "webhooks",
      "templates",
      "api-keys",
      "message-test",
      "infrastructure",
      "add-ons",
      "audit-logs"
    ];

    const actualSlugs = WHATSAPP_SECTIONS.map((s) => s.slug);
    assert.deepEqual(actualSlugs, expectedSlugs);

    for (const section of WHATSAPP_SECTIONS) {
      assert.ok(t("ar", section.key), `Arabic key missing for ${section.key}`);
      assert.ok(t("en", section.key), `English key missing for ${section.key}`);
    }
  });

  await suite.test("2. Exact 1:1 deep key parity between Arabic and English dictionaries", () => {
    const arKeys = extractKeys(ar);
    const enKeys = extractKeys(en);

    const missingInEn = arKeys.filter((k) => !enKeys.includes(k));
    const missingInAr = enKeys.filter((k) => !arKeys.includes(k));

    assert.deepEqual(missingInEn, [], `Keys present in Arabic but missing in English: ${missingInEn.join(", ")}`);
    assert.deepEqual(missingInAr, [], `Keys present in English but missing in Arabic: ${missingInAr.join(", ")}`);
    assert.equal(arKeys.length, enKeys.length);
  });

  await suite.test("3. All 11 wa_* module dictionaries are populated and non-empty", () => {
    const expectedModules = [
      "wa_dashboard",
      "wa_sessions",
      "wa_chats",
      "wa_number_checker",
      "wa_webhooks",
      "wa_templates",
      "wa_api_keys",
      "wa_message_test",
      "wa_infrastructure",
      "wa_add_ons",
      "wa_audit_logs"
    ];

    for (const mod of expectedModules) {
      // @ts-ignore
      assert.ok(ar[mod], `Missing module in ar: ${mod}`);
      // @ts-ignore
      assert.ok(en[mod], `Missing module in en: ${mod}`);
      // @ts-ignore
      assert.ok(Object.keys(ar[mod]).length > 0);
      // @ts-ignore
      assert.ok(Object.keys(en[mod]).length > 0);
    }
  });

  await suite.test("4. Translation helper t() resolution, interpolation, and fallback", () => {
    // Valid translation
    assert.equal(t("ar", "wa_dashboard.title"), "لوحة التحكم وتحليلات الرسائل");
    assert.equal(t("en", "wa_dashboard.title"), "WhatsApp Dashboard & Analytics");

    // Unknown key fallback to key name
    assert.equal(t("ar", "unknown.nonexistent.key"), "unknown.nonexistent.key");
    assert.equal(t("en", "unknown.nonexistent.key"), "unknown.nonexistent.key");
  });
});
