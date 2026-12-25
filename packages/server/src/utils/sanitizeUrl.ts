// Only allow web URL schemes. `new URL` accepts other schemes (e.g.
// javascript:, data:, mailto:, ftp:) without throwing, so check the
// parsed protocol against an allowlist here.
const ALLOWED_PROTOCOLS = new Set(["http:", "https:"]);

export function sanitizeUrl(value: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(value.trim());
  } catch {
    return null;
  }
  if (!ALLOWED_PROTOCOLS.has(parsed.protocol)) {
    return null;
  }
  // Return the normalized href: this percent-encodes characters like
  // quotes and spaces, so injected markup cannot survive as-is.
  return parsed.href;
}
