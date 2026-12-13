import app from './app';
import { connectDB, disconnectDB } from './config/db';
import { env } from './config/env';
import { disconnectRedis } from './config/redis';
import { ensureVectorSearchIndex } from './config/vectorDb';
import { closeIngestionQueue } from './queues/ingestion.queue';
import { startIngestionWorker } from './queues/ingestion.worker';

async function bootstrap(): Promise<void> {
  await connectDB();
  await ensureVectorSearchIndex();

  const worker = startIngestionWorker();

  const server = app.listen(env.PORT, () => {
    console.log(`🚀 Server listening on http://localhost:${env.PORT}`);
  });

  const shutdown = async (signal: string) => {
    console.log(`\n🛑 Received ${signal}, shutting down gracefully...`);
    server.close(async () => {
      await worker.close().catch(() => undefined);
      await closeIngestionQueue().catch(() => undefined);
      await disconnectRedis().catch(() => undefined);
      await disconnectDB().catch(() => undefined);
      process.exit(0);
    });
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  console.error('❌ Fatal startup error:', err);
  process.exit(1);
});
