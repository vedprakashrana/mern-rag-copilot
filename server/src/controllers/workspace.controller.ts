import { Request, Response } from 'express';
import { Types } from 'mongoose';
import { ChunkModel } from '../models/Chunk';
import { DocumentModel } from '../models/Document';
import { MessageModel } from '../models/Message';
import { WorkspaceModel } from '../models/Workspace';
import { invalidateWorkspaceCache } from '../services/cache.service';

export async function listWorkspaces(req: Request, res: Response): Promise<void> {
  const workspaces = await WorkspaceModel.find({
    ownerId: new Types.ObjectId(req.user!.id),
  })
    .sort({ createdAt: -1 })
    .lean();

  res.json({
    workspaces: workspaces.map((ws) => ({
      id: String(ws._id),
      name: ws.name,
      description: ws.description,
      documentCount: ws.documentCount,
      chunkCount: ws.chunkCount,
      createdAt: ws.createdAt,
      updatedAt: ws.updatedAt,
    })),
  });
}

export async function createWorkspace(req: Request, res: Response): Promise<void> {
  const { name, description } = req.body as { name: string; description: string };

  const workspace = await WorkspaceModel.create({
    name,
    description,
    ownerId: new Types.ObjectId(req.user!.id),
  });

  res.status(201).json({
    workspace: {
      id: String(workspace._id),
      name: workspace.name,
      description: workspace.description,
      documentCount: workspace.documentCount,
      chunkCount: workspace.chunkCount,
      createdAt: workspace.createdAt,
      updatedAt: workspace.updatedAt,
    },
  });
}

export async function getWorkspace(req: Request, res: Response): Promise<void> {
  const { workspaceId } = req.params;
  const workspace = await WorkspaceModel.findOne({
    _id: new Types.ObjectId(workspaceId),
    ownerId: new Types.ObjectId(req.user!.id),
  }).lean();

  if (!workspace) {
    res.status(404).json({ error: 'Workspace not found' });
    return;
  }

  res.json({
    workspace: {
      id: String(workspace._id),
      name: workspace.name,
      description: workspace.description,
      documentCount: workspace.documentCount,
      chunkCount: workspace.chunkCount,
      createdAt: workspace.createdAt,
      updatedAt: workspace.updatedAt,
    },
  });
}

export async function updateWorkspace(req: Request, res: Response): Promise<void> {
  const { workspaceId } = req.params;
  const updates = req.body as { name?: string; description?: string };

  const workspace = await WorkspaceModel.findOneAndUpdate(
    {
      _id: new Types.ObjectId(workspaceId),
      ownerId: new Types.ObjectId(req.user!.id),
    },
    { $set: updates },
    { new: true }
  ).lean();

  if (!workspace) {
    res.status(404).json({ error: 'Workspace not found' });
    return;
  }

  res.json({
    workspace: {
      id: String(workspace._id),
      name: workspace.name,
      description: workspace.description,
      documentCount: workspace.documentCount,
      chunkCount: workspace.chunkCount,
      createdAt: workspace.createdAt,
      updatedAt: workspace.updatedAt,
    },
  });
}

export async function deleteWorkspace(req: Request, res: Response): Promise<void> {
  const { workspaceId } = req.params;
  const wsObjectId = new Types.ObjectId(workspaceId);

  const workspace = await WorkspaceModel.findOneAndDelete({
    _id: wsObjectId,
    ownerId: new Types.ObjectId(req.user!.id),
  });

  if (!workspace) {
    res.status(404).json({ error: 'Workspace not found' });
    return;
  }

  await Promise.all([
    ChunkModel.deleteMany({ workspaceId: wsObjectId }),
    DocumentModel.deleteMany({ workspaceId: wsObjectId }),
    MessageModel.deleteMany({ workspaceId: wsObjectId }),
    invalidateWorkspaceCache(workspaceId),
  ]);

  res.json({ deleted: true, workspaceId });
}
