#!/usr/bin/env bash
# Development/testing purposes only.
#
# Seeds a dummy user in the local OIDC mock (oidc-provider-mock, see
# docker/local/docker-compose.dev.yml) so OIDC login can be tried locally.
# The PUT replaces all claims previously set for the user.
#
# Usage:
#   ./scripts/seed-oidc-mock-user.sh
#
# Overrides (environment variables):
#   OIDC_MOCK_URL        Base URL of the mock (default: https://oidc-mock.logchimp.dev)
#   OIDC_MOCK_USER_ID    Subject / user id   (default: alice)
#   OIDC_MOCK_USER_EMAIL Email claim         (default: alice@logchimp.dev)
#   OIDC_MOCK_USER_NAME  Name claim          (default: Alice)
#   EMAIL_VERIFIED       true | false        (default: true)
#
# EMAIL_VERIFIED defaults to true because the server rejects OIDC logins
# whose email_verified claim is not strictly true
# (packages/server/src/services/auth/oidc.service.ts). Set it to false
# only to exercise the email_not_verified rejection path.

set -euo pipefail

OIDC_MOCK_URL="${OIDC_MOCK_URL:-https://oidc-mock.logchimp.dev}"
OIDC_MOCK_USER_ID="${OIDC_MOCK_USER_ID:-alice}"
OIDC_MOCK_USER_EMAIL="${OIDC_MOCK_USER_EMAIL:-alice@logchimp.dev}"
OIDC_MOCK_USER_NAME="${OIDC_MOCK_USER_NAME:-Alice}"
EMAIL_VERIFIED="${EMAIL_VERIFIED:-true}"

if [[ "${EMAIL_VERIFIED}" != "true" && "${EMAIL_VERIFIED}" != "false" ]]; then
  echo "error: EMAIL_VERIFIED must be 'true' or 'false', got '${EMAIL_VERIFIED}'" >&2
  exit 2
fi

# -k: Traefik serves the mock with a local mkcert self-signed certificate.
# Only use this against the local dev mock, never a real IdP.
curl -fsS -k -X PUT "${OIDC_MOCK_URL%/}/users/${OIDC_MOCK_USER_ID}" \
  --json "{\"email\": \"${OIDC_MOCK_USER_EMAIL}\", \"name\": \"${OIDC_MOCK_USER_NAME}\", \"email_verified\": ${EMAIL_VERIFIED}}"

echo "Seeded OIDC mock user '${OIDC_MOCK_USER_ID}' (${OIDC_MOCK_USER_EMAIL}, email_verified=${EMAIL_VERIFIED}) at ${OIDC_MOCK_URL}"
