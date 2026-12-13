import { Types } from 'mongoose';
import { VECTOR_INDEX_NAME } from '../../config/vectorDb';
import { ChunkModel, IChunkMetadata } from '../../models/Chunk';
import { embedText } from './embedding.service';

export interface RetrievedChunk {
  chunkId: string;
  documentId: string;
  content: string;
  chunkIndex: number;
  metadata: IChunkMetadata;
  score: number;
}

function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

/**
 * Fallback retrieval when MongoDB Atlas $vectorSearch is unavailable (e.g. standalone mongod).
 * Strictly isolated to `workspaceId`.
 */
async function fallbackWorkspaceVectorSearch(
  workspaceId: string,
  queryVector: number[],
  topK: number
): Promise<RetrievedChunk[]> {
  const chunks = await ChunkModel.find(
    { workspaceId: new Types.ObjectId(workspaceId) },
    { content: 1, chunkIndex: 1, metadata: 1, embedding: 1, documentId: 1 }
  )
    .lean()
    .exec();

  const scored = chunks
    .map((chunk) => ({
      chunkId: String(chunk._id),
      documentId: String(chunk.documentId),
      content: chunk.content,
      chunkIndex: chunk.chunkIndex,
      metadata: chunk.metadata,
      score: cosineSimilarity(queryVector, chunk.embedding),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);

  return scored;
}

/**
 * Retrieves top-K relevant chunks strictly scoped to `workspaceId`
 * via MongoDB Atlas Vector Search (`$vectorSearch`) with cosine fallback.
 */
export async function retrieveRelevantChunks(
  workspaceId: string,
  question: string,
  topK: number = 6
): Promise<RetrievedChunk[]> {
  const queryVector = await embedText(question, 'RETRIEVAL_QUERY');

  try {
    const results = await ChunkModel.aggregate<{
      _id: Types.ObjectId;
      documentId: Types.ObjectId;
      content: string;
      chunkIndex: number;
      metadata: IChunkMetadata;
      score: number;
    }>([
      {
        $vectorSearch: {
          index: VECTOR_INDEX_NAME,
          path: 'embedding',
          queryVector,
          numCandidates: Math.max(topK * 12, 60),
          limit: topK,
          filter: {
            'metadata.workspaceId': workspaceId,
          },
        },
      },
      {
        $project: {
          _id: 1,
          documentId: 1,
          content: 1,
          chunkIndex: 1,
          metadata: 1,
          score: { $meta: 'vectorSearchScore' },
        },
      },
    ]);

    // If Atlas Search index is still building or returned 0 on a populated workspace,
    // verify whether chunks exist before trusting an empty vector search response.
    if (results.length === 0) {
      const hasChunks = await ChunkModel.exists({
        workspaceId: new Types.ObjectId(workspaceId),
      });
      if (hasChunks) {
        return fallbackWorkspaceVectorSearch(workspaceId, queryVector, topK);
      }
    }

    return results.map((doc) => ({
      chunkId: String(doc._id),
      documentId: String(doc.documentId),
      content: doc.content,
      chunkIndex: doc.chunkIndex,
      metadata: doc.metadata,
      score: doc.score ?? 0,
    }));
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn(
      `⚠️ $vectorSearch failed (${message}); using workspace-scoped cosine fallback.`
    );
    return fallbackWorkspaceVectorSearch(workspaceId, queryVector, topK);
  }
}
