import mongoose from 'mongoose';
import { env } from './env';

export const VECTOR_DIMENSIONS = 768;
export const VECTOR_SIMILARITY = 'cosine' as const;
export const VECTOR_INDEX_NAME = env.MONGODB_VECTOR_INDEX;

export const vectorIndexDefinition = {
  name: VECTOR_INDEX_NAME,
  type: 'vectorSearch',
  definition: {
    fields: [
      {
        type: 'vector',
        path: 'embedding',
        numDimensions: VECTOR_DIMENSIONS,
        similarity: VECTOR_SIMILARITY,
      },
      {
        type: 'filter',
        path: 'metadata.workspaceId',
      },
      {
        type: 'filter',
        path: 'metadata.documentId',
      },
    ],
  },
};

/**
 * Ensures the MongoDB Atlas Vector Search index exists on the `chunks` collection.
 * Gracefully degrades on standalone MongoDB instances where `createSearchIndex` is unavailable.
 */
export async function ensureVectorSearchIndex(): Promise<void> {
  const db = mongoose.connection.db;
  if (!db) {
    throw new Error('MongoDB connection must be established before creating vector search index');
  }

  const collectionName = 'chunks';
  const existingCollections = await db.listCollections({ name: collectionName }).toArray();
  if (existingCollections.length === 0) {
    await db.createCollection(collectionName);
  }

  const collection = db.collection(collectionName);

  try {
    const indexes = await collection.listSearchIndexes(VECTOR_INDEX_NAME).toArray();
    if (indexes.length > 0) {
      console.log(`🔍 Atlas Vector Search index "${VECTOR_INDEX_NAME}" is present`);
      return;
    }

    await collection.createSearchIndex(vectorIndexDefinition);
    console.log(
      `✅ Created Atlas Vector Search index "${VECTOR_INDEX_NAME}" (${VECTOR_DIMENSIONS} dims, ${VECTOR_SIMILARITY})`
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn(
      `⚠️ Could not ensure Atlas Vector Search index "${VECTOR_INDEX_NAME}" (${message}). ` +
        'Retriever will automatically fall back to workspace-filtered cosine similarity if $vectorSearch is unavailable.'
    );
  }
}
