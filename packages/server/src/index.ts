const startTime = Date.now();

import { createApp } from "./app";

import { createWorkerClient } from "./worker/client";
import Queues from "./worker/tasks";
import Workers from "./worker/handler";

// utils
import logger from "./utils/logger";
import { configManager } from "./utils/logchimpConfig";

const config = configManager.getConfig();

// start express server at SERVER_PORT
const port = config.serverPort || 8000;
const host = config.serverHost || "0.0.0.0";

async function createAppForLicense() {
  if (!config.licenseKey) {
    return createApp("ce");
  }

  try {
    const app = await createApp("ee");
    logger.info("✓ Enterprise features loaded");
    return app;
  } catch (error) {
    logger.error({
      code: "EE_LOAD_FAILED",
      message: `Failed to load enterprise features: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`,
    });
    logger.info("Running in open source mode (EE features not available)");
    logger.info(
      "Upgrade to higher plan to access boards, roadmaps, and roles features.",
    );
    logger.info("Go to -> https://logchimp.app");
    return createApp("ce");
  }
}

(async () => {
  const app = await createAppForLicense();

  // Run background worker
  const connection = await createWorkerClient();
  const queues = await Queues;
  queues.map((queue) => queue.init(connection));
  await Promise.all(Workers.map((worker) => worker.run(connection)));

  app.listen(port, host, async () => {
    logger.info(`LogChimp is running in ${process.env.NODE_ENV}...`);
    logger.info(`Listening on port: ${port}`);
    logger.info("Ctrl+C to shut down");
    logger.info(`LogChimp boot ${(Date.now() - startTime) / 1000}s`);
  });
})();
