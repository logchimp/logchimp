import { describe, expect, it } from "vitest";

import { SlackCommandService } from "./command.service";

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
