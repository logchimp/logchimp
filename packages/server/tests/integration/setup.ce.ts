// Placeholder for CE-only integration setup. EE specs live under
// `tests/ee/integration/` and use `tests/ee/integration/setup.ee.ts`.

import { beforeAll } from "vitest";
import { seedSystemPermissions } from "../../src/ee/services/roles/system";

beforeAll(async () => {
  await seedSystemPermissions();
});
