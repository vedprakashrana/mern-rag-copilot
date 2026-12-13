import { NextFunction, Request, RequestHandler, Response, Router } from 'express';
import {
  createWorkspace,
  deleteWorkspace,
  getWorkspace,
  listWorkspaces,
  updateWorkspace,
} from '../controllers/workspace.controller';
import { requireAuth } from '../middlewares/auth.middleware';
import { validate } from '../middlewares/validate.middleware';
import {
  createWorkspaceSchema,
  updateWorkspaceSchema,
  workspaceIdParamSchema,
} from '../validators/workspace.schema';

const router = Router();

const asyncHandler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<void>): RequestHandler =>
  (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };

router.use(requireAuth);

router.get('/', asyncHandler(listWorkspaces));
router.post('/', validate(createWorkspaceSchema), asyncHandler(createWorkspace));
router.get(
  '/:workspaceId',
  validate(workspaceIdParamSchema, 'params'),
  asyncHandler(getWorkspace)
);
router.patch(
  '/:workspaceId',
  validate(workspaceIdParamSchema, 'params'),
  validate(updateWorkspaceSchema),
  asyncHandler(updateWorkspace)
);
router.delete(
  '/:workspaceId',
  validate(workspaceIdParamSchema, 'params'),
  asyncHandler(deleteWorkspace)
);

export default router;
