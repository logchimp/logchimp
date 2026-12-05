import { type ConnectionOptions, Queue, type QueueOptions } from "bullmq";

type BaseQueueOptions = Omit<QueueOptions, "connection">;

export const slackFormViewJobId = (viewId: string) => `slack-submit-${viewId}`;

/**
 * Fields any Slack job may carry so the worker can tell the user when the job
 * finally fails (after all retries, or on an unrecoverable error).
 */
export interface SlackJobFailureTarget {
  reportFailureTo?: string;
}

/** A feedback form submitted in Slack, to be turned into a LogChimp post. */
export interface CreatePostJobData extends SlackJobFailureTarget {
  /** Slack's id of the submitted modal; the idempotency key. */
  viewId: string;
  teamId: string;
  slackUserId: string;
  title: string;
  description: string;
}

/** Delivered to the user as a Slack DM from the LogChimp app. */
export interface SlackDirectMessageJobData {
  /** Slack user ID; `chat.postMessage` treats it as a DM channel. */
  slackUserId: string;
  text: string;
}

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

  createPostFromSlackForm(payload: CreatePostJobData) {
    // one job per submitted modal, so a double submit queues one job
    return this.queueInstance.add("createPostFromSlackForm", payload, {
      jobId: slackFormViewJobId(payload.viewId),
      attempts: 2,
      backoff: {
        type: "exponential",
        delay: 1000 * 60 * 5, // 5 minutes
      },
    });
  }

  sendDirectMessage(payload: SlackDirectMessageJobData) {
    return this.queueInstance.add("sendDirectMessage", payload);
  }
}

export const slackQueue = new SlackQueue(slackQueueName, {
  defaultJobOptions: {
    attempts: 1,
    removeOnComplete: true,
  },
});
