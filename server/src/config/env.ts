import path from 'path';
import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(process.cwd(), '../.env') });

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(5000),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  CLIENT_URL: z.string().default('http://localhost:5173'),
  MONGODB_URI: z
    .string()
    .min(1)
    .default('mongodb://localhost:27017/rag_copilot?directConnection=true'),
  MONGODB_VECTOR_INDEX: z.string().min(1).default('vector_index'),
  REDIS_URL: z.string().min(1).default('redis://localhost:6379'),
  JWT_SECRET: z.string().min(16).default('dev-insecure-jwt-secret-change-in-production'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  GEMINI_API_KEY: z.string().default(''),
  EMBEDDING_MODEL: z.string().default('gemini-embedding-001'),
  GENERATION_MODEL: z.string().default('gemini-3.5-flash-lite'),
  UPLOAD_DIR: z.string().default(path.resolve(process.cwd(), 'uploads')),
  MAX_FILE_SIZE_MB: z.coerce.number().positive().default(20),
  GITHUB_TOKEN: z.string().optional(),
  RATE_LIMIT_WINDOW_SEC: z.coerce.number().int().positive().default(60),
  RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().positive().default(30),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('❌ Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

if (parsed.data.NODE_ENV === 'production' && !parsed.data.GEMINI_API_KEY) {
  console.warn('⚠️ GEMINI_API_KEY is not set; embedding and generation requests will fail.');
}

export const env = parsed.data;
