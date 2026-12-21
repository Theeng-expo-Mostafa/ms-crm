// src/web/i18n/index.js
// Translation helper and dictionary exporter

import ar from "./ar.js";
import en from "./en.js";

/** @type {Record<'ar' | 'en', any>} */
export const dictionaries = { ar, en };

/**
 * Resolves a dotted key path in dictionary.
 *
 * @param {'ar' | 'en'} locale
 * @param {string} keyPath e.g. "nav.inbox"
 * @param {Record<string, string>} [params]
 * @returns {string}
 */
export function t(locale, keyPath, params = {}) {
  const dict = dictionaries[locale] || dictionaries.ar;
  const parts = keyPath.split(".");
  let val = dict;
  for (const part of parts) {
    if (val && typeof val === "object" && part in val) {
      val = val[part];
    } else {
      return keyPath;
    }
  }

  if (typeof val !== "string") {
    return keyPath;
  }

  let text = val;
  for (const [k, v] of Object.entries(params)) {
    text = text.replace(new RegExp(`{${k}}`, "g"), v);
  }
  return text;
}

/**
 * Resolves a dotted key path, falling back to a default when the key is absent.
 *
 * @param {'ar' | 'en'} locale
 * @param {string} keyPath
 * @param {string} fallback
 * @returns {string}
 */
export function tOr(locale, keyPath, fallback) {
  const value = t(locale, keyPath);
  return value === keyPath ? fallback : value;
}
