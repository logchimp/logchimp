/** Response body Slack renders in reply to a slash command or interaction. */
export interface SlackEphemeralResponse {
  response_type: "ephemeral";
  text: string;
  blocks?: Array<Record<string, unknown>>;
}
