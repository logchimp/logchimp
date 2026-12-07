import { createApp } from "../../../src/app";

/**
 * Express app with Enterprise Edition (EE) routes.
 * Use this in specs under `tests/ee/integration/`.
 */
const app = await createApp("ee");

export default app;
