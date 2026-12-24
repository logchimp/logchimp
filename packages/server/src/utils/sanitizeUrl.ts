import { JSDOM } from "jsdom";
import createDOMPurify from "dompurify";

// Create a DOM window for DOMPurify to use (once per process)
const window = new JSDOM("").window;
// @ts-expect-error
const DOMPurify = createDOMPurify(window as unknown);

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
  try {
    new URL(url);
  } catch {
    return null;
  }
  return url;
}
