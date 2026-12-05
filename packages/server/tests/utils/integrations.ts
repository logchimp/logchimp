import crypto from "node:crypto";

export function signSlackRequest(
  secret: string,
  timestamp: string,
  rawBody: string,
) {
  const hmac = crypto.createHmac("sha256", secret);
  hmac.update(`v0:${timestamp}:${rawBody}`);
  return `v0=${hmac.digest("hex")}`;
}
