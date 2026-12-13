import { Request, Response } from 'express';
import { Types } from 'mongoose';
import { env } from '../config/env';
import { ICitation, MessageModel } from '../models/Message';
import { WorkspaceModel } from '../models/Workspace';
import { getCachedRagResponse, setCachedRagResponse } from '../services/cache.service';
import {
  buildCitationsFromChunks,
  ConversationTurn,
  streamGroundedAnswer,
} from '../services/rag/llm.service';
import { retrieveRelevantChunks } from '../services/rag/retriever.service';

function writeSseEvent(res: Response, event: string, data: unknown): void {
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(data)}\n\n`);
}

export async function getChatHistory(req: Request, res: Response): Promise<void> {
  const { workspaceId } = req.params;
  const limit = Number(req.query.limit ?? 100);

  const workspace = await WorkspaceModel.exists({
    _id: new Types.ObjectId(workspaceId),
    ownerId: new Types.ObjectId(req.user!.id),
  });

  if (!workspace) {
    res.status(404).json({ error: 'Workspace not found' });
    return;
  }

  const messages = await MessageModel.find({
    workspaceId: new Types.ObjectId(workspaceId),
  })
    .sort({ createdAt: 1 })
    .limit(limit)
    .lean();

  res.json({
    messages: messages.map((msg) => ({
      id: String(msg._id),
      workspaceId: String(msg.workspaceId),
      role: msg.role,
      content: msg.content,
      citations: msg.citations ?? [],
      model: msg.model,
      cached: Boolean(msg.cached),
      createdAt: msg.createdAt,
    })),
  });
}

export async function clearChatHistory(req: Request, res: Response): Promise<void> {
  const { workspaceId } = req.params;

  const workspace = await WorkspaceModel.exists({
    _id: new Types.ObjectId(workspaceId),
    ownerId: new Types.ObjectId(req.user!.id),
  });

  if (!workspace) {
    res.status(404).json({ error: 'Workspace not found' });
    return;
  }

  await MessageModel.deleteMany({
    workspaceId: new Types.ObjectId(workspaceId),
  });

  res.json({ cleared: true });
}

export async function streamChat(req: Request, res: Response): Promise<void> {
  const { workspaceId } = req.params;
  const { question, topK, useCache } = req.body as {
    question: string;
    topK: number;
    useCache: boolean;
  };

  const workspace = await WorkspaceModel.exists({
    _id: new Types.ObjectId(workspaceId),
    ownerId: new Types.ObjectId(req.user!.id),
  });

  if (!workspace) {
    res.status(404).json({ error: 'Workspace not found' });
    return;
  }

  const recentDocs = await MessageModel.find({
    workspaceId: new Types.ObjectId(workspaceId),
  })
    .sort({ createdAt: -1 })
    .limit(6)
    .lean();

  const history: ConversationTurn[] = recentDocs.reverse().map((m) => ({
    role: m.role,
    content: m.content,
  }));

  await MessageModel.create({
    workspaceId: new Types.ObjectId(workspaceId),
    userId: new Types.ObjectId(req.user!.id),
    role: 'user',
    content: question,
  });

  // Set up Server-Sent Events stream
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  const abortController = new AbortController();
  req.on('close', () => {
    abortController.abort();
  });

  try {
    // Serve from Redis cache when enabled
    if (useCache) {
      const cached = await getCachedRagResponse(workspaceId, question);
      if (cached) {
        writeSseEvent(res, 'citations', {
          citations: cached.citations,
          cached: true,
        });

        // Stream cached tokens in small chunks for a smooth UI feel
        const chunkSize = 32;
        for (let i = 0; i < cached.answer.length; i += chunkSize) {
          if (abortController.signal.aborted) break;
          writeSseEvent(res, 'token', { token: cached.answer.slice(i, i + chunkSize) });
        }

        const assistantMsg = await MessageModel.create({
          workspaceId: new Types.ObjectId(workspaceId),
          userId: new Types.ObjectId(req.user!.id),
          role: 'assistant',
          content: cached.answer,
          citations: cached.citations,
          model: cached.model,
          cached: true,
        });

        writeSseEvent(res, 'done', {
          messageId: String(assistantMsg._id),
          citations: cached.citations,
          cached: true,
          model: cached.model,
        });
        res.end();
        return;
      }
    }

    const retrievedChunks = await retrieveRelevantChunks(workspaceId, question, topK);
    const citations: ICitation[] = buildCitationsFromChunks(retrievedChunks);

    writeSseEvent(res, 'citations', {
      citations,
      cached: false,
    });

    const fullAnswer = await streamGroundedAnswer({
      question,
      chunks: retrievedChunks,
      history,
      signal: abortController.signal,
      onToken: (token) => {
        if (!abortController.signal.aborted) {
          writeSseEvent(res, 'token', { token });
        }
      },
    });

    const finalContent =
      fullAnswer.trim() || 'Response generation was interrupted before any output was produced.';

    const assistantMsg = await MessageModel.create({
      workspaceId: new Types.ObjectId(workspaceId),
      userId: new Types.ObjectId(req.user!.id),
      role: 'assistant',
      content: finalContent,
      citations,
      model: env.GENERATION_MODEL,
      cached: false,
    });

    if (useCache && !abortController.signal.aborted && citations.length > 0) {
      await setCachedRagResponse(workspaceId, question, {
        answer: finalContent,
        citations,
        model: env.GENERATION_MODEL,
        createdAt: new Date().toISOString(),
      });
    }

    writeSseEvent(res, 'done', {
      messageId: String(assistantMsg._id),
      citations,
      cached: false,
      model: env.GENERATION_MODEL,
    });
    res.end();
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to generate RAG response';
    console.error('❌ Chat stream error:', message);
    writeSseEvent(res, 'error', { error: message });
    res.end();
  }
}
