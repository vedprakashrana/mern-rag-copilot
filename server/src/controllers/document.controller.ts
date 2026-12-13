import path from 'path';
import { Request, Response } from 'express';
import { Types } from 'mongoose';
import { ChunkModel } from '../models/Chunk';
import { DocumentModel } from '../models/Document';
import { WorkspaceModel } from '../models/Workspace';
import { enqueueIngestionJob } from '../queues/ingestion.queue';
import { invalidateWorkspaceCache } from '../services/cache.service';
import { parseGitHubUrlParts } from '../services/ingestion/parser.service';

async function assertWorkspaceOwner(workspaceId: string, userId: string): Promise<boolean> {
  const exists = await WorkspaceModel.exists({
    _id: new Types.ObjectId(workspaceId),
    ownerId: new Types.ObjectId(userId),
  });
  return Boolean(exists);
}

function serializeDocument(doc: {
  _id: Types.ObjectId;
  workspaceId: Types.ObjectId;
  title: string;
  sourceType: 'file' | 'github';
  fileExtension?: string;
  sourceUrl?: string;
  fileSize: number;
  status: string;
  chunkCount: number;
  fileCount: number;
  errorMessage?: string;
  indexedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: String(doc._id),
    workspaceId: String(doc.workspaceId),
    title: doc.title,
    sourceType: doc.sourceType,
    fileExtension: doc.fileExtension,
    sourceUrl: doc.sourceUrl,
    fileSize: doc.fileSize,
    status: doc.status,
    chunkCount: doc.chunkCount,
    fileCount: doc.fileCount,
    errorMessage: doc.errorMessage,
    indexedAt: doc.indexedAt,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export async function listDocuments(req: Request, res: Response): Promise<void> {
  const { workspaceId } = req.params;
  if (!(await assertWorkspaceOwner(workspaceId, req.user!.id))) {
    res.status(404).json({ error: 'Workspace not found' });
    return;
  }

  const docs = await DocumentModel.find({
    workspaceId: new Types.ObjectId(workspaceId),
  })
    .sort({ createdAt: -1 })
    .lean();

  res.json({
    documents: docs.map(serializeDocument),
  });
}

export async function uploadDocument(req: Request, res: Response): Promise<void> {
  const { workspaceId } = req.params;
  if (!(await assertWorkspaceOwner(workspaceId, req.user!.id))) {
    res.status(404).json({ error: 'Workspace not found' });
    return;
  }

  const file = req.file;
  if (!file) {
    res.status(400).json({ error: 'No file uploaded. Attach a .pdf, .md, or .txt file.' });
    return;
  }

  const ext = path.extname(file.originalname).toLowerCase();
  const doc = await DocumentModel.create({
    workspaceId: new Types.ObjectId(workspaceId),
    uploadedBy: new Types.ObjectId(req.user!.id),
    title: file.originalname,
    sourceType: 'file',
    fileExtension: ext,
    mimeType: file.mimetype,
    filePath: file.path,
    fileSize: file.size,
    status: 'queued',
    fileCount: 1,
  });

  await WorkspaceModel.findByIdAndUpdate(workspaceId, { $inc: { documentCount: 1 } });

  await enqueueIngestionJob({
    documentId: String(doc._id),
    workspaceId,
    sourceType: 'file',
    filePath: file.path,
    originalName: file.originalname,
  });

  res.status(202).json({
    document: serializeDocument(doc),
  });
}

export async function ingestGithubRepo(req: Request, res: Response): Promise<void> {
  const { workspaceId } = req.params;
  if (!(await assertWorkspaceOwner(workspaceId, req.user!.id))) {
    res.status(404).json({ error: 'Workspace not found' });
    return;
  }

  const { repoUrl, branch } = req.body as { repoUrl: string; branch?: string };
  const { owner, repo, branch: urlBranch } = parseGitHubUrlParts(repoUrl);
  const resolvedBranch = branch ?? urlBranch;

  const doc = await DocumentModel.create({
    workspaceId: new Types.ObjectId(workspaceId),
    uploadedBy: new Types.ObjectId(req.user!.id),
    title: `${owner}/${repo}${resolvedBranch ? `@${resolvedBranch}` : ''}`,
    sourceType: 'github',
    sourceUrl: repoUrl,
    status: 'queued',
    fileCount: 0,
  });

  await WorkspaceModel.findByIdAndUpdate(workspaceId, { $inc: { documentCount: 1 } });

  await enqueueIngestionJob({
    documentId: String(doc._id),
    workspaceId,
    sourceType: 'github',
    repoUrl,
    branch: resolvedBranch,
  });

  res.status(202).json({
    document: serializeDocument(doc),
  });
}

export async function deleteDocument(req: Request, res: Response): Promise<void> {
  const { workspaceId, documentId } = req.params;
  if (!(await assertWorkspaceOwner(workspaceId, req.user!.id))) {
    res.status(404).json({ error: 'Workspace not found' });
    return;
  }

  const doc = await DocumentModel.findOneAndDelete({
    _id: new Types.ObjectId(documentId),
    workspaceId: new Types.ObjectId(workspaceId),
  });

  if (!doc) {
    res.status(404).json({ error: 'Document not found in this workspace' });
    return;
  }

  await ChunkModel.deleteMany({
    workspaceId: new Types.ObjectId(workspaceId),
    documentId: new Types.ObjectId(documentId),
  });

  const [documentCount, chunkCount] = await Promise.all([
    DocumentModel.countDocuments({ workspaceId: new Types.ObjectId(workspaceId) }),
    ChunkModel.countDocuments({ workspaceId: new Types.ObjectId(workspaceId) }),
  ]);

  await WorkspaceModel.findByIdAndUpdate(workspaceId, {
    documentCount,
    chunkCount,
  });

  await invalidateWorkspaceCache(workspaceId);

  res.json({ deleted: true, documentId });
}

export async function getChunkDetail(req: Request, res: Response): Promise<void> {
  const { workspaceId, chunkId } = req.params;
  if (!(await assertWorkspaceOwner(workspaceId, req.user!.id))) {
    res.status(404).json({ error: 'Workspace not found' });
    return;
  }

  const chunk = await ChunkModel.findOne({
    _id: new Types.ObjectId(chunkId),
    workspaceId: new Types.ObjectId(workspaceId),
  })
    .select('-embedding')
    .lean();

  if (!chunk) {
    res.status(404).json({ error: 'Chunk not found in this workspace' });
    return;
  }

  const neighbors = await ChunkModel.find({
    workspaceId: new Types.ObjectId(workspaceId),
    documentId: chunk.documentId,
    chunkIndex: {
      $in: [chunk.chunkIndex - 1, chunk.chunkIndex + 1].filter((idx) => idx >= 0),
    },
  })
    .select('chunkIndex content metadata')
    .sort({ chunkIndex: 1 })
    .lean();

  const previousChunk = neighbors.find((n) => n.chunkIndex === chunk.chunkIndex - 1) ?? null;
  const nextChunk = neighbors.find((n) => n.chunkIndex === chunk.chunkIndex + 1) ?? null;

  res.json({
    chunk: {
      id: String(chunk._id),
      documentId: String(chunk.documentId),
      chunkIndex: chunk.chunkIndex,
      tokenCount: chunk.tokenCount,
      content: chunk.content,
      metadata: chunk.metadata,
      previousContent: previousChunk?.content ?? null,
      nextContent: nextChunk?.content ?? null,
    },
  });
}
