// Cookie names are based on alexa-cookie2 5.0.7 (lib/proxy.js
// sanitizeAmazonCookie), including storefront-suffixed names such as
// at-acbde and sess-at-acbde, plus multi-hyphen names such as x-wl-uid.
const SENSITIVE_KEY =
  /\b(localCookie|refreshToken|refresh_token|accessToken|access_token|adp_token|device_private_key|csrf|cookie|macDms|session-token|session-id-time|session-id|sess-at-[a-z0-9-]+|ubid-[a-z0-9-]+|lc-[a-z0-9-]+|at-[a-z0-9-]+|x-[a-z0-9-]+|csm-hit|i18n-prefs|sp-cdn|frc|map-md|sid|skin)\b(["']?\s*[:=]\s*)("[^"]*"|'[^']*'|[^\s;,}]+)/gi;

export function sanitizeErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  const cleaned = raw.replace(SENSITIVE_KEY, "$1$2[redacted]").replace(/\s+/g, " ").trim();
  const message = cleaned || "Unknown error.";
  return message.length > 600 ? `${message.slice(0, 600)}...` : message;
}
