import IORedis from 'ioredis';
import { env } from './env';

export const redisClient = new IORedis(env.REDIS_URL, {
  family: 0,
  maxRetriesPerRequest: 3,
  enableReadyCheck: true,
  retryStrategy(times) {
    return Math.min(times * 200, 3000);
  },
});

redisClient.on('connect', () => {
  console.log('⚡ Redis connected');
});

redisClient.on('error', (err) => {
  console.error('❌ Redis error:', err.message);
});

/**
 * BullMQ requires `maxRetriesPerRequest: null` on blocking/worker connections.
 */
export function createBullMQConnection(): IORedis {
  const conn = new IORedis(env.REDIS_URL, {
    family: 0,
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
    retryStrategy(times) {
      return Math.min(times * 250, 5000);
    },
  });

  conn.on('error', (err) => {
    console.error('❌ BullMQ Redis connection error:', err.message);
  });

  return conn;
}

export async function disconnectRedis(): Promise<void> {
  await redisClient.quit();
}
