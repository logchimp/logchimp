import { createApp } from "../../src/app";

/**
 * Express app with Community Edition (CE) routes.
 * Use this in specs under `tests/integration/`.
 */
const app = await createApp("ce");

export default app;
