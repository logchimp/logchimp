import { JSDOM } from "jsdom";
import createDOMPurify from "dompurify";

// Create a DOM window for DOMPurify to use (once per process)
const window = new JSDOM("").window;
// @ts-expect-error
const DOMPurify = createDOMPurify(window as unknown);

// Only allow web URL schemes. `new URL` accepts other schemes (e.g.
// javascript:, data:, mailto:, ftp:) without throwing, so check the
// parsed protocol against an allowlist here.
const ALLOWED_PROTOCOLS = new Set(["http:", "https:"]);

export function sanitizeUrl(value: string): string | null {
  const imgDiv = `<img src="${value}">`;

  // Sanitize the HTML using DOMPurify
  const sanitized = (
    DOMPurify.sanitize(imgDiv, {
      ALLOWED_TAGS: ["img"],
      ALLOWED_ATTR: ["src"],
      ALLOW_DATA_ATTR: false,
    }) || ""
  ).trim();

  const match = sanitized.match(/\bsrc="([^"]*)"/);
  const url = match?.[1].trim();
  if (!url) {
    return null;
  }
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (!ALLOWED_PROTOCOLS.has(parsed.protocol)) {
    return null;
  }
  return url;
}
