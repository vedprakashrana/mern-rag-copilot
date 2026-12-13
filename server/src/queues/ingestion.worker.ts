import fs from 'fs/promises';
import { Job, Worker } from 'bullmq';
import { Types } from 'mongoose';
import { createBullMQConnection } from '../config/redis';
import { ChunkModel } from '../models/Chunk';
import { DocumentModel } from '../models/Document';
import { WorkspaceModel } from '../models/Workspace';
import { invalidateWorkspaceCache } from '../services/cache.service';
import { chunkParsedSections } from '../services/ingestion/chunker.service';
import {
  ParsedDocumentResult,
  parseGitHubRepository,
  parseUploadedFile,
} from '../services/ingestion/parser.service';
import { embedDocumentsBatch } from '../services/rag/embedding.service';
import { INGESTION_QUEUE_NAME, IngestionJobPayload } from './ingestion.queue';

async function syncWorkspaceStats(workspaceId: string): Promise<void> {
  const wsObjectId = new Types.ObjectId(workspaceId);
  const [documentCount, chunkCount] = await Promise.all([
    DocumentModel.countDocuments({ workspaceId: wsObjectId }),
    ChunkModel.countDocuments({ workspaceId: wsObjectId }),
  ]);
  await WorkspaceModel.findByIdAndUpdate(wsObjectId, {
    documentCount,
    chunkCount,
  });
}

async function processIngestionJob(job: Job<IngestionJobPayload>): Promise<void> {
  const { documentId, workspaceId, sourceType, filePath, originalName, repoUrl, branch } =
    job.data;

  const doc = await DocumentModel.findById(documentId);
  if (!doc) {
    console.warn(`⚠️ Ingestion skipped: document ${documentId} no longer exists`);
    return;
  }

  await DocumentModel.findByIdAndUpdate(documentId, {
    status: 'processing',
    errorMessage: undefined,
  });

  try {
    let parsed: ParsedDocumentResult;

    if (sourceType === 'file') {
      if (!filePath || !originalName) {
        throw new Error('Missing filePath or originalName for file ingestion job');
      }
      parsed = await parseUploadedFile(filePath, originalName);
    } else {
      if (!repoUrl) {
        throw new Error('Missing repoUrl for GitHub ingestion job');
      }
      parsed = await parseGitHubRepository(repoUrl, branch);
    }

    const chunks = chunkParsedSections(parsed.sections);
    if (chunks.length === 0) {
      throw new Error('Document produced zero non-empty text chunks');
    }

    const embeddings = await embedDocumentsBatch(chunks.map((c) => c.content));

    // Replace any stale chunks for this document atomically
    await ChunkModel.deleteMany({ documentId: new Types.ObjectId(documentId) });

    const chunkDocs = chunks.map((chunk, idx) => ({
      workspaceId: new Types.ObjectId(workspaceId),
      documentId: new Types.ObjectId(documentId),
      content: chunk.content,
      chunkIndex: chunk.chunkIndex,
      tokenCount: chunk.tokenCount,
      embedding: embeddings[idx],
      metadata: {
        workspaceId,
        documentId,
        documentTitle: doc.title || parsed.title,
        sourceType,
        filePath: chunk.filePath,
        sourceUrl: chunk.sourceUrl ?? doc.sourceUrl,
        pageNumber: chunk.pageNumber,
        startLine: chunk.startLine,
        endLine: chunk.endLine,
        section: chunk.section,
      },
    }));

    // Insert in batches to stay well below MongoDB 16MB BSON limit
    const INSERT_BATCH = 250;
    for (let i = 0; i < chunkDocs.length; i += INSERT_BATCH) {
      await ChunkModel.insertMany(chunkDocs.slice(i, i + INSERT_BATCH));
    }

    await DocumentModel.findByIdAndUpdate(documentId, {
      title: sourceType === 'github' ? parsed.title : doc.title,
      status: 'indexed',
      chunkCount: chunkDocs.length,
      fileCount: parsed.fileCount,
      fileSize: parsed.totalBytes || doc.fileSize,
      indexedAt: new Date(),
      errorMessage: undefined,
    });

    await syncWorkspaceStats(workspaceId);
    await invalidateWorkspaceCache(workspaceId);

    console.log(
      `✅ Indexed "${doc.title}" (${chunkDocs.length} chunks) in workspace ${workspaceId}`
    );
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : 'Unknown ingestion error';
    await DocumentModel.findByIdAndUpdate(documentId, {
      status: 'failed',
      errorMessage,
    });
    console.error(`❌ Ingestion failed for document ${documentId}:`, errorMessage);
    throw err;
  } finally {
    if (sourceType === 'file' && filePath) {
      await fs.unlink(filePath).catch(() => undefined);
    }
  }
}

export function startIngestionWorker(): Worker<IngestionJobPayload> {
  const connection = createBullMQConnection();

  const worker = new Worker<IngestionJobPayload>(
    INGESTION_QUEUE_NAME,
    processIngestionJob,
    {
      connection,
      concurrency: 2,
    }
  );

  worker.on('failed', (job, err) => {
    console.error(`❌ BullMQ job ${job?.id ?? 'unknown'} failed:`, err.message);
  });

  worker.on('error', (err) => {
    console.error('❌ BullMQ worker error:', err.message);
  });

  console.log('⚙️ BullMQ ingestion worker started');
  return worker;
}
