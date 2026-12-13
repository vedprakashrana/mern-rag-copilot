import { Queue } from 'bullmq';
import { createBullMQConnection } from '../config/redis';

export interface IngestionJobPayload {
  documentId: string;
  workspaceId: string;
  sourceType: 'file' | 'github';
  filePath?: string;
  originalName?: string;
  repoUrl?: string;
  branch?: string;
}

export const INGESTION_QUEUE_NAME = 'document-ingestion';

const queueConnection = createBullMQConnection();

export const ingestionQueue = new Queue<IngestionJobPayload>(INGESTION_QUEUE_NAME, {
  connection: queueConnection,
  defaultJobOptions: {
    attempts: 3,
    backoff: {
      type: 'exponential',
      delay: 2000,
    },
    removeOnComplete: {
      count: 100,
    },
    removeOnFail: {
      count: 100,
    },
  },
});

export async function enqueueIngestionJob(payload: IngestionJobPayload): Promise<string> {
  const job = await ingestionQueue.add(`ingest-${payload.documentId}`, payload);
  return job.id ?? payload.documentId;
}

export async function closeIngestionQueue(): Promise<void> {
  await ingestionQueue.close();
  await queueConnection.quit();
}
