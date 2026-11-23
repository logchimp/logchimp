import crypto from "node:crypto";
import { WebClient } from "@slack/web-api";

import { config } from "../../../utils/logchimpConfig";

export const slackClient = new WebClient(config.slackBotToken);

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

    const expected = this.computeSlackSignature(
      signingSecret,
      timestamp,
      rawBody,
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

export type SlackSubcommand = "help" | "connect" | "disconnect";

type ParsedSlackCommand =
  | { kind: "form" }
  | { kind: "subcommand"; name: SlackSubcommand }
  | { kind: "unknown"; input: string };

export class SlackCommandService {
  SLACK_SLASH_COMMAND = "/logchimp";

  /** Interpret the text typed after `/logchimp`. */
  parse(text: string): ParsedSlackCommand {
    const input = (text || "").trim();
    if (!input) return { kind: "form" };

    const name = input.split(/\s+/)[0].toLowerCase();
    if (this.KNOWN_SUBCOMMANDS.includes(name)) {
      return { kind: "subcommand", name: name as SlackSubcommand };
    }

    return { kind: "unknown", input: name };
  }

  buildHelpText() {
    return [
      "*LogChimp commands*",
      ...this.HELP_LINES.map((l) => `• ${l}`),
    ].join("\n");
  }

  /** Commands listed by `/logchimp help`. Grows as commands are implemented. */
  private HELP_LINES = [
    `\`${this.SLACK_SLASH_COMMAND} help\` – show this list`,
  ];

  private KNOWN_SUBCOMMANDS: readonly string[] = [
    "help",
    "connect",
    "disconnect",
  ];
}
