// src/infrastructure/http/locale.js
// Locale resolution and HTML direction helpers

/**
 * Resolves locale from request cookie header.
 * Defaults to 'ar' if absent or invalid.
 *
 * @param {import('hono').Context} c
 * @returns {'ar' | 'en'}
 */
export function resolveLocale(c) {
  const cookieHeader = c.req.header("cookie") || "";
  const match = cookieHeader.match(/(?:^|;\s*)ms_crm_locale=(ar|en)(?:;|$)/);
  return match && match[1] === "en" ? "en" : "ar";
}

/**
 * Returns HTML direction for a locale.
 * @param {'ar' | 'en'} locale
 * @returns {'rtl' | 'ltr'}
 */
export function resolveDirection(locale) {
  return locale === "ar" ? "rtl" : "ltr";
}
