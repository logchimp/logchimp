import type { ILicenseServiceResponse } from "../../src/ee/do-not-remove/types";

export const ENTERPRISE_LICENSE: ILicenseServiceResponse = {
  status: "active",
  license_key: "test-license-key",
  response_nonce: "test-nonce",
  server_time: new Date().toISOString(),
  subscription_type: "enterprise",
  hierarchy: 3,
};
