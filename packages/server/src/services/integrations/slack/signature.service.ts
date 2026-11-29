import crypto from "node:crypto";

import { config } from "../../../utils/logchimpConfig";

export type SlackSignatureFailure =
  | "missing_signing_secret"
  | "missing_signature"
  | "missing_timestamp"
  | "invalid_timestamp"
  | "stale_timestamp"
  | "signature_mismatch";

export type SlackSignatureResult =
  | { valid: true }
  | { valid: false; reason: SlackSignatureFailure };

interface VerifySlackSignatureArgs {
  signingSecret: string;
  /** Value of the `x-slack-signature` header. */
  signature: string | undefined;
  /** Value of the `x-slack-request-timestamp` header (unix seconds). */
  timestamp: string | undefined;
  /** The request body exactly as received, before any parsing. */
  rawBody: string | Buffer;
  /** Injectable clock (ms), for tests. */
  now?: number;
}

export class SlackSignatureService {
  /** Slack rejects requests older than this, so do we (replay protection). */
  SLACK_SIGNATURE_MAX_AGE_SECONDS = 60 * 5;
  SLACK_SIGNATURE_VERSION = "v0";

  verifySignature({
    signingSecret,
    signature,
    timestamp,
    rawBody,
    now = Date.now(),
  }: VerifySlackSignatureArgs): SlackSignatureResult {
    if (!signingSecret)
      return { valid: false, reason: "missing_signing_secret" };
    if (!signature) return { valid: false, reason: "missing_signature" };
    if (!timestamp) return { valid: false, reason: "missing_timestamp" };

    if (!/^\d+$/.test(timestamp)) {
      return { valid: false, reason: "invalid_timestamp" };
    }

    const ageSeconds = Math.abs(now / 1000 - Number.parseInt(timestamp, 10));
    if (ageSeconds > this.SLACK_SIGNATURE_MAX_AGE_SECONDS) {
      return { valid: false, reason: "stale_timestamp" };
    }

    // Ensure rawBody is a string for consistent HMAC computation
    const normalizedBody = Buffer.isBuffer(rawBody)
      ? rawBody.toString("utf8")
      : String(rawBody);

    const expected = this.computeSlackSignature(
      signingSecret,
      timestamp,
      normalizedBody,
    );

    // Compare signatures as strings (both are "v0=hex" format)
    // `timingSafeEqual` throws on different lengths, which is itself a mismatch
    if (
      expected !== signature ||
      !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature))
    ) {
      return { valid: false, reason: "signature_mismatch" };
    }

    return { valid: true };
  }

  isConfigured() {
    return !!(
      config.slackBotToken?.trim() && config.slackSigningSecret?.trim()
    );
  }

  private computeSlackSignature(
    signingSecret: string,
    timestamp: string | number,
    rawBody: string | Buffer,
  ) {
    const hmac = crypto.createHmac("sha256", signingSecret);
    hmac.update(`${this.SLACK_SIGNATURE_VERSION}:${timestamp}:`);
    hmac.update(rawBody);
    return `${this.SLACK_SIGNATURE_VERSION}=${hmac.digest("hex")}`;
  }
}
