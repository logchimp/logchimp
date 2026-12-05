import type { SlackEphemeralResponse } from "./types";

export const ephemeral = (text: string): SlackEphemeralResponse => ({
  response_type: "ephemeral",
  text,
});
