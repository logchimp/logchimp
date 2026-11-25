import { type ConnectionOptions, type Job, Worker } from "bullmq";
import logger from "../../utils/logger";

import { slackQueueName } from "../tasks/slack";
import { SlackWorkerService } from "../../services/integrations/slack/worker.service";

type SlackJobHandler = (data: unknown) => Promise<unknown>;

class SlackWorker {
  private workerInstance: Worker;
  readonly ceWorkerService: SlackWorkerService;

  private readonly workerName: string;
  isRunning: boolean = false;

  constructor(name: string) {
    this.workerName = name;
    this.ceWorkerService = new SlackWorkerService();
  }

  async run(connection: ConnectionOptions) {
    if (!connection || this.workerInstance) return;

    this.workerInstance = new Worker(this.workerName, this.handler, {
      autorun: false,
      connection,
      removeOnComplete: {
        count: 0,
      },
      limiter: {
        max: 14,
        duration: 2000,
      },
    });

    this.workerInstance.run().catch((err) => {
      logger.error("Worker stopped unexpectedly:", err);
      this.isRunning = false;
    });

    this.workerInstance.on("ready", async () => {
      this.isRunning = true;
    });

    this.workerInstance.on("error", (err) => {
      logger.error("Slack worker error:", err);
    });

    this.workerInstance.on("closed", () => {
      this.isRunning = false;
    });
  }

  private getHandlers(): Record<string, SlackJobHandler> {
    return Object.assign(Object.create(null), this.ceWorkerService);
  }

  private handler = async (job: Job) => {
    const name = job.name;
    const data = job.data;

    const handlers = this.getHandlers();
    const handler = handlers[name];

    if (!handler) {
      throw new Error(`Unsupported slack job name: '${job.name}'`);
    }

    await handler(data);
  };
}

export const slackWorker = new SlackWorker(slackQueueName);
