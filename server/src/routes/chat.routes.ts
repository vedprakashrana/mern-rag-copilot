import { NextFunction, Request, RequestHandler, Response, Router } from 'express';
import {
  clearChatHistory,
  getChatHistory,
  streamChat,
} from '../controllers/chat.controller';
import { requireAuth } from '../middlewares/auth.middleware';
import { createRateLimiter } from '../middlewares/rateLimit.middleware';
import { validate } from '../middlewares/validate.middleware';
import { chatHistoryQuerySchema, chatQuerySchema } from '../validators/chat.schema';
import { workspaceIdParamSchema } from '../validators/workspace.schema';

const router = Router({ mergeParams: true });

const asyncHandler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<void>): RequestHandler =>
  (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };

const chatRateLimit = createRateLimiter({
  keyPrefix: 'rl:chat',
});

router.use(requireAuth);

router.get(
  '/history',
  validate(workspaceIdParamSchema, 'params'),
  validate(chatHistoryQuerySchema, 'query'),
  asyncHandler(getChatHistory)
);

router.delete(
  '/history',
  validate(workspaceIdParamSchema, 'params'),
  asyncHandler(clearChatHistory)
);

router.post(
  '/stream',
  chatRateLimit,
  validate(workspaceIdParamSchema, 'params'),
  validate(chatQuerySchema),
  asyncHandler(streamChat)
);

export default router;
