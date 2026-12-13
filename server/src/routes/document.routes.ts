import fs from 'fs';
import path from 'path';
import { NextFunction, Request, RequestHandler, Response, Router } from 'express';
import multer from 'multer';
import { env } from '../config/env';
import {
  deleteDocument,
  getChunkDetail,
  ingestGithubRepo,
  listDocuments,
  uploadDocument,
} from '../controllers/document.controller';
import { requireAuth } from '../middlewares/auth.middleware';
import { createRateLimiter } from '../middlewares/rateLimit.middleware';
import { validate } from '../middlewares/validate.middleware';
import {
  chunkParamsSchema,
  documentParamsSchema,
  ingestGithubSchema,
  workspaceIdParamSchema,
} from '../validators/workspace.schema';

fs.mkdirSync(env.UPLOAD_DIR, { recursive: true });

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.md', '.txt']);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    fs.mkdirSync(env.UPLOAD_DIR, { recursive: true });
    cb(null, env.UPLOAD_DIR);
  },
  filename: (_req, file, cb) => {
    const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    const safeName = file.originalname.replace(/[^A-Za-z0-9._-]/g, '_');
    cb(null, `${uniqueSuffix}-${safeName}`);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: env.MAX_FILE_SIZE_MB * 1024 * 1024,
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      cb(new Error('Unsupported file type. Only .pdf, .md, and .txt files are allowed.'));
      return;
    }
    cb(null, true);
  },
});

const router = Router({ mergeParams: true });

const asyncHandler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<void>): RequestHandler =>
  (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };

const ingestionRateLimit = createRateLimiter({
  windowSec: 60,
  maxRequests: 20,
  keyPrefix: 'rl:ingest',
});

router.use(requireAuth);

router.get(
  '/documents',
  validate(workspaceIdParamSchema, 'params'),
  asyncHandler(listDocuments)
);

router.post(
  '/documents/upload',
  ingestionRateLimit,
  validate(workspaceIdParamSchema, 'params'),
  upload.single('file'),
  asyncHandler(uploadDocument)
);

router.post(
  '/documents/github',
  ingestionRateLimit,
  validate(workspaceIdParamSchema, 'params'),
  validate(ingestGithubSchema),
  asyncHandler(ingestGithubRepo)
);

router.delete(
  '/documents/:documentId',
  validate(documentParamsSchema, 'params'),
  asyncHandler(deleteDocument)
);

router.get(
  '/chunks/:chunkId',
  validate(chunkParamsSchema, 'params'),
  asyncHandler(getChunkDetail)
);

export default router;
