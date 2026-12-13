import crypto from 'crypto';
import { redisClient } from '../config/redis';
import { ICitation } from '../models/Message';

export interface CachedRagResponse {
  answer: string;
  citations: ICitation[];
  model: string;
  createdAt: string;
}

const DEFAULT_CACHE_TTL_SEC = 60 * 60 * 24; // 24 hours

export function hashQuestion(question: string): string {
  const normalized = question.trim().toLowerCase().replace(/\s+/g, ' ');
  return crypto.createHash('sha256').update(normalized).digest('hex').slice(0, 24);
}

async function getWorkspaceCacheVersion(workspaceId: string): Promise<string> {
  try {
    const versionKey = `rag:ws_ver:${workspaceId}`;
    const existing = await redisClient.get(versionKey);
    if (existing) return existing;
    await redisClient.set(versionKey, '1');
    return '1';
  } catch {
    return '1';
  }
}

export async function invalidateWorkspaceCache(workspaceId: string): Promise<void> {
  try {
    await redisClient.incr(`rag:ws_ver:${workspaceId}`);
  } catch (err) {
    console.warn('⚠️ Failed to invalidate workspace Redis cache:', err);
  }
}

export async function getCachedRagResponse(
  workspaceId: string,
  question: string
): Promise<CachedRagResponse | null> {
  try {
    const version = await getWorkspaceCacheVersion(workspaceId);
    const key = `rag:ws:${workspaceId}:v${version}:${hashQuestion(question)}`;
    const raw = await redisClient.get(key);
    if (!raw) return null;
    return JSON.parse(raw) as CachedRagResponse;
  } catch (err) {
    console.warn('⚠️ Cache read skipped:', err);
    return null;
  }
}

export async function setCachedRagResponse(
  workspaceId: string,
  question: string,
  payload: CachedRagResponse,
  ttlSec: number = DEFAULT_CACHE_TTL_SEC
): Promise<void> {
  try {
    const version = await getWorkspaceCacheVersion(workspaceId);
    const key = `rag:ws:${workspaceId}:v${version}:${hashQuestion(question)}`;
    await redisClient.set(key, JSON.stringify(payload), 'EX', ttlSec);
  } catch (err) {
    console.warn('⚠️ Cache write skipped:', err);
  }
}
