import { NextFunction, Request, Response } from 'express';
import { redisClient } from '../config/redis';
import { env } from '../config/env';

interface RateLimitOptions {
  windowSec?: number;
  maxRequests?: number;
  keyPrefix?: string;
}

/**
 * Per-user Redis rate limiter using atomic INCR + EXPIRE.
 * Falls back gracefully (allows request) if Redis is temporarily unavailable.
 */
export function createRateLimiter(options: RateLimitOptions = {}) {
  const windowSec = options.windowSec ?? env.RATE_LIMIT_WINDOW_SEC;
  const maxRequests = options.maxRequests ?? env.RATE_LIMIT_MAX_REQUESTS;
  const keyPrefix = options.keyPrefix ?? 'rl:api';

  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const identifier = req.user?.id ?? req.ip ?? 'anonymous';
    const key = `${keyPrefix}:${identifier}`;

    try {
      const results = await redisClient.multi().incr(key).ttl(key).exec();
      if (!results) {
        next();
        return;
      }

      const count = Number(results[0]?.[1] ?? 1);
      let ttl = Number(results[1]?.[1] ?? -1);

      if (ttl < 0) {
        await redisClient.expire(key, windowSec);
        ttl = windowSec;
      }

      const remaining = Math.max(0, maxRequests - count);
      res.setHeader('X-RateLimit-Limit', String(maxRequests));
      res.setHeader('X-RateLimit-Remaining', String(remaining));
      res.setHeader('X-RateLimit-Reset', String(ttl));

      if (count > maxRequests) {
        res.setHeader('Retry-After', String(ttl));
        res.status(429).json({
          error: `Rate limit exceeded. Try again in ${ttl}s.`,
          retryAfterSec: ttl,
        });
        return;
      }

      next();
    } catch (err) {
      console.warn('⚠️ Rate limiter bypassed due to Redis error:', err);
      next();
    }
  };
}
