import type { OIDCAuthenticationErrorCode } from "./types";

export class OIDCAuthenticationFailedError extends Error {
  constructor(
    public readonly code: OIDCAuthenticationErrorCode,
    options?: { cause?: unknown },
  ) {
    super(`OIDC authentication failed: ${code}`, options);
    this.name = "OIDCAuthenticationFailedError";
  }
}
