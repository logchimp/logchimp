import { beforeAll } from "vitest";
import { seedSystemPermissions } from "../../../src/ee/services/roles/system";

beforeAll(async () => {
  await seedSystemPermissions();
});
