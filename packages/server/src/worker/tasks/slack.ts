import { type ConnectionOptions, Queue, type QueueOptions } from "bullmq";

type BaseQueueOptions = Omit<QueueOptions, "connection">;

export const slackQueueName = "slack";
export class SlackQueue {
  protected queueInstance: Queue | null = null;

  private readonly queueName: string;
  private readonly queueOptions: BaseQueueOptions;

  constructor(queueName: string, options?: BaseQueueOptions) {
    this.queueName = queueName;
    this.queueOptions = options;
  }

  public init(connection: ConnectionOptions) {
    if (this.queueInstance || !connection) {
      return;
    }

    this.queueInstance = new Queue(this.queueName, {
      ...this.queueOptions,
      connection: connection as ConnectionOptions,
    });
  }
}

export const slackQueue = new SlackQueue(slackQueueName, {
  defaultJobOptions: {
    attempts: 1,
    removeOnComplete: true,
  },
});
