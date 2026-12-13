import { z } from 'zod';

export const chatQuerySchema = z.object({
  question: z
    .string()
    .trim()
    .min(1, 'Question cannot be empty')
    .max(4000, 'Question cannot exceed 4000 characters'),
  topK: z.coerce.number().int().min(1).max(12).optional().default(6),
  useCache: z.boolean().optional().default(true),
});

export const chatHistoryQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(100),
});
