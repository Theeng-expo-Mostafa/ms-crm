// tests/unit/locales.test.js
// Unit tests for Arabic / English localization parity (T036)

import test from "node:test";
import assert from "node:assert/strict";
import ar from "../../src/web/i18n/ar.js";
import en from "../../src/web/i18n/en.js";
import { t } from "../../src/web/i18n/index.js";

test("T036 [Unit]: Locale dictionary key parity and fallback behavior", async (tTest) => {
  await tTest.test("Exact 1:1 key parity between Arabic and English dictionaries", () => {
    /**
     * Recursively flattens an object to dotted keys.
     * @param {Record<string, any>} obj
     * @param {string} [prefix]
     * @returns {string[]}
     */
    function getKeys(obj, prefix = "") {
      const keys = [];
      for (const [k, v] of Object.entries(obj)) {
        const full = prefix ? `${prefix}.${k}` : k;
        if (v && typeof v === "object") {
          keys.push(...getKeys(v, full));
        } else {
          keys.push(full);
        }
      }
      return keys.sort();
    }

    const arKeys = getKeys(ar);
    const enKeys = getKeys(en);

    assert.deepEqual(arKeys, enKeys, "Arabic and English dictionaries must have identical key coverage");
  });

  await tTest.test("t() translation helper returns expected values and fallback", () => {
    assert.equal(t("ar", "nav.inbox"), "المحادثات");
    assert.equal(t("en", "nav.inbox"), "Inbox");

    // Unsupported locale falls back to Arabic
    // @ts-ignore
    assert.equal(t("fr", "nav.inbox"), "المحادثات");

    // Missing key returns keyPath
    assert.equal(t("ar", "nonexistent.key"), "nonexistent.key");
  });
});
