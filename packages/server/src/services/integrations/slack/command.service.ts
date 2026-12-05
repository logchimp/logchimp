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
