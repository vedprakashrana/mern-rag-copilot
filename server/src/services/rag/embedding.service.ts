import { GoogleGenAI } from '@google/genai';
import { env } from '../../config/env';
import { VECTOR_DIMENSIONS } from '../../config/vectorDb';

export type EmbeddingTaskType = 'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY';

const BATCH_SIZE = 20;
const MAX_RETRIES = 3;

let genAIClient: GoogleGenAI | null = null;

function getClient(): GoogleGenAI {
  if (!env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY is missing. Configure it in your environment.');
  }
  if (!genAIClient) {
    genAIClient = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
  }
  return genAIClient;
}

async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (attempt === MAX_RETRIES) break;
      const delayMs = 500 * Math.pow(2, attempt - 1);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

export async function embedText(
  text: string,
  taskType: EmbeddingTaskType = 'RETRIEVAL_QUERY'
): Promise<number[]> {
  const ai = getClient();

  const response = await withRetry(() =>
    ai.models.embedContent({
      model: env.EMBEDDING_MODEL,
      contents: text,
      config: {
        taskType,
        outputDimensionality: VECTOR_DIMENSIONS,
      },
    })
  );

  const values = response.embeddings?.[0]?.values;
  if (!values || values.length !== VECTOR_DIMENSIONS) {
    throw new Error(
      `Invalid embedding vector returned by ${env.EMBEDDING_MODEL}: expected ${VECTOR_DIMENSIONS} dims, got ${values?.length ?? 0}`
    );
  }

  return values;
}

export async function embedDocumentsBatch(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];
  const ai = getClient();
  const vectors: number[][] = [];

  for (let i = 0; i < texts.length; i += BATCH_SIZE) {
    const batch = texts.slice(i, i + BATCH_SIZE);

    const response = await withRetry(() =>
      ai.models.embedContent({
        model: env.EMBEDDING_MODEL,
        contents: batch,
        config: {
          taskType: 'RETRIEVAL_DOCUMENT',
          outputDimensionality: VECTOR_DIMENSIONS,
        },
      })
    );

    const embeddings = response.embeddings ?? [];
    if (embeddings.length !== batch.length) {
      throw new Error(
        `Embedding batch size mismatch: sent ${batch.length}, received ${embeddings.length}`
      );
    }

    for (const emb of embeddings) {
      if (!emb.values || emb.values.length !== VECTOR_DIMENSIONS) {
        throw new Error(
          `Expected ${VECTOR_DIMENSIONS}-dim embedding, received ${emb.values?.length ?? 0}`
        );
      }
      vectors.push(emb.values);
    }
  }

  return vectors;
}
