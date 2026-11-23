import crypto from "node:crypto";

import { describe, expect, it } from "vitest";

import { SlackSignatureService, SlackCommandService } from "./signature.service";

const signingSecret = "8f742231b10e8888abcd99yyyzzz85a5";
const rawBody =
  "token=xyzz0WbapA4vBCDEFasx0q6G&team_id=T1DC2JH3J&command=%2Flogchimp";

describe("SlackSignatureService", () => {
  describe("computeSlackSignature (private)", () => {
    const service = new SlackSignatureService();

    it("matches the example from Slack's signing documentation", () => {
      // https://api.slack.com/authentication/verifying-requests-from-slack
      const body =
        "token=xyzz0WbapA4vBCDEFasx0q6G&team_id=T1DC2JH3J&team_domain=testteamnow&channel_id=G8PSS9T3V&channel_name=foobar&user_id=U2CERLKJA&user_name=roadrunner&command=%2Fwebhook-collect&text=&response_url=https%3A%2F%2Fhooks.slack.com%2Fcommands%2FT1DC2JH3J%2F397700885554%2F96rGlfmibIGlgcZRskXaIFfN&trigger_id=398738663015.47445629121.803a0bc887a14d10d2c447fce8b6703c";

      expect(
        // @ts-expect-error - accessing private method for testing
        service.computeSlackSignature(signingSecret, "1531420618", body),
      ).toBe(
        "v0=a2114d57b48eac39b9ad189dd8316235a7b4a8d21a10bd27519666489c69b503",
      );
    });

    it("accepts a Buffer body and produces the same value as a string", () => {
      // @ts-expect-error - accessing private method for testing
      const stringSig = service.computeSlackSignature(
        signingSecret,
        1,
        rawBody,
      );
      // @ts-expect-error - accessing private method for testing
      const bufferSig = service.computeSlackSignature(
        signingSecret,
        1,
        Buffer.from(rawBody),
      );

      expect(stringSig).toBe(bufferSig);
    });
  });

  describe("verifySignature", () => {
    const service = new SlackSignatureService();
    const nowMs = 1_700_000_000_000;
    const timestamp = String(nowMs / 1000);
    // @ts-expect-error - accessing private method for testing
    const signature = service.computeSlackSignature(
      signingSecret,
      timestamp,
      rawBody,
    );

    const verify = (
      overrides: Partial<Parameters<typeof service.verifySignature>[0]> = {},
    ) =>
      service.verifySignature({
        signingSecret,
        signature,
        timestamp,
        rawBody,
        now: nowMs,
        ...overrides,
      });

    it("accepts a correctly signed request", () => {
      expect(verify()).toEqual({ valid: true });
    });

    it("rejects a request when the signing secret is not configured", () => {
      expect(verify({ signingSecret: "" })).toEqual({
        valid: false,
        reason: "missing_signing_secret",
      });
    });

    it("reports a missing signing secret before missing headers", () => {
      expect(
        verify({
          signingSecret: "",
          signature: undefined,
          timestamp: undefined,
        }),
      ).toEqual({ valid: false, reason: "missing_signing_secret" });
    });

    it("rejects a missing signature", () => {
      expect(verify({ signature: undefined })).toEqual({
        valid: false,
        reason: "missing_signature",
      });
    });

    it("rejects a missing timestamp", () => {
      expect(verify({ timestamp: undefined })).toEqual({
        valid: false,
        reason: "missing_timestamp",
      });
    });

    it("rejects a non-numeric timestamp", () => {
      expect(verify({ timestamp: "yesterday" })).toEqual({
        valid: false,
        reason: "invalid_timestamp",
      });
    });

    it("rejects a tampered body", () => {
      expect(verify({ rawBody: `${rawBody}&extra=1` })).toEqual({
        valid: false,
        reason: "signature_mismatch",
      });
    });

    it("accepts a Buffer body signed from the same bytes", () => {
      expect(verify({ rawBody: Buffer.from(rawBody) })).toEqual({
        valid: true,
      });
    });

    it("verifies a Buffer body with non-UTF-8 bytes without re-encoding it", () => {
      // Decoding this body to a string and re-encoding it would replace the
      // invalid bytes and change the HMAC input, so the raw bytes must be used.
      const binaryBody = Buffer.from([0xff, 0xfe, 0x80, 0x61, 0x3d, 0x31]);
      // Compute the expected digest independently of the service so this test
      // fails if the implementation re-encodes the body. Deriving it from
      // computeSlackSignature would normalize both sides identically and always
      // match, even under the old behaviour.
      const expected = `v0=${crypto
        .createHmac("sha256", signingSecret)
        .update(`v0:${timestamp}:`)
        .update(binaryBody)
        .digest("hex")}`;

      expect(verify({ rawBody: binaryBody, signature: expected })).toEqual({
        valid: true,
      });
    });

    it("rejects a signature made with another secret", () => {
      // @ts-expect-error - accessing private method for testing
      const other = service.computeSlackSignature(
        "another-secret",
        timestamp,
        rawBody,
      );
      expect(verify({ signature: other })).toEqual({
        valid: false,
        reason: "signature_mismatch",
      });
    });

    it("rejects a signature of a different length without throwing", () => {
      expect(verify({ signature: "v0=abc" })).toEqual({
        valid: false,
        reason: "signature_mismatch",
      });
    });

    describe("replay window", () => {
      it("accepts a request exactly at the 5 minute limit", () => {
        const ts = String(nowMs / 1000 - 300);
        // @ts-expect-error - accessing private method for testing
        const sig = service.computeSlackSignature(signingSecret, ts, rawBody);
        expect(
          verify({
            timestamp: ts,
            signature: sig,
          }),
        ).toEqual({ valid: true });
      });

      it("rejects a request older than 5 minutes", () => {
        const ts = String(nowMs / 1000 - 301);
        // @ts-expect-error - accessing private method for testing
        const sig = service.computeSlackSignature(signingSecret, ts, rawBody);
        expect(
          verify({
            timestamp: ts,
            signature: sig,
          }),
        ).toEqual({ valid: false, reason: "stale_timestamp" });
      });

      it("rejects a request timestamped too far in the future", () => {
        const ts = String(nowMs / 1000 + 301);
        // @ts-expect-error - accessing private method for testing
        const sig = service.computeSlackSignature(signingSecret, ts, rawBody);
        expect(
          verify({
            timestamp: ts,
            signature: sig,
          }),
        ).toEqual({ valid: false, reason: "stale_timestamp" });
      });
    });
  });
});

describe("SlackCommandService", () => {
  const service = new SlackCommandService();

  describe("parse", () => {
    it.each(["", "   ", "\n"])("treats %j as the feedback form", (text) => {
      expect(service.parse(text)).toEqual({ kind: "form" });
    });

    it.each(["help", "connect", "disconnect"])("recognises '%s'", (name) => {
      expect(service.parse(name)).toEqual({
        kind: "subcommand",
        name,
      });
    });

    it("is case-insensitive and ignores surrounding space and extra words", () => {
      expect(service.parse("  CONNECT  now please ")).toEqual({
        kind: "subcommand",
        name: "connect",
      });
    });

    it("reports unknown subcommands by their first word only", () => {
      expect(service.parse("frobnicate the widget")).toEqual({
        kind: "unknown",
        input: "frobnicate",
      });
    });
  });

  describe("buildHelpText", () => {
    it("lists the slash command", () => {
      expect(service.buildHelpText()).toContain("/logchimp help");
    });
  });
});
